import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'
import { generate } from './fixtures.mjs'

const app = fileURLToPath(new URL('../', import.meta.url))
const out = path.resolve(app, process.env.LAB_OUTPUT ?? 'lab/results/latest')
await mkdir(out, { recursive: true })
const manifest = await generate()
await writeFile(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2))
const port = Number(process.env.LAB_PORT ?? 5183)
const baseURL = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, [path.join(app, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: app, stdio: ['ignore', 'pipe', 'pipe'] })
let serverLog = ''
server.stdout.on('data', b => { serverLog += b }); server.stderr.on('data', b => { serverLog += b })
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const summary = { schemaVersion: 1, startedAt: new Date().toISOString(), node: process.version, platform: process.platform,
  scope: 'synthetic PCM16 -> native Chromium getUserMedia -> production Worklet/Worker/DSP -> production UI; excludes hardware and Android',
  thresholds: { medianAbsoluteErrorCents: 1, p95AbsoluteErrorCents: 2, minimumConfirmedFrames: 12, minimumCoverage: .8 }, cases: [] }
const percentile = (a, p) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)]
let browser
process.once('SIGINT', async () => { await browser?.close(); server.kill(); process.exit(130) })
process.once('exit', () => server.kill())
try {
  let ready = false
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw Error(serverLog)
    try { const response = await fetch(baseURL); if (response.ok) { ready = true; break } } catch {}
    await sleep(100)
  }
  assert.ok(ready, 'Vite did not start')
  for (const fixture of manifest.cases) {
    const bytes = await readFile(new URL(`./generated/${fixture.file}`, import.meta.url))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), fixture.sha256)
    for (const mode of ['standard', 'precise']) {
      const id = `${fixture.id}-${mode}`
      const row = { id, fixture: fixture.id, mode, gate: fixture.gate, pass: false }
      summary.cases.push(row)
      let evidence = null
      let page
      try {
        browser = await chromium.launch({ headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
          `--use-file-for-fake-audio-capture=${fileURLToPath(new URL(`./generated/${fixture.file}`, import.meta.url))}%noloop`] })
        summary.browserVersion = browser.version()
        page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
        const pageErrors = []
        page.on('pageerror', error => pageErrors.push(String(error)))
        const query = new URLSearchParams({ source: 'chromium', run: id, midi: String(fixture.midi), cents: String(fixture.cents), profile: fixture.profile })
        await page.goto(`${baseURL}/qa/guitar-lab.html?${query}#/tools/tuner`)
        await page.waitForSelector('.tuner-display')
        assert.equal((await page.evaluate(() => window.riffLab.snapshot())).constraints.length, 0, 'No automatic input')
        if (mode === 'precise') {
          await page.getByText('入力・解析設定', { exact: false }).first().click()
          await page.getByRole('radio', { name: '高精度', exact: true }).check()
        }
        // Freeze target for unambiguous signed cents, including semitone boundaries.
        await page.getByRole('button', { name: 'プリセット', exact: true }).click()
        if (fixture.midi === 36) await page.locator('.tuner-preset-controls select').selectOption('drop-c')
        if (fixture.midi === 43) {
          await page.locator('.tuner-preset-controls select').selectOption('d-standard')
          await page.getByRole('button', { name: /^5弦 / }).click()
        }
        if (fixture.midi === 45) await page.getByRole('button', { name: /^5弦 / }).click()
        if (fixture.midi === 64) await page.getByRole('button', { name: /^1弦 / }).click()
        await page.getByRole('button', { name: 'ファイン', exact: true }).click()
        await page.getByRole('button', { name: '入力を開始', exact: true }).click()
        await page.waitForFunction(() => window.riffLab.snapshot().measurements.length >= 20, null, { timeout: 10000 })
        if (fixture.gate === 'accuracy') await page.waitForFunction(() => document.querySelector('.tuner-display')?.getAttribute('data-detected') === 'true', null, { timeout: 10000 })
        // Establish a settled interval. Capture the actual display together with the Worker output.
        await page.evaluate(() => window.riffLab.clear())
        await page.waitForFunction(() => window.riffLab.snapshot().measurements.length >= 20, null, { timeout: 10000 })
        evidence = await page.evaluate(() => window.riffLab.snapshot())
        const confirmed = evidence.measurements.filter(m => m.frequency !== null && m.confidence >= .8)
        const errors = confirmed.map(m => Math.abs(1200 * Math.log2(m.frequency / fixture.fundamentalHz)))
        row.confirmedFrames = confirmed.length; row.totalFrames = evidence.measurements.length
        row.coverage = confirmed.length / evidence.measurements.length
        row.medianAbsoluteErrorCents = errors.length ? percentile(errors, .5) : null
        row.p95AbsoluteErrorCents = errors.length ? percentile(errors, .95) : null
        row.actualSampleRates = evidence.events.filter(e => e.type === 'context-created').map(e => e.sampleRate)
        // Events are retained in the final full evidence; clear() above intentionally starts a new interval.
        if (fixture.gate === 'accuracy') {
          assert.ok(confirmed.length >= 12 && row.coverage >= .8, 'Insufficient confirmed frame coverage')
          assert.ok(row.medianAbsoluteErrorCents <= 1 && row.p95AbsoluteErrorCents <= 2, `Accuracy: ${JSON.stringify(row)}`)
          const displayed = Number(await page.locator('.tuner-display').getAttribute('data-cents'))
          assert.ok(Math.abs(displayed - fixture.cents) <= 2, `Display cents ${displayed}`)
          // The real input must remain one session when only display type changes.
          const before = await page.evaluate(() => window.riffLab.snapshot().resources)
          await page.getByRole('button', { name: 'ストロボ', exact: true }).click()
          await page.waitForFunction(() => document.querySelector('.strobe-pattern')?.dataset.moving === 'true', null, { timeout: 10000 })
          await page.evaluate(() => window.riffLab.clear())
          await page.waitForFunction(() => window.riffLab.snapshot().frames.filter(f => f.moving === 'true').length >= 12, null, { timeout: 10000 })
          const motion = await page.evaluate(() => window.riffLab.snapshot())
          evidence.motion = motion
          assert.deepEqual(motion.resources, before, 'Display switch must not create extra active resources')
          assert.equal(motion.constraints.length, 1, 'Display switch must not restart input')
          assert.equal(motion.events.filter(e => e.type === 'worker-created').length, 1, 'One Worker for the session')
          const phases = motion.measurements.filter(m => m.phase?.status === 'tracking').map(m => m.phase.deltaHz)
          assert.ok(phases.length >= 5, 'Missing real Worker phase evidence')
          const deltaHz = percentile(phases, .5)
          row.medianPhaseDeltaHz = deltaHz
          // A reacquired phase has a new zero origin. Comparing positions across
          // an epoch reset incorrectly reports a reverse movement.
          const groups = []
          for (const f of motion.frames.filter(f => f.moving === 'true')) {
            if (groups.at(-1)?.epoch !== f.epoch) groups.push({ epoch: f.epoch, positions: [] })
            groups.at(-1).positions.push(Number(f.visualCycles))
          }
          const runs = groups.filter(g => g.positions.length >= 2)
          assert.ok(runs.length > 0, 'Missing contiguous rendered phase interval')
          row.renderedEpochs = runs.map(g => ({ epoch: g.epoch, frames: g.positions.length, delta: g.positions.at(-1) - g.positions[0] }))
          if (Math.abs(fixture.cents) >= 5) {
            assert.equal(Math.sign(deltaHz), Math.sign(fixture.cents), 'Worker phase direction')
            for (const run of row.renderedEpochs) assert.equal(Math.sign(run.delta), Math.sign(fixture.cents), 'Actual rendered direction within the same phase epoch')
          } else assert.ok(Math.abs(deltaHz) < .05, 'Reference should nearly stop')
          if (fixture.id === 'e2-plus8-48k') {
            await page.screenshot({ path: path.join(out, `${id}.png`), fullPage: true })
            await page.emulateMedia({ reducedMotion: 'reduce' })
            await page.setViewportSize({ width: 390, height: 844 })
            await page.waitForFunction(() => document.querySelector('.strobe-pattern')?.dataset.moving === 'false')
            assert.ok(await page.locator('.strobe-reduced-deviation').isVisible())
            await page.screenshot({ path: path.join(out, `${id}-mobile-reduced.png`), fullPage: true })
          }
        } else if (fixture.gate === 'reject') {
          assert.equal(confirmed.length, 0, 'Silence/noise must not produce a confirmed pitch')
          assert.equal(await page.locator('.tuner-display').getAttribute('data-detected'), 'false')
        }
        await page.getByRole('button', { name: '入力を停止', exact: true }).click()
        await page.waitForFunction(() => Object.values(window.riffLab.snapshot().resources).every(x => x === 0))
        evidence.stopped = await page.evaluate(() => window.riffLab.snapshot())
        assert.deepEqual(pageErrors, [], 'Browser errors')
        assert.deepEqual(evidence.stopped.errors, [], 'Lab errors')
        row.pass = true
      } catch (error) {
        row.error = String(error); console.error(id, error)
        if (page) {
          evidence ??= await page.evaluate(() => window.riffLab?.snapshot()).catch(() => null)
          await page.screenshot({ path: path.join(out, `${id}-failure.png`), fullPage: true }).catch(() => {})
        }
      }
      finally {
        if (evidence) await writeFile(path.join(out, `${id}.json`), JSON.stringify(evidence))
        await browser?.close(); browser = null
        console.log(JSON.stringify(row))
        await writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2))
      }
    }
  }
  // The interactive generator is a distinct, explicitly labelled injection path.
  browser = await chromium.launch({ headless: true })
  const manual = await browser.newPage()
  await manual.goto(`${baseURL}/qa/guitar-lab.html?run=interactive-smoke#/tools/tuner`)
  await manual.waitForSelector('.tuner-display')
  assert.equal((await manual.evaluate(() => window.riffLab.snapshot())).constraints.length, 0)
  await manual.locator('#lab-apply').click()
  await manual.getByRole('button', { name: '入力を開始', exact: true }).click()
  // The contract is settled-signal accuracy, not accuracy of the first attack
  // frame. Use the same warm-up and bounded observation window as the WAV cases.
  await manual.waitForFunction(() => window.riffLab.snapshot().measurements.length >= 20)
  await manual.evaluate(() => window.riffLab.clear())
  await manual.waitForFunction(() => window.riffLab.snapshot().measurements.length >= 20)
  const settled = await manual.evaluate(() => window.riffLab.snapshot())
  const expectedHz = 440 * 2 ** ((40 - 69) / 12) * 2 ** (8 / 1200)
  const valid = settled.measurements.filter(m => m.frequency !== null && m.confidence >= .8)
  assert.ok(valid.length >= 12 && valid.length / settled.measurements.length >= .8)
  const settledErrors = valid.map(m => Math.abs(1200 * Math.log2(m.frequency / expectedHz)))
  assert.ok(percentile(settledErrors, .5) <= 1 && percentile(settledErrors, .95) <= 2)
  assert.ok(Math.abs(Number(await manual.locator('.tuner-display').getAttribute('data-cents')) - 8) < 2)
  await manual.locator('#lab-profile').selectOption('silence'); await manual.locator('#lab-apply').click()
  await manual.waitForFunction(() => document.querySelector('.tuner-display')?.getAttribute('data-detected') === 'false')
  await manual.getByRole('button', { name: '入力を停止', exact: true }).click()
  await manual.waitForFunction(() => Object.values(window.riffLab.snapshot().resources).every(x => x === 0))
  const manualEvidence = await manual.evaluate(() => window.riffLab.snapshot())
  assert.deepEqual(manualEvidence.errors, [])
  await writeFile(path.join(out, 'interactive-smoke.json'), JSON.stringify(manualEvidence))
  summary.interactiveSyntheticPass = true
  await browser.close(); browser = null
  // Check that lab scripts/controls are not part of the production build artifacts.
  const assets = path.join(app, 'dist/assets')
  for (const name of await readdir(assets)) {
    if (!/\.(js|css)$/.test(name)) continue
    const content = await readFile(path.join(assets, name), 'utf8')
    assert.ok(!content.includes('guitar-lab--') && !content.includes('riffLab') && !content.includes('signal-prepared'), `Lab leaked into ${name}`)
  }
  summary.productionBuildExcludesLab = true
} catch (error) { summary.error = String(error); console.error(error) }
finally {
  await browser?.close(); server.kill()
  summary.finishedAt = new Date().toISOString()
  summary.pass = !summary.error && summary.cases.length === manifest.cases.length * 2 && summary.cases.every(row => row.pass)
  await writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2))
  await writeFile(path.join(out, 'server.log'), serverLog)
}
if (!summary.pass) process.exitCode = 1
