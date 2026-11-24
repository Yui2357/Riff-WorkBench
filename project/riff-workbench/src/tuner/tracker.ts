import { centsBetween } from './music'
import type { PitchEstimate } from './dsp'
import type { AnalysisMode } from './settings'
import type { StrobePhase } from './strobe'
export interface Measurement extends PitchEstimate {
  acquiredAt: number // AudioContext time at the centre of the window, seconds.
  windowEnd: number // AudioContext time at its end, used for freshness checks.
  processingMs: number
  targetMidi?: number
  targetKey?: string
  phase?: StrobePhase
  receivedAtMs?: number
  ageAtReceipt?: number
}
export const MAX_RESULT_AGE = 0.24
export function isFresh(windowEnd: number, now: number): boolean {
  return now >= windowEnd - 0.02 && now - windowEnd <= MAX_RESULT_AGE
}
export class PitchTracker {
  private history: number[] = []
  private filtered: number | null = null
  private lastEnd = -Infinity
  reset() {
    this.history = []
    this.filtered = null
    this.lastEnd = -Infinity
  }
  process(
    estimate: PitchEstimate,
    mode: AnalysisMode,
    acquiredAt: number,
    windowEnd: number,
    processingMs: number,
  ): Measurement {
    if (windowEnd - this.lastEnd > 0.24) {
      this.history = []
      this.filtered = null
    }
    this.lastEnd = windowEnd
    if (estimate.frequency === null || estimate.confidence < 0.8) {
      this.history = []
      this.filtered = null
      return { ...estimate, frequency: null, acquiredAt, windowEnd, processingMs }
    }
    if (this.filtered !== null && Math.abs(centsBetween(estimate.frequency, this.filtered)) > 65) {
      this.history = []
      this.filtered = null
    }
    this.history.push(estimate.frequency)
    const count = mode === 'precise' ? 3 : 2
    if (this.history.length > count) this.history.shift()
    if (this.history.length < 2)
      return { ...estimate, frequency: null, reason: 'unstable', acquiredAt, windowEnd, processingMs }
    const sorted = [...this.history].sort((a, b) => a - b)
    const value = sorted.length === 2 ? Math.sqrt(sorted[0] * sorted[1]) : sorted[1]
    // Log-domain smoothing. A new note resets immediately; sub-cent changes remain measurable.
    const alpha = mode === 'precise' ? 0.7 : 0.8
    this.filtered =
      this.filtered === null
        ? value
        : 2 ** (alpha * Math.log2(value) + (1 - alpha) * Math.log2(this.filtered))
    return { ...estimate, frequency: this.filtered, acquiredAt, windowEnd, processingMs }
  }
}
