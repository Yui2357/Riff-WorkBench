import { describe, expect, it } from 'vitest'
import { analysisConfig, estimatePitch } from '../src/tuner/dsp'
import {
  centsBetween,
  ChromaticTarget,
  frequencyMidi,
  midiFrequency,
  noteLabel,
  presetNoteLabel,
} from '../src/tuner/music'
import { PitchTracker, isFresh } from '../src/tuner/tracker'
import { signal } from './tunerSignals'

describe('tuner pitch mathematics', () => {
  it.each([
    [36, 65.40639132514966],
    [38, 73.41619197935188],
    [40, 82.4068892282175],
    [45, 110],
    [50, 146.8323839587038],
    [55, 195.99771799087463],
    [59, 246.94165062806206],
    [64, 329.6275569128699],
    [69, 440],
    [76, 659.2551138257398],
  ])('MIDI %s reference Hz', (midi, hz) => {
    expect(midiFrequency(midi)).toBeCloseTo(hz, 8)
    expect(frequencyMidi(hz)).toBeCloseTo(midi, 8)
  })
  it.each([-110, -50, -20, 0, 20, 50, 110])(
    'computes signed %s cents against an independent target',
    (cents) => {
      expect(centsBetween(110 * 2 ** (cents / 1200), 110)).toBeCloseTo(cents, 8)
    },
  )
  it('labels octave and rejects invalid Hz', () => {
    expect(noteLabel(36)).toBe('C2')
    expect(noteLabel(64)).toBe('E4')
    expect(frequencyMidi(0)).toBeNaN()
  })
  it('spells Half Step Down with flats without changing its equal-tempered pitches', () => {
    expect(presetNoteLabel('half-step-down', 39)).toBe('E♭2')
    expect(presetNoteLabel('half-step-down', 44)).toBe('A♭2')
    expect(presetNoteLabel('drop-c-sharp', 37)).toBe('C♯2')
  })
  it('uses hysteresis only for chromatic targets', () => {
    const target = new ChromaticTarget()
    expect(target.get(midiFrequency(45))).toBe(45)
    expect(target.get(midiFrequency(45.52))).toBe(45)
    expect(target.get(midiFrequency(45.56))).toBe(46)
    expect(target.get(midiFrequency(45.48))).toBe(46)
    target.reset()
    expect(target.get(midiFrequency(45.48))).toBe(45)
  })
})

describe.each(['standard', 'precise'] as const)('%s detector', (mode) => {
  for (const sr of [32000, 44100, 48000, 96000]) {
    it.each([36, 38, 40, 45, 50, 55, 59, 64, 76, 88])(
      `detects MIDI %s at ${sr} Hz without octave error`,
      (midi) => {
        const hz = midiFrequency(midi) * 2 ** (13.7 / 1200)
        const result = estimatePitch(signal(hz, sr, analysisConfig(sr, mode).windowSize), sr, mode)
        expect(result.frequency).not.toBeNull()
        expect(Math.abs(centsBetween(result.frequency!, hz))).toBeLessThan(mode === 'precise' ? 0.2 : 1)
      },
    )
  }
  it.each([
    { name: 'harmonics', harmonics: [0.18, 0.4, 0.22, 0.1], noise: 0 },
    { name: 'weak fundamental', harmonics: [0.02, 0.45, 0.2, 0.1], noise: 0 },
    { name: 'missing fundamental with second and third', harmonics: [0, 0.45, 0.3], noise: 0 },
    { name: 'dominant second harmonic', harmonics: [0.025, 0.45, 0.025], noise: 0 },
    { name: 'noise', harmonics: [0.2, 0.1, 0.08], noise: 0.08 },
  ])('handles $name at C2 and E4', (options) => {
    for (const midi of [36, 64]) {
      const hz = midiFrequency(midi)
      const result = estimatePitch(
        signal(hz, 48000, analysisConfig(48000, mode).windowSize, options),
        48000,
        mode,
      )
      expect(result.frequency).not.toBeNull()
      expect(Math.abs(centsBetween(result.frequency!, hz))).toBeLessThan(2)
    }
  })
  it('rejects silence, weak input, aperiodic noise and non-finite samples', () => {
    const n = analysisConfig(48000, mode).windowSize
    expect(estimatePitch(new Float32Array(n), 48000, mode).reason).toBe('silence')
    expect(estimatePitch(signal(110, 48000, n, { harmonics: [0.001] }), 48000, mode).reason).toBe('low-level')
    expect(
      estimatePitch(signal(110, 48000, n, { harmonics: [], noise: 0.4 }), 48000, mode).frequency,
    ).toBeNull()
    expect(estimatePitch(new Float32Array(n).fill(NaN), 48000, mode).frequency).toBeNull()
  })
  it('reports clipping separately from pitch confidence', () => {
    const result = estimatePitch(
      signal(110, 48000, analysisConfig(48000, mode).windowSize, { harmonics: [1] }),
      48000,
      mode,
    )
    expect(result.clipped).toBe(true)
    expect(result.confidence).toBeGreaterThan(0.9)
  })
})

describe('tracking and mode contracts', () => {
  it.each(['standard', 'precise'] as const)('follows a 0.3-cent tuning change without a dead band in %s', mode => {
    const tracker = new PitchTracker()
    const base = { frequency: 110, confidence: .99, rms: .1, peak: .3, clipped: false, reason: 'pitch' as const }
    for (let i = 0; i < 4; i++) tracker.process(base, mode, i * .05, .1 + i * .05, 1)
    let hz: number | null = null
    for (let i = 4; i < 12; i++) hz = tracker.process({ ...base, frequency: 110 * 2 ** (.3 / 1200) }, mode, i * .05, .1 + i * .05, 1).frequency
    expect(hz).not.toBeNull()
    expect(centsBetween(hz!, 110)).toBeGreaterThan(.29)
    expect(centsBetween(hz!, 110)).toBeLessThan(.31)
  })
  it('has genuinely different windows and rejects unsupported sample rates', () => {
    const a = analysisConfig(48000, 'standard'),
      b = analysisConfig(48000, 'precise')
    expect(a.windowSize).toBe(4096)
    expect(b.windowSize).toBe(8192)
    expect(b.hopSize).toBeGreaterThan(a.hopSize)
    expect(() => analysisConfig(0, 'standard')).toThrow()
  })
  it('does not confirm a first unstable attack, clears silence, and reacquires a sudden note', () => {
    const t = new PitchTracker()
    const estimate = estimatePitch(signal(110, 48000, 4096), 48000, 'standard')
    expect(t.process(estimate, 'standard', 0.04, 0.08, 1).frequency).toBeNull()
    expect(t.process(estimate, 'standard', 0.08, 0.12, 1).frequency).toBeCloseTo(110, 1)
    const changed = { ...estimate, frequency: 220 }
    expect(t.process(changed, 'standard', 0.12, 0.16, 1).frequency).toBeNull()
    expect(t.process(changed, 'standard', 0.16, 0.2, 1).frequency).toBeCloseTo(220, 1)
    expect(
      t.process({ ...estimate, frequency: null, reason: 'silence' }, 'standard', 0.2, 0.24, 1).frequency,
    ).toBeNull()
    t.reset()
    expect(t.process(changed, 'standard', 0.24, 0.28, 1).frequency).toBeNull()
  })
  it('rejects stale timestamps and clears tracker after frame gaps', () => {
    expect(isFresh(1, 1.1)).toBe(true)
    expect(isFresh(1, 1.3)).toBe(false)
    expect(isFresh(2, 1)).toBe(false)
    const t = new PitchTracker(),
      p = estimatePitch(signal(110, 48000, 4096), 48000, 'standard')
    t.process(p, 'precise', 0, 0.1, 1)
    t.process(p, 'precise', 0.1, 0.2, 1)
    expect(t.process(p, 'precise', 0.5, 0.6, 1).frequency).toBeNull()
  })
  it('precise mode suppresses a mixed attack window', () => {
    const n = analysisConfig(48000, 'precise').windowSize
    const frame = signal(110, 48000, n)
    frame.set(signal(146.83, 48000, n / 2), n / 2)
    expect(estimatePitch(frame, 48000, 'precise').frequency).toBeNull()
  })
})
