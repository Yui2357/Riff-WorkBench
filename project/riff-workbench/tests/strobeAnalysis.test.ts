import { describe, expect, it } from 'vitest'
import { StrobeTracker, isStrobeFrameSafe, strobePosition, strobeScale, wrapPhase } from '../src/tuner/strobe'
import { centsBetween, midiFrequency } from '../src/tuner/music'
import type { PitchEstimate } from '../src/tuner/dsp'
import { signal } from './tunerSignals'

function pitch(hz: number): PitchEstimate { return { frequency: hz, confidence: .99, rms: .3, peak: .6, clipped: false, reason: 'pitch' } }
function run(target: number, hz: number, sr = 48000, harmonics = [.4], coarse = hz) {
  const tracker = new StrobeTracker(), n = sr > 48000 ? 8192 : 4096
  return Array.from({ length: 12 }, (_, i) => {
    const end = .3 + i * .05
    return tracker.process(signal(hz, sr, n, { harmonics, offset: Math.round(end * sr) - n }), sr, pitch(coarse), end, target, 'target')
  })
}
describe('PCM phase driven strobe', () => {
  for (const sr of [32000, 44100, 48000, 96000]) for (const midi of [36, 40, 64, 76, 88]) {
    it.each([-50, -20, -5, -1, 0, 1, 5, 20, 50])(`${sr} Hz / MIDI ${midi} / %s cents`, cents => {
      const target = midiFrequency(midi), hz = target * 2 ** (cents / 1200)
      const trace = run(target, hz, sr).slice(2)
      expect(trace.every(r => r.status === 'tracking')).toBe(true)
      const mean = trace.reduce((s, r) => s + r.deltaHz!, 0) / trace.length
      expect(Math.abs(centsBetween(target + mean, hz))).toBeLessThan(.15)
      if (cents) expect(Math.sign(mean)).toBe(Math.sign(cents))
      else expect(Math.abs(mean)).toBeLessThan(.003)
      expect(trace.at(-1)!.cycles - trace[0].cycles).toBeCloseTo((hz - target) * .45, 2)
    })
  }
  it('uses the actual PCM phase even when the pitch estimate has zero cent error', () => {
    const target = 110, hz = target * 2 ** (1 / 1200)
    const trace = run(target, hz, 48000, [.4], target)
    expect(trace.at(-1)!.status).toBe('tracking')
    expect(centsBetween(target + trace.at(-1)!.deltaHz!, target)).toBeCloseTo(1, 1)
    expect(trace.at(-1)!.cycles).toBeGreaterThan(.03)
  })
  it('marks phase/pitch direction disagreement uncertain instead of contradicting the fine display', () => {
    const rows = run(110, 110*2**(-1/1200), 48000, [.4], 110*2**(1/1200))
    expect(rows.slice(1).every(r=>r.status === 'uncertain')).toBe(true)
    expect(rows.slice(1).every(r=>r.deltaHz === null)).toBe(true)
  })
  it.each([[.1, .4, .2], [.002, .45, .3], [0, .45, .3]].map(harmonics => ({ harmonics })))('corrects harmonic order for $harmonics', ({ harmonics }) => {
    const target = 110, hz = target * 2 ** (-5 / 1200)
    const last = run(target, hz, 48000, harmonics).at(-1)!
    expect(last.status).toBe('tracking')
    expect(Math.abs(centsBetween(target + last.deltaHz!, hz))).toBeLessThan(.15)
    if (harmonics[0] < .01) expect(last.harmonic).toBe(2)
  })
  it('unwraps multiple turns at high pitch instead of reversing direction', () => {
    const target = midiFrequency(88), hz = target * 2 ** (50 / 1200)
    expect((hz - target) * .05).toBeGreaterThan(1)
    const trace = run(target, hz)
    expect(trace.slice(1).every(r => r.deltaHz! > 0)).toBe(true)
    expect(trace.at(-1)!.cycles).toBeGreaterThan(20)
    expect(wrapPhase(5 * Math.PI)).toBeCloseTo(-Math.PI)
  })
  it('clears silence, low confidence, clipping, and gaps', () => {
    const t = new StrobeTracker(), frame = signal(110, 48000, 4096)
    t.process(frame, 48000, pitch(110), 1, 110, 'a')
    expect(t.process(frame, 48000, { ...pitch(110), frequency: null }, 1.05, 110, 'a').status).toBe('inactive')
    expect(t.process(frame, 48000, { ...pitch(110), confidence: .2 }, 1.1, 110, 'a').status).toBe('inactive')
    expect(t.process(frame, 48000, { ...pitch(110), clipped: true }, 1.15, 110, 'a').reason).toBe('clipped')
    expect(t.process(frame, 48000, pitch(110), 1.2, 110, 'a').status).toBe('acquiring')
    expect(t.process(frame, 48000, pitch(110), 1.5, 110, 'a').reason).toBe('gap')
  })
  it('rejects incoherent noise even with a supplied confident coarse estimate', () => {
    const t = new StrobeTracker()
    expect(t.process(signal(110, 48000, 4096, { harmonics: [], noise: .4 }), 48000, pitch(110), 1, 110, 'a').status).toBe('uncertain')
  })
  it('treats attack phase jumps as uncertain instead of fabricating a pitch movement', () => {
    const t = new StrobeTracker(), end = 1, n = 4096
    t.process(signal(110, 48000, n, { offset: end * 48000 - n }), 48000, pitch(110), end, 110, 'a')
    const r = t.process(signal(110, 48000, n, { offset: (end + .05) * 48000 - n, phase: .43 + Math.PI / 2 }), 48000, pitch(110), end + .05, 110, 'a')
    expect(r.status).toBe('uncertain'); expect(r.deltaHz).toBeNull()
  })
  it('resets reference and reacquires after a sudden note change', () => {
    const t = new StrobeTracker(), sr = 48000, n = 4096
    for (let i = 0; i < 3; i++) { const end = 1 + i * .05; t.process(signal(110, sr, n, { offset: Math.round(end * sr) - n }), sr, pitch(110), end, 110, 'a') }
    const changed = t.process(signal(146.83, sr, n, { offset: 1.15 * sr - n }), sr, pitch(146.83), 1.15, 146.83, 'b')
    expect(changed.status).toBe('acquiring'); expect(changed.cycles).toBe(0)
    expect(t.process(signal(146.83, sr, n, { offset: 1.2 * sr - n }), sr, pitch(146.83), 1.2, 146.83, 'b').status).toBe('tracking')
  })
  it('keeps base-phase increments continuous when the fundamental fades and a harmonic takes over', () => {
    const t = new StrobeTracker(), sr = 48000, n = 4096, hz = 110 * 2 ** (5 / 1200)
    const rows = Array.from({length:8}, (_, i) => { const end = 1 + i * .05; return t.process(signal(hz, sr, n, { offset: Math.round(end * sr) - n, harmonics: i < 4 ? [.4, .3, .2] : [0, .4, .3] }), sr, pitch(hz), end, 110, 'a') })
    expect(rows.at(-1)!.harmonic).toBe(2)
    expect(rows.at(-1)!.cycles - rows[1].cycles).toBeCloseTo((hz - 110) * .3, 2)
  })
})
describe('drawing clock and freshness', () => {
  it('monitors displacement at the actual frame cadence and falls back before visual aliasing', () => {
    expect(isStrobeFrameSafe(.064,500)).toBe(true)
    expect(isStrobeFrameSafe(6,16.7)).toBe(true)
    expect(isStrobeFrameSafe(6,100)).toBe(false)
    expect(isStrobeFrameSafe(0,1001)).toBe(true) // Fresh stationary phase does not alias.
    expect(isStrobeFrameSafe(1,1001)).toBe(false)
  })
  it('maps phase to direction, stops stale/reduced input and bounds visual speed', () => {
    const phase = run(110, 110 * 2 ** (5 / 1200)).at(-1)!
    const a = strobePosition(phase, 1000, 1000, .01)!, b = strobePosition(phase, 1050, 1000, .01)!
    expect(b).toBeGreaterThan(a)
    expect(strobePosition(phase, 1300, 1000, .01)).toBeNull()
    expect(strobePosition(phase, 1000, 1000, .01, true)).toBeNull()
    expect(strobePosition(null, 1000, 1000, 0)).toBeNull()
    const high = midiFrequency(88)
    expect(strobeScale(high) * high * (2 ** (50 / 1200) - 1)).toBeCloseTo(6)
  })
})
