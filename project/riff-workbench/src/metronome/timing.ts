import type { MetronomeSettings } from './settings'

export interface Tick {
  time: number
  bar: number // negative = count-in; zero = first training bar
  beat: number
  sub: number
  bpm: number
  numerator: number
  denominator: 4 | 8
  precount: boolean
  silent: boolean
  level: number
  frequency: number
}

export const beatSeconds = (bpm: number): number => 60 / bpm
export const barSeconds = (bpm: number, numerator: number): number => numerator * beatSeconds(bpm)
export function offsets(division: number, swing: number): number[] {
  return division === 2 ? [0, swing / 100] : Array.from({ length: division }, (_, i) => i / division)
}
export function bpmForBar(s: MetronomeSettings, bar: number): number {
  if (!s.ramp.enabled) return s.bpm
  return Math.min(s.ramp.target, s.ramp.start + Math.floor(Math.max(0, bar) / s.ramp.every) * s.ramp.step)
}
export function silentBar(s: MetronomeSettings, bar: number): boolean {
  return bar >= 0 && s.silence.enabled && bar % (s.silence.audible + s.silence.silent) >= s.silence.audible
}

// A pure transport. The audio clock is passed in by the engine; no React/timers/audio nodes here.
export class Timeline {
  private latest: MetronomeSettings
  private barConfig: MetronomeSettings
  private plan: Tick[] | undefined
  private bar: number
  private beat = 0
  private sub = 0
  private barStarted = false
  private beatStart: number

  constructor(settings: MetronomeSettings, startTime: number) {
    this.latest = structuredClone(settings)
    this.barConfig = this.latest
    this.bar = settings.precount ? -settings.precount : 0
    this.beatStart = startTime
  }

  update(settings: MetronomeSettings) {
    if (this.barStarted && settings.numerator === this.barConfig.numerator && settings.denominator === this.barConfig.denominator) {
      this.barConfig = { ...this.barConfig, accents: [...settings.accents] }
    }
    this.latest = structuredClone(settings)
    // Unscheduled first ticks can still use the new settings. A started beat keeps its duration.
    if (this.sub === 0) this.plan = undefined
  }

  peek(): Tick {
    if (!this.plan) {
      if (!this.barStarted && this.beat === 0) this.barConfig = this.latest
      const s = this.latest
      const meter = this.barConfig
      const sameMeter = meter.numerator === s.numerator && meter.denominator === s.denominator
      const accents = sameMeter ? s.accents : meter.accents
      const bpm = bpmForBar(s, this.bar)
      const silent = silentBar(meter, this.bar)
      const accent = accents[this.beat]
      this.plan = offsets(s.division, s.swing).map((offset, sub) => ({
        time: this.beatStart + offset * beatSeconds(bpm), bar: this.bar, beat: this.beat, sub, bpm,
        numerator: meter.numerator, denominator: meter.denominator, precount: this.bar < 0, silent,
        level: silent || accent === 'mute' ? 0 : s.divisionLevels[sub] * (sub ? 0.65 : accent === 'strong' ? 1 : 0.65),
        frequency: sub ? 660 : accent === 'strong' ? (this.beat === 0 ? 1760 : 1320) : 880,
      }))
    }
    return this.plan[this.sub]
  }

  take(): Tick {
    const tick = this.peek()
    this.barStarted = true
    this.sub++
    if (this.sub === this.plan!.length) {
      this.beatStart += beatSeconds(tick.bpm)
      this.plan = undefined
      this.sub = 0
      this.beat++
      if (this.beat === this.barConfig.numerator) {
        this.bar++
        this.beat = 0
        this.barStarted = false
      }
    }
    return tick
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const half = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
}

export class TapTempo {
  private taps: number[] = []
  reset() { this.taps = [] }
  tap(nowMs: number): { bpm?: number; count: number } {
    const last = this.taps.at(-1)
    // 20 BPM requires 3-second intervals. A >4s pause begins a fresh sequence.
    if (last !== undefined && (nowMs - last > 4000 || nowMs <= last)) this.reset()
    if (this.taps.length && nowMs - this.taps.at(-1)! < 100) return { count: this.taps.length }
    this.taps.push(nowMs)
    this.taps = this.taps.slice(-9)
    const intervals = this.taps.slice(1).map((t, i) => t - this.taps[i]).filter((x) => x >= 180 && x <= 3300)
    if (intervals.length < 3) return { count: this.taps.length }
    const center = median(intervals)
    const stable = intervals.filter((x) => Math.abs(x - center) <= center * 0.2)
    if (stable.length < 3) return { count: this.taps.length }
    const bpm = Math.min(300, Math.max(20, Math.round(60000 / (stable.reduce((a, b) => a + b, 0) / stable.length))))
    return { bpm, count: this.taps.length }
  }
}
