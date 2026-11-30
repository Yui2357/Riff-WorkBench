import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { noisySignal, noiseProfiles } from '../tests/noiseSignals.ts'

const root = new URL('../', import.meta.url), out = new URL('./results/noise/', import.meta.url)
await mkdir(new URL('current/', out), { recursive: true })
const source = await readFile(new URL('src/tuner/dsp.ts', root), 'utf8')
// Node 24 strips types. Only the import extension is adapted for Node's resolver;
// the exact production source hash is recorded alongside the comparison.
await writeFile(new URL('current/dsp.ts', out), source.replaceAll("from './harmonicFit'", "from './harmonicFit.ts'"))
const fit = await readFile(new URL('src/tuner/harmonicFit.ts', root))
await writeFile(new URL('current/harmonicFit.ts', out), fit)
const modules = {
  before: await import('./reference/dsp-7e77d8b.ts'),
  after: await import(new URL('current/dsp.ts', out)),
}
const percentile = (a, p) => a.length ? [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)] : null
const results = {}
for (const [version, { estimatePitch, analysisConfig }] of Object.entries(modules)) {
  const rows = []
  for (const mode of ['standard', 'precise']) for (const sr of [44100, 48000]) for (const midi of [36, 38, 40, 45, 64]) for (const profile of noiseProfiles) for (let frame = 0; frame < 6; frame++) {
    const hz = 440 * 2 ** ((midi - 69) / 12) * 2 ** ((-5 + frame * 2) / 1200)
    const n = analysisConfig(sr, mode).windowSize
    const pcm = noisySignal(hz, sr, n, profile, Math.round(sr * .137 * frame), 13579 + frame * 997)
    const start = performance.now(), r = estimatePitch(pcm, sr, mode), ms = performance.now() - start
    rows.push({ mode, sr, midi, profile: profile.name, frame, hz, frequency: r.frequency, reason: r.reason,
      error: r.frequency === null ? null : 1200 * Math.log2(r.frequency / hz), ms })
  }
  const summaries = ['standard', 'precise'].flatMap(mode => noiseProfiles.map(p => {
    const r = rows.filter(x => x.mode === mode && x.profile === p.name), a = r.filter(x => x.error !== null).map(x => Math.abs(x.error))
    return { mode, profile: p.name, frames: r.length, confirmed: a.length, coverage: a.length / r.length,
      median: percentile(a, .5), p95: percentile(a, .95), over5: a.filter(e => e > 5).length,
      wrongNoteOver50: a.filter(e => e > 50).length, processingMs95: percentile(r.map(x => x.ms), .95) }
  }))
  const validationRows = []
  const validationProfiles = [
    { name: 'validation-49.7', hum: 49.7, amount: .045 },
    { name: 'validation-60.3', hum: 60.3, amount: .09 },
    { name: 'validation-compound', hum: 59.8, amount: .06, overtone: .03, noise: .025 },
    { name: 'validation-white', noise: .1 },
    { name: 'validation-colored', noise: .06, colored: true },
  ]
  for (const mode of ['standard', 'precise']) for (const sr of [32000, 96000]) for (const midi of [37, 39, 43, 52, 66]) for (const profile of validationProfiles) for (const [i, cents] of [-17.3, 21.1].entries()) {
    const hz = 440 * 2 ** ((midi - 69) / 12) * 2 ** (cents / 1200)
    const n = analysisConfig(sr, mode).windowSize
    const pcm = noisySignal(hz, sr, n, profile, Math.round(sr * (.217 + i * .293)), 99431 + i * 2267)
    const r = estimatePitch(pcm, sr, mode)
    validationRows.push({ mode, sr, midi, profile: profile.name, cents, hz, frequency: r.frequency, reason: r.reason,
      error: r.frequency === null ? null : 1200 * Math.log2(r.frequency / hz) })
  }
  const validationSummaries = ['standard', 'precise'].flatMap(mode => validationProfiles.map(p => {
    const r = validationRows.filter(x => x.mode === mode && x.profile === p.name), a = r.filter(x => x.error !== null).map(x => Math.abs(x.error))
    return { mode, profile: p.name, frames: r.length, confirmed: a.length, coverage: a.length / r.length,
      median: percentile(a, .5), p95: percentile(a, .95), over5: a.filter(e => e > 5).length, wrongNoteOver50: a.filter(e => e > 50).length }
  }))
  results[version] = { summaries, rows, validationProfiles, validationSummaries, validationRows }
  console.log(version, JSON.stringify(summaries))
}
const report = { schemaVersion: 1, generatedAt: new Date().toISOString(), node: process.version, platform: process.platform,
  baselineCommit: '7e77d8bda279043197e34ac13bee4ee00ca8bc21',
  baselineDspSha256: createHash('sha256').update(await readFile(new URL('./reference/dsp-7e77d8b.ts', import.meta.url))).digest('hex'),
  productionDspSha256: createHash('sha256').update(source).digest('hex'), harmonicFitSha256: createHash('sha256').update(fit).digest('hex'),
  scope: 'Independent harmonic PCM plus intentional interference; single-frame estimator, not calibrated hardware or end-to-end latency',
  profiles: noiseProfiles, definitions: { coverage: 'confirmed / all frames; rejected frames are not silently excluded',
    p95: '95th percentile absolute cents among confirmed frames', processing: 'host wall-clock call time, not a device guarantee',
    additionalConditions: 'Colored noise informed the octave regression. Separate validation uses different notes, rates, detuning, noise seeds, and interference frequencies.' }, ...results }
await writeFile(new URL('comparison.json', out), JSON.stringify(report, null, 2))
