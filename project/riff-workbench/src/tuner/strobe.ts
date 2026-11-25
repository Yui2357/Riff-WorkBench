import { centsBetween } from './music'
import type { PitchEstimate } from './dsp'
import { projectHarmonicsWithHum } from './harmonicFit'

const TAU = 2 * Math.PI
export const STROBE_MAX_AGE = .24
export interface StrobePhase {
  status: 'inactive' | 'acquiring' | 'tracking' | 'uncertain'
  reason: 'no-pitch' | 'clipped' | 'reference' | 'acquiring' | 'weak-component' | 'gap' | 'disagreement' | 'alias-risk' | 'tracking'
  cycles: number
  deltaHz: number | null
  harmonic: number | null
  targetHz: number
  acquiredAt: number
  windowEnd: number
  epoch: number
}
interface Band { harmonic: number; phase: number; amplitude: number }
export function wrapPhase(value: number): number { return ((value + Math.PI) % TAU + TAU) % TAU - Math.PI }

/** Centred, Hann-windowed complex synchronous projection. Phase is referred to the sample clock. */
function quadrature(samples: Float32Array, sampleRate: number, carrier: number, target: number, centre: number): Band[] {
  if (carrier < 180) {
    const model = projectHarmonicsWithHum(samples, sampleRate, carrier, 4)
    if (!model || model.explainedFraction < .8 || model.lowHarmonicFraction < .15) return []
    return model.harmonics.map((h, i) => ({ harmonic: i + 1, amplitude: Math.hypot(h.cosine, h.sine),
      phase: wrapPhase(Math.atan2(-h.sine, h.cosine) - TAU * (i + 1) * target * centre) }))
  }
  const n = samples.length, weighted = new Float64Array(n)
  let mean = 0, sum = 0
  for (const x of samples) mean += x
  mean /= n
  for (let i = 0; i < n; i++) { const w = .5 - .5 * Math.cos(TAU * i / (n - 1)); weighted[i] = (samples[i] - mean) * w; sum += w }
  const bands: Band[] = []
  for (let h = 1; h <= 4 && h * carrier < sampleRate * .45; h++) {
    const step = TAU * h * carrier / sampleRate, cs = Math.cos(step), sn = Math.sin(step)
    let c = Math.cos(-step * (n - 1) / 2), s = Math.sin(-step * (n - 1) / 2), re = 0, im = 0
    for (let i = 0; i < n; i++) { re += weighted[i] * c; im -= weighted[i] * s; const next = c * cs - s * sn; s = s * cs + c * sn; c = next }
    bands.push({ harmonic: h, phase: wrapPhase(Math.atan2(im, re) - TAU * h * target * centre), amplitude: 2 * Math.hypot(re, im) / sum })
  }
  return bands
}

/** Phase increments, rather than pitch-derived animation speed, drive the accumulated position. */
export class StrobeTracker {
  private previous: { bands: Band[]; time: number; frequency: number } | null = null
  private key = ''
  private epoch = 0
  private cycles = 0
  reset() { this.previous = null; this.cycles = 0; this.epoch++ }
  process(samples: Float32Array, sampleRate: number, pitch: PitchEstimate, windowEnd: number, targetHz: number, key: string): StrobePhase {
    const acquiredAt = windowEnd - (samples.length + 1) / (2 * sampleRate)
    const result = (status: StrobePhase['status'], reason: StrobePhase['reason'], deltaHz: number | null = null, harmonic: number | null = null): StrobePhase => ({ status, reason, cycles: this.cycles, deltaHz, harmonic, targetHz, acquiredAt, windowEnd, epoch: this.epoch })
    if (key !== this.key) { this.reset(); this.key = key }
    if (!Number.isFinite(targetHz) || targetHz <= 0) { this.reset(); return result('inactive', 'reference') }
    if (!pitch.frequency || pitch.confidence < .8 || pitch.rms < .002 || !Number.isFinite(pitch.frequency)) { this.reset(); return result('inactive', 'no-pitch') }
    if (pitch.clipped) { this.reset(); return result('uncertain', 'clipped') }
    const bands = quadrature(samples, sampleRate, pitch.frequency, targetHz, acquiredAt)
    const maximum = Math.max(0, ...bands.map(b => b.amplitude))
    if (maximum < pitch.rms * .22) { this.reset(); return result('uncertain', 'weak-component') }
    const previous = this.previous
    this.previous = { bands, time: acquiredAt, frequency: pitch.frequency }
    if (!previous) return result('acquiring', 'acquiring')
    const dt = acquiredAt - previous.time
    if (dt <= 0 || dt > STROBE_MAX_AGE) { this.reset(); this.previous = { bands, time: acquiredAt, frequency: pitch.frequency }; return result('acquiring', 'gap') }
    const previousMax = Math.max(...previous.bands.map(b => b.amplitude))
    const candidates: { h: number; delta: number; hz: number }[] = []
    const observed: { h: number; hz: number; amplitude: number }[] = []
    let aliasRisk = false
    for (const band of bands) {
      const old = previous.bands.find(b => b.harmonic === band.harmonic)
      if (!old || band.amplitude < Math.max(maximum * .08, pitch.rms * .04) || old.amplitude < previousMax * .08) continue
      const h = band.harmonic
      // A 3-cent uncertainty envelope must fit well inside a half-cycle branch.
      const uncertaintyHz = Math.max(.12, pitch.frequency * (2 ** (3 / 1200) - 1))
      if (uncertaintyHz * dt * h > .25) { aliasRisk = true; continue }
      const wrapped = wrapPhase(band.phase - old.phase) / TAU
      const expected = h * ((pitch.frequency + previous.frequency) / 2 - targetHz) * dt
      const unwrapped = wrapped + Math.round(expected - wrapped)
      const delta = unwrapped / h
      const hz = targetHz + delta / dt
      if (hz > 0) observed.push({ h, hz, amplitude: band.amplitude })
      if (hz > 0 && Math.abs(centsBetween(hz, pitch.frequency)) <= 2.5) candidates.push({ h, delta, hz })
    }
    if (!candidates.length) {
      this.reset(); this.previous = { bands, time: acquiredAt, frequency: pitch.frequency }
      return result('uncertain', aliasRisk ? 'alias-risk' : 'disagreement')
    }
    // Prefer the fundamental; otherwise use the lowest reliable harmonic and verify the other usable partials.
    const selected = candidates.find(c => bands.find(b => b.harmonic === c.h)!.amplitude >= maximum * .2) ?? candidates[0]
    // A neighbouring low-frequency hum can bias the fundamental's short-window phase.
    // Check strong partials even when they disagreed with the coarse pitch gate.
    if (observed.some(c => c.h !== selected.h && c.amplitude >= maximum * .35 && Math.abs(centsBetween(c.hz, selected.hz)) > 3.5)) {
      this.reset(); this.previous = { bands, time: acquiredAt, frequency: pitch.frequency }
      return result('uncertain', 'disagreement')
    }
    if (selected.h !== 1 && candidates.some(c => Math.abs(centsBetween(c.hz, selected.hz)) > 1.5)) {
      this.reset(); this.previous = { bands, time: acquiredAt, frequency: pitch.frequency }
      return result('uncertain', 'disagreement')
    }
    const coarseCents = centsBetween(pitch.frequency, targetHz), phaseCents = centsBetween(selected.hz, targetHz)
    // Do not show a direction opposite to the shared fine reading outside the near-zero noise floor.
    if (Math.abs(coarseCents) > .2 && Math.abs(phaseCents) > .1 && Math.sign(coarseCents) !== Math.sign(phaseCents)) {
      this.reset(); this.previous = { bands, time: acquiredAt, frequency: pitch.frequency }
      return result('uncertain', 'disagreement')
    }
    this.cycles += selected.delta
    return result('tracking', 'tracking', selected.delta / dt, selected.h)
  }
}

/** Fixed scale per reference, limiting ±50-cent motion to at most 6 pattern periods per second. */
export function strobeScale(targetHz: number): number { return Math.min(1, 6 / (targetHz * (2 ** (50 / 1200) - 1))) }
/** Keep displacement below a quarter pattern period per rendered frame to avoid apparent reversal. */
export function isStrobeFrameSafe(speed: number, gapMs: number): boolean {
  return Number.isFinite(speed) && Number.isFinite(gapMs) && gapMs >= 0 && Math.abs(speed) * gapMs / 1000 <= .25
}
export function strobePosition(phase: StrobePhase | null, nowMs: number, receivedAtMs: number, ageAtReceipt: number, reducedMotion = false): number | null {
  if (!phase || phase.status !== 'tracking' || phase.deltaHz === null) return null
  const elapsed = Math.max(0, (nowMs - receivedAtMs) / 1000), age = ageAtReceipt + elapsed
  if (age > STROBE_MAX_AGE || age < -.02 || reducedMotion) return null
  // Larger offsets are explicitly rejected by the view rather than drawing an aliased/reversed pattern.
  const scale = strobeScale(phase.targetHz)
  if (Math.abs(phase.deltaHz * scale) > 6.1) return null
  return (phase.cycles + phase.deltaHz * (phase.windowEnd - phase.acquiredAt + age)) * scale
}
