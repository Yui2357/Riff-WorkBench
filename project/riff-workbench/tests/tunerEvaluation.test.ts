import { writeFileSync, mkdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analysisConfig, estimatePitch } from '../src/tuner/dsp'
import { centsBetween, midiFrequency } from '../src/tuner/music'
import { PitchTracker } from '../src/tuner/tracker'
import { signal } from './tunerSignals'

function percentile(values: number[], p: number) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))]
}
describe('reproducible synthetic accuracy evaluation', () => {
  it('measures error, dispersion, outliers, processing time and mode latency', () => {
    const rows: {
      mode: 'standard' | 'precise'
      sampleRate: number
      midi: number
      detune: number
      profile: string
      hz: number
      estimated: number | null
      errorCents: number | null
      processingMs: number
    }[] = []
    const profiles = [
      { name: 'sine', harmonics: [0.4], noise: 0 },
      { name: 'weak-fundamental', harmonics: [0.02, 0.32, 0.2, 0.1], noise: 0.015 },
      { name: 'noisy', harmonics: [0.2, 0.12, 0.08], noise: 0.12 },
    ]
    for (const mode of ['standard', 'precise'] as const) {
      const warm = signal(110, 48000, analysisConfig(48000, mode).windowSize)
      for (let i = 0; i < 5; i++) estimatePitch(warm, 48000, mode)
      for (const sampleRate of [32000, 44100, 48000, 96000])
        for (const midi of [36, 38, 40, 45, 50, 55, 59, 64, 76])
          for (const detune of [-37, 0, 23.4])
            for (const profile of profiles)
              for (let phase = 0; phase < 3; phase++) {
                const hz = midiFrequency(midi) * 2 ** (detune / 1200)
                const samples = signal(hz, sampleRate, analysisConfig(sampleRate, mode).windowSize, {
                  ...profile,
                  offset: Math.round(sampleRate * 0.137 * phase),
                  phase: 0.17 + phase * 1.13,
                })
                const start = performance.now(),
                  result = estimatePitch(samples, sampleRate, mode),
                  processingMs = performance.now() - start
                rows.push({
                  mode,
                  sampleRate,
                  midi,
                  detune,
                  profile: profile.name,
                  hz,
                  estimated: result.frequency,
                  errorCents: result.frequency ? centsBetween(result.frequency, hz) : null,
                  processingMs,
                })
              }
    }
    const summary = (subset: typeof rows) => {
      const errors = subset.flatMap((r) => (r.errorCents === null ? [] : [r.errorCents])),
        abs = errors.map(Math.abs)
      const median = percentile(errors, 0.5) ?? 0
      return {
        frames: subset.length,
        detected: errors.length,
        rejected: subset.length - errors.length,
        medianErrorCents: median,
        medianAbsErrorCents: percentile(abs, 0.5),
        p95AbsErrorCents: percentile(abs, 0.95),
        maxAbsErrorCents: Math.max(...abs),
        medianAbsoluteDeviationCents: percentile(
          errors.map((e) => Math.abs(e - median)),
          0.5,
        ),
        outliersOver5Cents: abs.filter((e) => e > 5).length,
        outlierRateOver5Cents: abs.filter((e) => e > 5).length / Math.max(1, errors.length),
        processingMedianMs: percentile(
          subset.map((r) => r.processingMs),
          0.5,
        ),
        processingP95Ms: percentile(
          subset.map((r) => r.processingMs),
          0.95,
        ),
        processingMaxMs: Math.max(...subset.map((r) => r.processingMs)),
      }
    }
    const grouped = ['standard', 'precise'].flatMap((mode) =>
      profiles.map((profile) => ({
        mode,
        profile: profile.name,
        ...summary(rows.filter((r) => r.mode === mode && r.profile === profile.name)),
      })),
    )
    const temporalGroups = [
      ...new Set(rows.map((r) => `${r.mode}/${r.sampleRate}/${r.midi}/${r.detune}/${r.profile}`)),
    ].map((key) => {
      const subset = rows.filter(
        (r) => `${r.mode}/${r.sampleRate}/${r.midi}/${r.detune}/${r.profile}` === key,
      )
      const errors = subset.flatMap((r) => (r.errorCents === null ? [] : [r.errorCents]))
      const mean = errors.reduce((a, b) => a + b, 0) / Math.max(1, errors.length)
      return {
        key,
        samples: errors.length,
        standardDeviationCents:
          errors.length > 1
            ? Math.sqrt(errors.reduce((a, b) => a + (b - mean) ** 2, 0) / errors.length)
            : null,
        rangeCents: errors.length ? Math.max(...errors) - Math.min(...errors) : null,
      }
    })
    const latency: {
      mode: string
      sampleRate: number
      midi: number
      firstDetectionMs: number | null
      noteChangeMs: number | null
    }[] = []
    for (const mode of ['standard', 'precise'] as const)
      for (const sampleRate of [44100, 48000])
        for (const midi of [36, 40, 64]) {
          const config = analysisConfig(sampleRate, mode),
            tracker = new PitchTracker()
          let first: number | null = null
          // Real capture waits for a complete first window; then uses hop-sized updates.
          for (let i = 0; i < 10; i++) {
            const end = config.windowSize + i * config.hopSize
            const frame = signal(midiFrequency(midi), sampleRate, config.windowSize, {
              offset: end - config.windowSize,
              harmonics: [0.2, 0.1, 0.06],
            })
            const r = tracker.process(
              estimatePitch(frame, sampleRate, mode),
              mode,
              (end - config.windowSize / 2) / sampleRate,
              end / sampleRate,
              0,
            )
            if (r.frequency && first === null) first = (end / sampleRate) * 1000
          }
          const oldHz = midiFrequency(midi),
            newHz = midiFrequency(midi + 7)
          let change: number | null = null
          for (let i = 1; i <= 16; i++) {
            const newSamples = i * config.hopSize,
              offset = newSamples - config.windowSize
            const frame = new Float32Array(config.windowSize)
            const oldPart = signal(oldHz, sampleRate, config.windowSize, { offset }),
              newPart = signal(newHz, sampleRate, config.windowSize, { offset })
            for (let j = 0; j < frame.length; j++) frame[j] = offset + j < 0 ? oldPart[j] : newPart[j]
            const end = 1 + newSamples / sampleRate
            const r = tracker.process(
              estimatePitch(frame, sampleRate, mode),
              mode,
              end - config.windowSize / sampleRate / 2,
              end,
              0,
            )
            if (r.frequency && Math.abs(centsBetween(r.frequency, newHz)) < 2 && change === null)
              change = (newSamples / sampleRate) * 1000
          }
          latency.push({ mode, sampleRate, midi, firstDetectionMs: first, noteChangeMs: change })
        }
    for (const mode of ['standard', 'precise']) {
      const all = summary(rows.filter((r) => r.mode === mode))
      expect(all.detected / all.frames).toBeGreaterThan(0.95)
      expect(all.outlierRateOver5Cents).toBeLessThan(0.03)
    }
    expect(latency.every((r) => r.firstDetectionMs !== null && r.noteChangeMs !== null)).toBe(true)
    if (process.env.TUNER_EVALUATE === '1') {
      mkdirSync('qa/task-1-3a', { recursive: true })
      writeFileSync(
        'qa/task-1-3a/pitch-evaluation.json',
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            node: process.version,
            runtime: 'Node synthetic floating-point signals; not physical microphone accuracy',
            definitions: {
              outlier: 'absolute error > 5 cents among detected frames; rejected frames reported separately',
              dispersion:
                'median absolute deviation of signed errors; temporalGroups adds SD across three phase/offset frames per condition',
              latency:
                'sample-time window + tracker acquisition, excludes microphone/OS, Worker transfer and UI delay',
              processing:
                'wall-clock estimator call including FFT, harmonic fit, precise split-window checks; CPU host dependent',
            },
            summary: ['standard', 'precise'].map((mode) => ({
              mode,
              ...summary(rows.filter((r) => r.mode === mode)),
            })),
            grouped,
            temporalGroups,
            latency,
            rows,
          },
          null,
          2,
        ),
      )
      writeFileSync(
        'qa/task-1-3a/pitch-evaluation.csv',
        [
          Object.keys(rows[0]).join(','),
          ...rows.map((r) =>
            Object.values(r)
              .map((v) => v ?? '')
              .join(','),
          ),
        ].join('\n') + '\n',
      )
    }
  }, 120000)
})
