import { describe, expect, it } from 'vitest'
import { analysisConfig, estimatePitch } from '../src/tuner/dsp'
import { fitHarmonicsWithHum, projectHarmonicsWithHum } from '../src/tuner/harmonicFit'
import { StrobeTracker } from '../src/tuner/strobe'
import { noisySignal, noiseProfiles } from './noiseSignals'

describe.each(['standard', 'precise'] as const)('%s interference regression', mode => {
  for (const sr of [44100, 48000]) for (const hum of [50, 60]) it(`separates ${hum}Hz and musical low notes at ${sr}Hz`, () => {
    for (const midi of [36, 38, 40]) for (const cents of [-23.4, 13.7]) for (const frame of [0, 1, 2]) {
      const hz = 440 * 2 ** ((midi - 69) / 12) * 2 ** (cents / 1200), n = analysisConfig(sr, mode).windowSize
      const samples = noisySignal(hz, sr, n, { name: 'mains', hum, amount: .06 }, Math.round(sr * frame * .137))
      const r = estimatePitch(samples, sr, mode)
      expect(r.frequency).not.toBeNull()
      expect(Math.abs(1200 * Math.log2(r.frequency! / hz))).toBeLessThan(.5)
    }
  })
  it.each([60.2, 99.6, 100, 100.4, 119.6, 120, 120.4])('does not notch away a legitimate %s Hz tone', hz => {
    const sr = 48000, n = analysisConfig(sr, mode).windowSize
    const r = estimatePitch(noisySignal(hz, sr, n, { name: 'musical', harmonics: [.4] }), sr, mode)
    expect(r.frequency).not.toBeNull()
    expect(Math.abs(1200 * Math.log2(r.frequency! / hz))).toBeLessThan(1)
  })
  it('recovers E4 instead of its false ~65Hz subharmonic under loud 60Hz hum', () => {
    const sr = 48000, hz = 440 * 2 ** ((64 - 69) / 12), n = analysisConfig(sr, mode).windowSize
    const r = estimatePitch(noisySignal(hz, sr, n, { name: 'loud', hum: 60, amount: .15 }), sr, mode)
    expect(r.frequency).not.toBeNull()
    expect(Math.abs(1200 * Math.log2(r.frequency! / hz))).toBeLessThan(2)
  })
  it.each([32000, 96000])('does not confirm an unsupported E3 subharmonic at %s Hz', sr => {
    const hz = 440 * 2 ** ((52 - 69) / 12) * 2 ** (-17.3 / 1200)
    const pcm = noisySignal(hz, sr, analysisConfig(sr, mode).windowSize,
      { name: 'detuned mains', hum: 60.3, amount: .09 }, Math.round(sr * .217), 99431)
    const r = estimatePitch(pcm, sr, mode)
    expect(r.frequency === null || Math.abs(1200 * Math.log2(r.frequency / hz)) < 2).toBe(true)
  })
  it('keeps phase driven by the actual low-note PCM in the presence of hum', () => {
    const sr = 48000, target = 440 * 2 ** ((36 - 69) / 12), hz = target * 2 ** (1 / 1200)
    const config = analysisConfig(sr, mode), tracker = new StrobeTracker(), tracked = []
    for (let i = 0; i < 8; i++) {
      const end = (config.windowSize + i * config.hopSize) / sr
      const pcm = noisySignal(hz, sr, config.windowSize, { name: 'hum', hum: 60, amount: .06 }, i * config.hopSize)
      const r = tracker.process(pcm, sr, estimatePitch(pcm, sr, mode), end, target, 'C2')
      if (r.status === 'tracking') tracked.push(r)
    }
    expect(tracked.length).toBeGreaterThanOrEqual(5)
    for (const r of tracked) {
      expect(r.deltaHz).toBeGreaterThan(0)
      expect(Math.abs(1200 * Math.log2((target + r.deltaHz!) / hz))).toBeLessThan(.5)
    }
  })
  it('does not confirm unpitched colored noise or sparse clicks', () => {
    const sr = 48000, n = analysisConfig(sr, mode).windowSize
    for (const p of noiseProfiles.filter(p => ['colored-noise', 'impulses', 'white'].includes(p.name))) {
      expect(estimatePitch(noisySignal(110, sr, n, { ...p, harmonics: [], noise: .3 }), sr, mode).frequency).toBeNull()
    }
  })
  it('does not lower a clear E4 octave because colored noise mimics an odd subharmonic', () => {
    const sr = 44100, hz = 440 * 2 ** ((64 - 69) / 12) * 2 ** (1 / 1200)
    const pcm = noisySignal(hz, sr, analysisConfig(sr, mode).windowSize,
      { name: 'colored', colored: true, noise: .08 }, Math.round(sr * .137 * 3), 13579 + 3 * 997)
    const r = estimatePitch(pcm, sr, mode)
    expect(r.frequency).not.toBeNull()
    expect(Math.abs(1200 * Math.log2(r.frequency! / hz))).toBeLessThan(2)
  })
})
it('the joint projection recovers musical amplitude independently of nearby hum', () => {
  const hz = 440 * 2 ** ((36 - 69) / 12), pcm = noisySignal(hz, 48000, 4096, { name: 'hum', hum: 60, amount: .06 })
  const r = projectHarmonicsWithHum(pcm, 48000, hz, 3)!
  expect(Math.hypot(r.harmonics[0].cosine, r.harmonics[0].sine)).toBeCloseTo(.3, 5)
  expect(r.explainedFraction).toBeCloseTo(1, 7)
  expect(r.nuisanceRatio).toBeGreaterThan(.02)
  expect(Math.abs(1200 * Math.log2(fitHarmonicsWithHum(pcm, 48000, hz * 1.01, false)!.frequency / hz))).toBeLessThan(.05)
})
