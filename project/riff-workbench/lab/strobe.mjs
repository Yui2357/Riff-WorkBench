import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'

const app = fileURLToPath(new URL('../', import.meta.url)), out = path.join(app, 'lab/results/strobe')
await mkdir(out, { recursive: true })
const base = 'http://127.0.0.1:5184'
const server = spawn(process.execPath, [path.join(app, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5184', '--strictPort'], { cwd: app, stdio: 'ignore' })
process.once('exit', () => server.kill())
const summary = { startedAt: new Date().toISOString(), platform: process.platform, cases: [], scope: 'Real synthetic MediaStream -> production Worklet/Worker/IQ/UI; not physical hardware' }
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
let browser
const runCase = async (name, action) => {
  const row = { name, pass: false }; summary.cases.push(row)
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []; page.on('pageerror', e => errors.push(String(e)))
  try { await action(page, row); assert.deepEqual(errors, []); row.pass = true }
  catch (e) { row.error = String(e); await page.screenshot({ path: path.join(out, `${name}-failure.png`), fullPage: true }); console.error(name, e) }
  finally { await page.close(); console.log(JSON.stringify(row)) }
}
async function evidence(page) {
  await page.locator('#qa-read').click()
  await page.waitForFunction(() => document.querySelector('#qa-evidence')?.textContent?.startsWith('{'))
  return JSON.parse(await page.locator('#qa-evidence').textContent())
}
try {
  let ready = false
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw Error('Vite failed to start')
    try { if ((await fetch(base)).ok) { ready = true; break } } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(ready)
  browser = await chromium.launch({ headless: true })
  await runCase('render-delay-recovery', async (page) => {
    await page.goto(`${base}/qa/strobe-render.html`)
    await page.waitForFunction(() => window.renderLab?.pending() > 0, null, { polling: 20 })
    await page.evaluate(() => window.renderLab.tick(1000))
    assert.equal(await page.locator('.strobe-pattern').getAttribute('data-moving'), 'true')
    await page.evaluate(() => window.renderLab.tick(1120))
    assert.equal(await page.locator('.strobe-pattern').getAttribute('data-moving'), 'false')
    assert.ok(await page.evaluate(() => window.renderLab.pending() > 0), 'A delayed frame must keep polling for recovery')
    await page.evaluate(() => window.renderLab.tick(1136))
    assert.equal(await page.locator('.strobe-pattern').getAttribute('data-moving'), 'true')
    await page.evaluate(() => window.renderLab.tick(1300))
    assert.equal(await page.locator('.strobe-pattern').getAttribute('data-moving'), 'false')
    assert.equal(await page.evaluate(() => window.renderLab.pending()), 0, 'Stale results must stop rendering')
  })
  for (const mode of ['standard', 'precise']) await runCase(`phase-sequence-${mode}`, async (page, row) => {
    await page.goto(`${base}/qa/tuner.html?run=${mode}&case=fresh#/tools/tuner`)
    await page.waitForSelector('.tuner-display')
    await page.getByRole('button', { name: 'プリセット', exact: true }).click()
    await page.getByRole('button', { name: /^5弦 / }).click()
    await page.getByRole('button', { name: 'ストロボ', exact: true }).click()
    await page.getByRole('button', { name: 'ファイン', exact: true }).click()
    if (mode === 'precise') {
      await page.locator('.tuner-details > summary').first().click()
      await page.getByRole('radio', { name: '高精度', exact: true }).check()
    }
    await page.locator('#qa-signal').selectOption('a2')
    await page.getByRole('button', { name: '入力を開始', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('.strobe-pattern')?.dataset.moving === 'true')
    const before = await evidence(page)
    assert.equal(before.requestCount, 1)
    await page.locator('#qa-sequence').click()
    await page.waitForSelector('#qa-motion[data-complete=true]', { timeout: 30000, state: 'attached' })
    const sequence = JSON.parse(await page.locator('#qa-motion').textContent())
    await writeFile(path.join(out, `sequence-${mode}.json`), JSON.stringify(sequence))
    row.segments = []
    for (let i = 0; i < sequence.segments.length; i++) {
      const segment = sequence.segments[i], end = sequence.segments[i + 1]?.startMs ?? Infinity
      const start = segment.startMs + 450
      const samples = sequence.measurements.filter(m => m.receivedAtMs >= start && m.receivedAtMs < end)
      const phases = samples.filter(m => m.phase?.status === 'tracking')
      const frames = sequence.frames.filter(f => f.timeMs >= start && f.timeMs < end && f.moving === 'true')
      const r = { signal: segment.signal, samples: samples.length, tracking: phases.length, drawn: frames.length }
      if (segment.signal === 'silence') {
        assert.ok(samples.length > 0)
        assert.ok(samples.every(m => m.frequency === null))
        assert.equal(frames.length, 0)
      } else {
        assert.ok(phases.length >= 5 && frames.length >= 5, `Missing phase/render samples: ${segment.signal}`)
        r.deltaHz = median(phases.map(m => m.phase.deltaHz))
        r.centError = median(phases.map(m => Math.abs(1200 * Math.log2(m.frequency / segment.inputHz))))
        assert.ok(r.centError < 2, `Settled pitch error ${segment.signal}`)
        const first = Number(frames[0].visualCycles), last = Number(frames.at(-1).visualCycles)
        r.drawnDelta = last - first
        if (segment.cents !== 0) {
          assert.equal(Math.sign(r.deltaHz), Math.sign(segment.cents), `Phase direction ${segment.signal}`)
          assert.equal(Math.sign(r.drawnDelta), Math.sign(segment.cents), `Drawn direction ${segment.signal}`)
          const expectedHz = segment.inputHz - 110
          r.relativeSpeedError = Math.abs(r.deltaHz / expectedHz - 1)
          assert.ok(r.relativeSpeedError < .15, `Phase speed ${segment.signal}`)
        } else assert.ok(Math.abs(r.deltaHz) < .05)
      }
      row.segments.push(r)
    }
    assert.equal((await evidence(page)).requestCount, 1, 'Sequence must reuse input')
    await page.screenshot({ path: path.join(out, `strobe-fine-${mode}.png`), fullPage: true })
    await page.getByRole('button', { name: 'ニードル', exact: true }).click()
    await page.screenshot({ path: path.join(out, `needle-fine-${mode}.png`), fullPage: true })
    await page.getByRole('button', { name: 'ストロボ', exact: true }).click()
    await page.getByRole('checkbox', { name: 'ヘルプモード', exact: true }).check()
    assert.ok(await page.locator('.strobe-help').isVisible())
    await page.screenshot({ path: path.join(out, `strobe-help-${mode}.png`), fullPage: true })
    await page.getByRole('checkbox', { name: 'ヘルプモード', exact: true }).uncheck()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: path.join(out, `strobe-mobile-fine-${mode}.png`), fullPage: true })
    await page.getByRole('button', { name: '通常', exact: true }).click()
    await page.screenshot({ path: path.join(out, `strobe-mobile-normal-${mode}.png`), fullPage: true })
    await page.getByRole('button', { name: 'ファイン', exact: true }).click()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.setViewportSize({ width: 1280, height: 900 })
    // Reference changes keep one input but reject the old target's phase.
    await page.getByRole('button', { name: /^6弦 / }).click()
    await page.waitForFunction(() => document.querySelector('.tuner-display')?.getAttribute('data-cents') !== '0')
    await page.getByRole('button', { name: /^5弦 / }).click()
    await page.waitForFunction(() => Math.abs(Number(document.querySelector('.tuner-display')?.getAttribute('data-cents'))) < 1)
    await page.locator('#qa-signal').selectOption('silence')
    await page.waitForFunction(() => document.querySelector('.tuner-display')?.getAttribute('data-detected') === 'false')
    assert.equal(await page.locator('.strobe-pattern').getAttribute('data-moving'), 'false')
    await page.locator('#qa-signal').selectOption('a2')
    await page.waitForFunction(() => document.querySelector('.strobe-pattern')?.dataset.moving === 'true')
    await page.locator('#qa-end').click()
    await page.getByRole('button', { name: '入力を開始', exact: true }).waitFor()
    const stopped = await evidence(page)
    assert.equal(stopped.activeTracks, 0); assert.equal(stopped.resources.activeWorkers, 0); assert.equal(stopped.resources.activeCaptures, 0)
    await writeFile(path.join(out, `lifecycle-${mode}.json`), JSON.stringify(stopped))
    await page.reload(); await page.waitForSelector('.tuner-display')
    assert.equal((await evidence(page)).requestCount, 0, 'Reload must not restart microphone')
    assert.equal(await page.getByRole('button', { name: 'ストロボ', exact: true }).getAttribute('aria-pressed'), 'true')
    assert.equal(await page.getByRole('button', { name: 'ファイン', exact: true }).getAttribute('aria-pressed'), 'true')
  })
  for (const scenario of ['legacy-fine', 'invalid']) await runCase(scenario, async (page) => {
    await page.goto(`${base}/qa/tuner.html?run=${scenario}&case=${scenario}#/tools/tuner`)
    await page.waitForSelector('.tuner-display')
    const before = await evidence(page)
    assert.equal(before.requestCount, 0)
    if (scenario === 'legacy-fine') {
      assert.equal(await page.getByRole('button', { name: 'ニードル', exact: true }).getAttribute('aria-pressed'), 'true')
      assert.equal(await page.getByRole('button', { name: 'ファイン', exact: true }).getAttribute('aria-pressed'), 'true')
      assert.equal(before.records.tuner.version, 1, 'Read-only migration must preserve stored bytes')
      await page.getByRole('button', { name: 'ストロボ', exact: true }).click()
      await page.waitForFunction(() => document.querySelector('.tuner-save-status')?.textContent?.includes('保存しました'))
      const after = await evidence(page)
      assert.equal(after.records.tuner.version, 2); assert.equal(after.records.tuner.settings.detail, 'fine')
      for (const key of ['app', 'metronome', 'help-mode']) assert.deepEqual(after.records[key], before.records[key])
    } else {
      await page.getByRole('button', { name: 'ストロボ', exact: true }).click()
      assert.deepEqual((await evidence(page)).records, before.records, 'Unknown future data must not be overwritten')
    }
    await page.screenshot({ path: path.join(out, `${scenario}-light-help.png`), fullPage: true })
    await page.setViewportSize({ width: 768, height: 1024 }); await page.screenshot({ path: path.join(out, `${scenario}-tablet.png`), fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: path.join(out, `${scenario}-mobile.png`), fullPage: true })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile overflow')
  })
  await runCase('stale-result-navigation', async (page) => {
    await page.goto(`${base}/qa/guitar-lab.html?run=stale-result#/tools/tuner`)
    await page.waitForSelector('.tuner-display')
    await page.locator('#lab-apply').click()
    await page.getByRole('button', { name: 'ストロボ', exact: true }).click()
    await page.getByRole('button', { name: '入力を開始', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('.strobe-pattern')?.dataset.moving === 'true')
    await page.evaluate(() => window.riffLab.holdWorker(true))
    await page.waitForFunction(() => document.querySelector('.tuner-display')?.getAttribute('data-detected') === 'false', null, { timeout: 1500 })
    assert.equal(await page.locator('.strobe-pattern').getAttribute('data-moving'), 'false')
    await page.evaluate(() => window.riffLab.holdWorker(false))
    await page.waitForFunction(() => document.querySelector('.strobe-pattern')?.dataset.moving === 'true')
    assert.equal((await page.evaluate(() => window.riffLab.snapshot())).constraints.length, 1)
    await page.evaluate(() => { location.hash = '#/tools/metronome' })
    await page.waitForFunction(() => Object.values(window.riffLab.snapshot().resources).every(n => n === 0))
    await page.getByRole('heading', { name: 'メトロノーム', exact: true }).waitFor()
    await page.evaluate(() => { location.hash = '#/tools/tuner' })
    await page.getByRole('button', { name: '入力を開始', exact: true }).waitFor()
    assert.equal((await page.evaluate(() => window.riffLab.snapshot())).constraints.length, 1, 'Navigation must not restart input')
    await writeFile(path.join(out, 'stale-result-navigation.json'), JSON.stringify(await page.evaluate(() => window.riffLab.snapshot())))
  })
} catch (error) { summary.error = String(error); console.error(error) }
finally {
  await browser?.close(); server.kill(); summary.finishedAt = new Date().toISOString()
  summary.pass = !summary.error && summary.cases.length === 6 && summary.cases.every(c => c.pass)
  await writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2))
}
if (!summary.pass) process.exitCode = 1
