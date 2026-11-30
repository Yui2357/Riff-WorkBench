import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MetronomeEngine, LOOKAHEAD } from '../src/metronome/engine'
import { defaultSettings } from '../src/metronome/settings'

class Parameter {
  setValueAtTime = vi.fn()
  linearRampToValueAtTime = vi.fn()
  exponentialRampToValueAtTime = vi.fn()
  cancelScheduledValues = vi.fn()
  setTargetAtTime = vi.fn()
}
class Gain {
  gain = new Parameter()
  connect = vi.fn()
  disconnect = vi.fn()
}
class Oscillator {
  type = 'sine'
  frequency = new Parameter()
  connect = vi.fn()
  disconnect = vi.fn()
  onended: (() => void) | null = null
  start = vi.fn<(time: number) => void>()
  stop = vi.fn<(time?: number) => void>()
}
class Context {
  currentTime = 10
  state = 'suspended'
  destination = {}
  onstatechange: (() => void) | null = null
  oscillators: Oscillator[] = []
  gains: Gain[] = []
  resume = vi.fn(async () => { this.state = 'running' })
  close = vi.fn(async () => { this.state = 'closed' })
  createGain = () => { const gain = new Gain(); this.gains.push(gain); return gain }
  createOscillator = () => { const oscillator = new Oscillator(); this.oscillators.push(oscillator); return oscillator }
  advance(seconds: number) {
    this.currentTime += seconds
    this.oscillators.forEach((o) => {
      const end = o.stop.mock.calls[0]?.[0]
      if (end && end <= this.currentTime && o.onended) { const fn = o.onended; o.onended = null; fn() }
    })
  }
}

describe('Web Audio lookahead engine with controlled audio clock', () => {
  const engines: MetronomeEngine[] = []
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => { engines.splice(0).forEach((e) => e.dispose()); vi.useRealTimers() })
  function fixture(context = new Context()) {
    const states = vi.fn()
    const engine = new MetronomeEngine(states, { createContext: () => context as unknown as AudioContext })
    engines.push(engine)
    const pump = (seconds: number) => {
      for (let elapsed = 0; elapsed < seconds - 0.000001; elapsed += 0.025) {
        context.advance(0.025)
        vi.advanceTimersByTime(25)
      }
    }
    return { context, engine, states, pump }
  }
  it('resumes from the gesture, schedules against audio time, and stays within the lookahead', async () => {
    const { context, engine, pump } = fixture()
    await engine.start(defaultSettings())
    expect(context.resume).toHaveBeenCalledOnce()
    pump(3)
    const starts = context.oscillators.map((o) => o.start.mock.calls[0][0])
    expect(starts.length).toBe(7)
    starts.forEach((time, i) => expect(time).toBeCloseTo(10.06 + i * 0.5, 11))
    expect(starts.at(-1)!).toBeLessThan(context.currentTime + LOOKAHEAD)
    expect(context.gains[1].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.32, 10.0615)
    expect(context.gains[1].gain.exponentialRampToValueAtTime).toHaveBeenCalled()
  })
  it('schedules swing in the oscillator start times, independently of timer intervals', async () => {
    const { context, engine, pump } = fixture(); const s = defaultSettings(); s.division = 2; s.swing = 75
    await engine.start(s); pump(0.6)
    const starts = context.oscillators.map((o) => o.start.mock.calls[0][0])
    expect(starts[0]).toBeCloseTo(10.06); expect(starts[1]).toBeCloseTo(10.435); expect(starts[2]).toBeCloseTo(10.56)
  })
  it('has exactly one scheduler after duplicate starts and rapid stop/start', async () => {
    const { context, engine, states, pump } = fixture()
    await Promise.all([engine.start(defaultSettings()), engine.start(defaultSettings())])
    expect(context.oscillators).toHaveLength(1)
    for (let i = 0; i < 12; i++) { engine.stop(); await engine.start(defaultSettings()) }
    expect(vi.getTimerCount()).toBe(1)
    pump(0.6)
    expect(states.mock.calls.at(-1)?.[0].status).toBe('playing')
    engine.stop(); expect(vi.getTimerCount()).toBe(0)
    expect(context.oscillators.every((o) => o.disconnect.mock.calls.length > 0)).toBe(true)
  })
  it('cancels a start whose resume promise completes after stop', async () => {
    const context = new Context(); let resolve!: () => void
    context.resume = vi.fn(() => new Promise<void>((r) => { resolve = () => { context.state = 'running'; r() } }))
    const { engine, states } = fixture(context)
    const pending = engine.start(defaultSettings())
    engine.stop(); resolve(); await pending
    expect(context.oscillators).toHaveLength(0)
    expect(states.mock.calls.at(-1)?.[0].status).toBe('stopped')
    expect(vi.getTimerCount()).toBe(0)
  })
  it('uses changes made while resume is pending', async () => {
    const context = new Context(); let resolve!: () => void
    context.resume = vi.fn(() => new Promise<void>((r) => { resolve = () => { context.state = 'running'; r() } }))
    const { engine } = fixture(context); const pending = engine.start(defaultSettings())
    engine.update({ ...defaultSettings(), bpm: 200, volume: 12 })
    resolve(); await pending
    context.advance(0.07)
    expect(engine.readVisual()?.bpm).toBe(200)
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenCalledWith(0.12, 10)
  })
  it('resets beat, bar and count-in on every restart', async () => {
    const { context, engine, pump } = fixture(); const s = defaultSettings(); s.precount = 1
    await engine.start(s); pump(2.5)
    expect(engine.readVisual()?.precount).toBe(false)
    engine.stop(); expect(engine.readVisual()).toBeUndefined()
    await engine.start(s); context.advance(0.07)
    expect(engine.readVisual()).toMatchObject({ bar: -1, beat: 0, sub: 0 })
  })
  it.each(['suspended', 'interrupted', 'closed'])('handles context %s without automatic restart', async (state) => {
    const { context, engine, states } = fixture(); await engine.start(defaultSettings())
    context.state = state; context.onstatechange?.()
    expect(states.mock.calls.at(-1)?.[0].status).toBe('interrupted')
    expect(vi.getTimerCount()).toBe(0)
    expect(context.oscillators[0].disconnect).toHaveBeenCalled()
  })
  it('drops the transport rather than playing expired ticks after event-loop starvation', async () => {
    const { context, engine, states } = fixture(); await engine.start(defaultSettings())
    context.advance(7); vi.advanceTimersByTime(25)
    expect(states.mock.calls.at(-1)?.[0].status).toBe('interrupted')
    expect(context.oscillators).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('updates tempo and volume during playback without creating a second scheduler', async () => {
    const { context, engine, pump } = fixture(); await engine.start(defaultSettings()); pump(0.2)
    engine.update({ ...defaultSettings(), bpm: 60, volume: 15 }); pump(2)
    const starts = context.oscillators.map((o) => o.start.mock.calls[0][0])
    expect(starts).toEqual([10.06, 10.56, 11.56])
    expect(context.gains[0].gain.setTargetAtTime).toHaveBeenCalledWith(0.15, expect.any(Number), 0.008)
    expect(vi.getTimerCount()).toBe(1)
  })
  it('never creates sound nodes for silent bars, while the visual and audio clocks keep moving', async () => {
    const { context, engine, pump } = fixture(); const s = defaultSettings(); s.silence = { enabled: true, audible: 1, silent: 1 }
    await engine.start(s); pump(4.1)
    const starts = context.oscillators.map((o) => o.start.mock.calls[0][0])
    expect(starts.some((time) => time > 12 && time < 14)).toBe(false)
    expect(starts.at(-1)).toBeCloseTo(14.06)
    expect(engine.readVisual()).toMatchObject({ bar: 2, beat: 0, silent: false })
  })
  it('does not visually announce a future scheduled beat before the audio clock reaches it', async () => {
    const { context, engine } = fixture(); await engine.start(defaultSettings())
    expect(engine.readVisual()).toBeUndefined()
    context.advance(0.06); expect(engine.readVisual()?.beat).toBe(0)
  })
  it('stops and disconnects all future nodes and closes the context on dispose', async () => {
    const { context, engine } = fixture(); const s = defaultSettings(); s.bpm = 300; s.division = 4
    await engine.start(s); engine.dispose()
    expect(context.close).toHaveBeenCalledOnce()
    expect(context.oscillators.every((o) => o.disconnect.mock.calls.length)).toBe(true)
    expect(context.gains.every((g) => g.disconnect.mock.calls.length)).toBe(true)
    await engine.start(s); expect(context.resume).toHaveBeenCalledOnce()
  })
  it('reports rejected AudioContext.resume and allows a later retry', async () => {
    const { context, engine, states } = fixture()
    context.resume.mockRejectedValueOnce(new Error('blocked'))
    await engine.start(defaultSettings()); expect(states.mock.calls.at(-1)?.[0].status).toBe('error')
    await engine.start(defaultSettings()); expect(states.mock.calls.at(-1)?.[0].status).toBe('playing')
  })
})
