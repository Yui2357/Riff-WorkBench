import type { AnalysisMode } from './settings'
import { fitHarmonicsWithHum, projectHarmonicsWithHum } from './harmonicFit.ts'
import type { HarmonicModel } from './harmonicFit.ts'

export interface AnalysisConfig {
  mode: AnalysisMode
  windowSize: number
  hopSize: number
  minHz: number
  maxHz: number
}
export function analysisConfig(sampleRate: number, mode: AnalysisMode): AnalysisConfig {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 192000)
    throw Error('対応外のサンプルレートです（8〜192 kHz）。')
  return {
    mode,
    windowSize: 2 ** Math.ceil(Math.log2(sampleRate * (mode === 'precise' ? 0.15 : 0.075))),
    hopSize: Math.round(sampleRate * (mode === 'precise' ? 0.05 : 0.032)),
    minHz: 60,
    maxHz: 1400,
  }
}
export interface PitchEstimate {
  frequency: number | null
  confidence: number
  rms: number
  peak: number
  clipped: boolean
  reason: 'pitch' | 'silence' | 'low-level' | 'uncertain' | 'unstable'
}

/** In-place radix-2 FFT. Zero padding makes the inverse power spectrum a linear autocorrelation. */
function fft(re: Float64Array, im: Float64Array, inverse = false) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let len = 2; len <= n; len *= 2) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / len
    const wr0 = Math.cos(angle),
      wi0 = Math.sin(angle)
    for (let start = 0; start < n; start += len) {
      let wr = 1,
        wi = 0
      for (let j = 0; j < len / 2; j++) {
        const a = start + j,
          b = a + len / 2
        const tr = wr * re[b] - wi * im[b],
          ti = wr * im[b] + wi * re[b]
        re[b] = re[a] - tr
        im[b] = im[a] - ti
        re[a] += tr
        im[a] += ti
        const next = wr * wr0 - wi * wi0
        wi = wr * wi0 + wi * wr0
        wr = next
      }
    }
  }
  if (inverse)
    for (let i = 0; i < n; i++) {
      re[i] /= n
      im[i] /= n
    }
}

function nsdf(samples: Float32Array | Float64Array) {
  const n = samples.length
  const size = 2 ** Math.ceil(Math.log2(n * 2))
  const re = new Float64Array(size),
    im = new Float64Array(size),
    energy = new Float64Array(n + 1)
  let mean = 0
  for (const x of samples) mean += x
  mean /= n
  for (let i = 0; i < n; i++) {
    re[i] = samples[i] - mean
    energy[i + 1] = energy[i] + re[i] ** 2
  }
  fft(re, im)
  for (let i = 0; i < size; i++) {
    re[i] = re[i] ** 2 + im[i] ** 2
    im[i] = 0
  }
  fft(re, im, true)
  const result = new Float64Array(n / 2 + 1)
  for (let tau = 0; tau < result.length; tau++) {
    const m = energy[n - tau] + energy[n] - energy[tau]
    result[tau] = m > 1e-15 ? Math.min(1, (2 * re[tau]) / m) : 0
  }
  return result
}
function interpolatedPeak(curve: Float64Array, index: number): number {
  const a = curve[index - 1],
    b = curve[index],
    c = curve[index + 1]
  const denominator = a - 2 * b + c
  return (
    index + (Math.abs(denominator) > 1e-12 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denominator)) : 0)
  )
}
function pickPeriod(
  curve: Float64Array,
  sampleRate: number,
  minHz: number,
  maxHz: number,
  relativePeak = .975,
): { period: number; clarity: number } | null {
  const min = Math.max(2, Math.floor(sampleRate / maxHz)),
    max = Math.min(curve.length - 2, Math.ceil(sampleRate / minHz))
  const peaks: number[] = []
  let crossed = false
  for (let i = 1; i <= max; i++) {
    if (curve[i] < 0) crossed = true
    if (crossed && i >= min && curve[i] > 0 && curve[i] >= curve[i - 1] && curve[i] > curve[i + 1])
      peaks.push(i)
  }
  if (!peaks.length) return null
  const best = Math.max(...peaks.map((i) => curve[i]))
  if (best < 0.8) return null
  const index = peaks.find((i) => curve[i] >= Math.max(0.8, best * relativePeak))!
  return { period: interpolatedPeak(curve, index), clarity: curve[index] }
}

/** Hann-windowed single-bin projection, used only to verify subharmonics, never as a largest-bin detector. */
function amplitude(samples: Float32Array, sampleRate: number, hz: number): number {
  const angle = (2 * Math.PI * hz) / sampleRate,
    ca = Math.cos(angle),
    sa = Math.sin(angle)
  let c = 1,
    s = 0,
    re = 0,
    im = 0
  for (let i = 0; i < samples.length; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (samples.length - 1))
    re += samples[i] * w * c
    im += samples[i] * w * s
    const next = c * ca - s * sa
    s = s * ca + c * sa
    c = next
  }
  return (4 * Math.hypot(re, im)) / samples.length
}

function refineHarmonics(
  samples: Float32Array,
  sampleRate: number,
  seedHz: number,
  mode: AnalysisMode,
): number {
  const weighted = new Float64Array(samples.length)
  for (let i = 0; i < samples.length; i++)
    weighted[i] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (samples.length - 1)))
  const score = (hz: number) => {
    let power = 0
    for (let h = 1; h <= (mode === 'precise' ? 6 : 3) && h * hz < sampleRate * 0.45; h++) {
      const angle = (2 * Math.PI * hz * h) / sampleRate,
        ca = Math.cos(angle),
        sa = Math.sin(angle)
      let c = 1,
        s = 0,
        re = 0,
        im = 0
      for (const x of weighted) {
        re += x * c
        im += x * s
        const next = c * ca - s * sa
        s = s * ca + c * sa
        c = next
      }
      power += re * re + im * im
    }
    return power
  }
  // Local continuous-frequency harmonic fit, seeded by a periodicity estimate. This is not FFT-bin peak picking.
  let low = seedHz * 0.965,
    high = seedHz * 1.035
  const ratio = (Math.sqrt(5) - 1) / 2
  let a = high - ratio * (high - low),
    b = low + ratio * (high - low),
    va = score(a),
    vb = score(b)
  for (let i = 0; i < (mode === 'precise' ? 23 : 17); i++) {
    if (va > vb) {
      high = b
      b = a
      vb = va
      a = high - ratio * (high - low)
      va = score(a)
    } else {
      low = a
      a = b
      va = vb
      b = low + ratio * (high - low)
      vb = score(b)
    }
  }
  return (low + high) / 2
}

export function estimatePitch(samples: Float32Array, sampleRate: number, mode: AnalysisMode): PitchEstimate {
  return estimateCandidate(samples, sampleRate, mode, .975)
}
function estimateCandidate(samples: Float32Array, sampleRate: number, mode: AnalysisMode, relativePeak: number): PitchEstimate {
  const config = analysisConfig(sampleRate, mode)
  let energy = 0,
    peak = 0,
    clipCount = 0
  for (const x of samples) {
    if (!Number.isFinite(x))
      return { frequency: null, confidence: 0, rms: 0, peak: 0, clipped: false, reason: 'uncertain' }
    energy += x * x
    peak = Math.max(peak, Math.abs(x))
    if (Math.abs(x) >= 0.985) clipCount++
  }
  const rms = Math.sqrt(energy / samples.length)
  const base = { rms, peak, clipped: clipCount >= Math.max(2, samples.length * 0.001) }
  const empty = (reason: PitchEstimate['reason'], confidence = 0): PitchEstimate => ({
    ...base,
    frequency: null,
    confidence,
    reason,
  })
  if (samples.length < 512 || rms < 0.0001) return empty('silence')
  if (rms < 0.002) return empty('low-level')
  const curve = nsdf(samples)
  const candidate = pickPeriod(curve, sampleRate, config.minHz, config.maxHz, relativePeak)
  if (!candidate) return empty('uncertain')
  let { period, clarity } = candidate
  // Very dominant second/third harmonics can pass the clarity threshold. Require measurable odd harmonic evidence before lowering an octave.
  for (const factor of [2, 3]) {
    const lag = period * factor,
      i = Math.round(lag)
    if (sampleRate / lag < config.minHz || i + 2 >= curve.length) continue
    if (curve[i] < clarity - 0.025) continue
    const subHz = sampleRate / lag
    const support =
      amplitude(samples, sampleRate, subHz) +
      (factor === 2 ? amplitude(samples, sampleRate, subHz * 3) : amplitude(samples, sampleRate, subHz * 2))
    if (support <= rms * (mode === 'precise' ? 0.06 : 0.09)) continue
    const carrier = sampleRate / period
    const musical = projectHarmonicsWithHum(samples, sampleRate, carrier, mode === 'precise' ? 6 : 3)
    if (!musical) continue
    const residual = samples.slice(), centre = (samples.length - 1) / 2
    // Remove only the already accepted carrier's harmonics for this evidence
    // check. Otherwise Hann sidelobes from a dominant second harmonic masquerade
    // as a high noise floor and hide a genuine weak fundamental.
    musical.harmonics.forEach((h, index) => {
      const step = 2 * Math.PI * carrier * (index + 1) / sampleRate, ca = Math.cos(step), sa = Math.sin(step)
      let c = Math.cos(-step * centre), s = Math.sin(-step * centre)
      for (let j = 0; j < residual.length; j++) {
        residual[j] -= h.cosine * c + h.sine * s
        const next = c * ca - s * sa; s = s * ca + c * sa; c = next
      }
    })
    const oddHz = subHz * (factor === 2 ? 3 : 2)
    // Colored noise can create a spurious low partial above an absolute RMS
    // threshold. Require the odd-partial evidence to stand above its local
    // spectral background before lowering the octave/subharmonic.
    const spacing = 3 * sampleRate / samples.length
    const background = [subHz, oddHz].reduce((sum, hz) => sum + Math.max(
      amplitude(residual, sampleRate, Math.max(1, hz - spacing)),
      amplitude(residual, sampleRate, hz + spacing)), 0)
    const residualSupport = amplitude(residual, sampleRate, subHz) + amplitude(residual, sampleRate, oddHz)
    if (residualSupport > 3 * background) {
      let index = i
      for (let j = i - 2; j <= i + 2; j++) if (curve[j] > curve[index]) index = j
      period = interpolatedPeak(curve, index)
      clarity = curve[index]
      break
    }
  }
  let rescuedModel: HarmonicModel | null = null
  if (mode === 'precise') {
    // Fit several interpolated NSDF peaks to k*T. Long lags reduce fractional-sample interpolation error and average uncorrelated noise.
    let numerator = 0,
      denominator = 0
    for (let k = 1; k <= 8 && k * period + 3 < curve.length; k++) {
      const centre = Math.round(k * period),
        radius = Math.max(2, Math.ceil(period * 0.015))
      let index = centre
      for (let j = Math.max(2, centre - radius); j <= Math.min(curve.length - 2, centre + radius); j++)
        if (curve[j] > curve[index]) index = j
      if (curve[index] < 0.8 || Math.abs(index - centre) > period * 0.03 + 1) continue
      const w = curve[index] ** 4 * (samples.length - index)
      numerator += w * k * interpolatedPeak(curve, index)
      denominator += w * k * k
    }
    if (denominator) period = numerator / denominator
    // Reject an attack / mixed-note window when its halves disagree. No false stable result from an old half-window.
    const middle = samples.length >> 1
    const left = pickPeriod(nsdf(samples.subarray(0, middle)), sampleRate, config.minHz, config.maxHz, relativePeak)
    const right = pickPeriod(nsdf(samples.subarray(middle)), sampleRate, config.minHz, config.maxHz, relativePeak)
    if (!left || !right || Math.abs(1200 * Math.log2(left.period / right.period)) > 18) {
      // Adjacent mains can make short-window periodicity disagree even when
      // the musical partials are stable. Rescue only with supported independent
      // fits of both halves; a mixed-note attack still fails these checks.
      const seed = sampleRate / period
      if (seed >= 180) return empty('unstable', clarity)
      const full = fitHarmonicsWithHum(samples, sampleRate, seed, true)
      if (!full) return empty('unstable', clarity)
      const halves = [samples.subarray(0, middle), samples.subarray(middle)].map(s => fitHarmonicsWithHum(s, sampleRate, full.frequency, false))
      if (halves.some(h => !h || h.explainedFraction < .8 || h.lowHarmonicFraction < .15) ||
          Math.abs(1200 * Math.log2(halves[0]!.frequency / halves[1]!.frequency)) > 3)
        return empty('unstable', clarity)
      rescuedModel = full
    }
  }
  const seedHz = sampleRate / period
  // An isolated tone exactly on a mains component is not identifiable as hum.
  // Keep the normal estimator there instead of fitting that musical tone away.
  const nearMains = [60, 100, 120].some(hz => Math.abs(seedHz - hz) < 1)
  const model = seedHz < 180 && !nearMains ? rescuedModel ?? fitHarmonicsWithHum(samples, sampleRate, seedHz, mode === 'precise') : null
  // Use the joint result only with measured narrow-band interference. Otherwise
  // preserve the established broadband-noise / clean-signal estimator.
  const contaminated = model !== null && model.nuisanceRatio > .02
  const retry = () => relativePeak === .975 ? estimateCandidate(samples, sampleRate, mode, .9) : empty('uncertain', clarity)
  if (contaminated && (!model || model.explainedFraction < .8 || model.lowHarmonicFraction < .15)) return retry()
  if (contaminated && model) {
    const powers = model.harmonics.map(h => h.cosine ** 2 + h.sine ** 2)
    const total = powers.reduce((sum, p) => sum + p, 0)
    // A mains-dominated NSDF can select half/third of the musical F0. If all
    // supported partials are multiples of 2 or 3, that lower F0 is unproven.
    // Withhold it rather than label a different octave with high confidence.
    if ([2, 3].some(factor => powers.reduce((sum, p, i) => sum + ((i + 1) % factor ? p : 0), 0) < total * .005))
      return retry()
  }
  const frequency = contaminated ? model!.frequency : refineHarmonics(samples, sampleRate, seedHz, mode)
  if (frequency < config.minHz || frequency > config.maxHz || clarity < 0.8)
    return empty('uncertain', clarity)
  return { ...base, frequency, confidence: Math.max(0, Math.min(1, clarity)), reason: 'pitch' }
}
