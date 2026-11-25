import { Timeline } from './timing'
import type { Tick } from './timing'
import { validateSettings } from './settings'
import type { MetronomeSettings } from './settings'

export type TransportStatus = 'stopped' | 'starting' | 'playing' | 'interrupted' | 'error'
export interface EngineState { status: TransportStatus; message: string }
interface Voice { oscillator: OscillatorNode; envelope: GainNode }
interface Dependencies {
  createContext: () => AudioContext
  setTimer: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>
  clearTimer: (id: ReturnType<typeof setTimeout>) => void
}
export const LOOKAHEAD = 0.12
export const POLL_MS = 25

// Shared by the live engine and the real-browser OfflineAudioContext verification page.
export function scheduleClick(context: BaseAudioContext, output: AudioNode, tick: Tick, ended: (voice: Voice) => void): Voice {
  const oscillator = context.createOscillator()
  const envelope = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.setValueAtTime(tick.frequency, tick.time)
  envelope.gain.setValueAtTime(0, tick.time)
  envelope.gain.linearRampToValueAtTime(tick.level * 0.32, tick.time + 0.0015)
  envelope.gain.exponentialRampToValueAtTime(0.0001, tick.time + 0.032)
  oscillator.connect(envelope)
  envelope.connect(output)
  const voice = { oscillator, envelope }
  oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); ended(voice) }
  oscillator.start(tick.time)
  oscillator.stop(tick.time + 0.035)
  return voice
}

export class MetronomeEngine {
  private context: AudioContext | undefined
  private master: GainNode | undefined
  private timeline: Timeline | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private voices = new Set<Voice>()
  private visuals: Tick[] = []
  private visual: Tick | undefined
  private generation = 0
  private disposed = false
  private status: TransportStatus = 'stopped'
  private latestSettings: MetronomeSettings | undefined
  private readonly deps: Dependencies

  constructor(private onState: (state: EngineState) => void, deps: Partial<Dependencies> = {}) {
    this.deps = {
      createContext: () => new AudioContext({ latencyHint: 'interactive' }),
      setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (id) => clearTimeout(id), ...deps,
    }
  }

  private publish(status: TransportStatus, message: string) {
    this.status = status
    this.onState({ status, message })
  }

  async start(settings: MetronomeSettings): Promise<void> {
    if (this.disposed || this.status === 'playing' || this.status === 'starting') return
    const invalid = validateSettings(settings)
    if (invalid) { this.publish('error', invalid); return }
    const token = ++this.generation
    this.latestSettings = structuredClone(settings)
    this.publish('starting', '音声を準備しています…')
    try {
      // Called synchronously from a user gesture; resume is invoked before yielding.
      if (!this.context || this.context.state === 'closed') {
        this.context = this.deps.createContext()
        this.master = this.context.createGain()
        this.master.connect(this.context.destination)
        this.context.onstatechange = () => {
          if (this.status === 'playing' && this.context?.state !== 'running') {
            this.interrupt('音声が中断されました。「再生」で先頭から再開してください。')
          }
        }
      }
      const context = this.context
      const resumed = context.resume()
      await resumed
      if (this.disposed || token !== this.generation) return
      if (context.state !== 'running') throw new Error('AudioContext is not running')
      const latest = this.latestSettings!
      this.master!.gain.setValueAtTime(latest.volume / 100, context.currentTime)
      this.timeline = new Timeline(latest, context.currentTime + 0.06)
      this.visuals = []
      this.visual = undefined
      this.publish('playing', '再生中')
      this.poll(token)
    } catch {
      if (token === this.generation && !this.disposed) {
        this.clear()
        this.publish('error', '音声を開始できませんでした。音声出力を確認して、もう一度「再生」を押してください。')
      }
    }
  }

  update(settings: MetronomeSettings) {
    if (validateSettings(settings)) return
    this.latestSettings = structuredClone(settings)
    this.timeline?.update(settings)
    if (this.context && this.master) {
      this.master.gain.cancelScheduledValues(this.context.currentTime)
      this.master.gain.setTargetAtTime(settings.volume / 100, this.context.currentTime, 0.008)
    }
  }

  private poll(token: number) {
    if (token !== this.generation || this.status !== 'playing' || !this.context || !this.timeline) return
    const context = this.context
    if (context.state !== 'running') { this.interrupt('音声が中断されました。「再生」で先頭から再開してください。'); return }
    // Never enqueue expired ticks. A throttled event loop must not create a catch-up burst.
    if (this.timeline.peek().time < context.currentTime) {
      this.interrupt('処理の中断で停止しました。「再生」で先頭から再開してください。')
      return
    }
    try {
      while (this.timeline.peek().time < context.currentTime + LOOKAHEAD) {
        const tick = this.timeline.take()
        if (tick.level > 0) this.voices.add(scheduleClick(context, this.master!, tick, (voice) => this.voices.delete(voice)))
        if (tick.sub === 0) this.visuals.push(tick)
      }
      // Also bound the visual queue when animation frames are delayed.
      this.readVisual()
      this.timer = this.deps.setTimer(() => this.poll(token), POLL_MS)
    } catch {
      this.clear()
      this.publish('error', '音声処理を停止しました。「再生」で再試行してください。')
    }
  }

  readVisual(): Tick | undefined {
    if (!this.context) return undefined
    while (this.visuals.length && this.visuals[0].time <= this.context.currentTime) this.visual = this.visuals.shift()
    return this.visual
  }

  private clear() {
    if (this.timer !== undefined) this.deps.clearTimer(this.timer)
    this.timer = undefined
    for (const voice of this.voices) {
      voice.oscillator.onended = null
      try { voice.oscillator.stop() } catch { /* already ended */ }
      voice.oscillator.disconnect()
      voice.envelope.disconnect()
    }
    this.voices.clear()
    this.timeline = undefined
    this.visuals = []
    this.visual = undefined
  }

  stop() { ++this.generation; this.clear(); this.publish('stopped', '停止中') }
  interrupt(message: string) {
    if (this.status !== 'playing' && this.status !== 'starting') return
    ++this.generation; this.clear(); this.publish('interrupted', message)
  }
  dispose() {
    this.disposed = true
    ++this.generation
    this.clear()
    this.master?.disconnect()
    if (this.context) {
      this.context.onstatechange = null
      if (this.context.state !== 'closed') void this.context.close().catch(() => {})
    }
  }
}
