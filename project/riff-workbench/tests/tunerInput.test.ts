import { afterEach, describe, expect, it, vi } from 'vitest'
import { TunerInputEngine, inputError } from '../src/tuner/inputEngine'
import type { InputDependencies } from '../src/tuner/inputEngine'
import type { Measurement } from '../src/tuner/tracker'

function fixture() {
  const track = {
    stop: vi.fn(),
    muted: false,
    onended: null as (() => void) | null,
    onmute: null as (() => void) | null,
    onunmute: null as (() => void) | null,
    getSettings: () => ({ deviceId: 'a', sampleRate: 48000, echoCancellation: false }),
  }
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream
  const media = Object.assign(new EventTarget(), {
    getUserMedia: vi.fn(async () => stream),
    enumerateDevices: vi.fn(async () => [
      { kind: 'audioinput', deviceId: 'a', label: '' },
      { kind: 'audioinput', deviceId: 'b', label: 'Provided by browser' },
    ]),
  })
  const source = { connect: vi.fn(), disconnect: vi.fn() },
    gain = { ...source, gain: { value: 1 } }
  const context = {
    sampleRate: 48000,
    currentTime: 1,
    state: 'running',
    destination: {},
    onstatechange: null as (() => void) | null,
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {
      context.state = 'closed'
    }),
    audioWorklet: { addModule: vi.fn(async () => {}) },
    createMediaStreamSource: vi.fn(() => source),
    createGain: vi.fn(() => gain),
  }
  const capture = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    port: {
      onmessage: null as ((event: { data: unknown }) => void) | null,
      postMessage: vi.fn(),
      close: vi.fn(),
    },
  }
  const workers: {
    onmessage: ((event: { data: unknown }) => void) | null
    onerror: ((event: { preventDefault: () => void }) => void) | null
    postMessage: ReturnType<typeof vi.fn>
    terminate: ReturnType<typeof vi.fn>
  }[] = []
  let clock = 0
  const contexts: (typeof context)[] = []
  const deps: InputDependencies = {
    media: media as unknown as MediaDevices,
    createContext: () => {
      const next = contexts.length === 0 ? context : {
        ...context, state: 'running', onstatechange: null,
        resume: vi.fn(async () => {}), close: vi.fn(async () => { next.state = 'closed' }),
      }
      contexts.push(next)
      return next as unknown as AudioContext
    },
    supported: () => true,
    now: () => clock,
    createCapture: () => capture as unknown as AudioWorkletNode,
    createWorker: () => {
      const w = { onmessage: null, onerror: null, postMessage: vi.fn(), terminate: vi.fn() }
      workers.push(w)
      return w as unknown as Worker
    },
  }
  const notify = vi.fn(),
    fallback = vi.fn()
  const engine = new TunerInputEngine(notify, fallback, deps)
  return {
    engine,
    media,
    track,
    stream,
    context,
    contexts,
    source,
    gain,
    capture,
    workers,
    deps,
    fallback,
    setClock: (v: number) => {
      clock = v
    },
  }
}
const measurement: Measurement = {
  frequency: 110,
  confidence: 0.99,
  rms: 0.1,
  peak: 0.4,
  clipped: false,
  reason: 'pitch',
  acquiredAt: 0.96,
  windowEnd: 1,
  processingMs: 2,
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
describe('input lifecycle, safety and backpressure', () => {
  it('changes strobe target without opening another input/context/worker and rejects an in-flight old target', async () => {
    const f = fixture()
    await f.engine.start('', 'standard')
    f.engine.setTarget({ key: 'standard-e/1/45', midi: 45 })
    f.capture.port.onmessage?.({ data: { samples: new Float32Array(4096), sampleRate: 48000, windowEnd: 1, dropped: 0, generation: 1 } })
    expect(f.workers[0].postMessage).toHaveBeenCalledWith(expect.objectContaining({ target: { key: 'standard-e/1/45', midi: 45 }, targetRevision: 1 }), expect.any(Array))
    f.engine.setTarget({ key: 'standard-e/2/50', midi: 50 })
    f.workers[0].onmessage?.({ data: { measurement, generation: 1, dropped: 0, targetRevision: 1 } })
    expect(f.engine.snapshot.measurement).toBeNull()
    expect(f.capture.port.postMessage).toHaveBeenCalledWith({ type: 'ready' })
    f.workers[0].onmessage?.({ data: { measurement, generation: 1, dropped: 0, targetRevision: 2 } })
    expect(f.engine.snapshot.measurement?.frequency).toBe(110)
    expect(f.contexts).toHaveLength(1); expect(f.workers).toHaveLength(1); expect(f.media.getUserMedia).toHaveBeenCalledTimes(1)
    expect(f.workers[0].terminate).not.toHaveBeenCalled()
    f.engine.dispose()
  })
  it('does not clear phase when a target with the same identity is supplied again', async () => {
    const f = fixture(); await f.engine.start('', 'standard')
    f.workers[0].onmessage?.({ data: { measurement, generation: 1, dropped: 0 } })
    f.engine.setTarget({ key: 'chromatic', midi: null })
    expect(f.engine.snapshot.measurement?.frequency).toBe(110)
    f.engine.dispose()
  })
  it('does not request or play input on construction, and uses reported labels only', async () => {
    const f = fixture()
    await f.engine.refreshDevices()
    expect(f.media.getUserMedia).not.toHaveBeenCalled()
    expect(f.engine.snapshot.devices.map((d) => d.label)).toEqual([
      '音声入力 1（名称未取得）',
      'Provided by browser',
    ])
    f.engine.dispose()
  })
  it('requests speech processing off and uses real track settings, with a silent output graph', async () => {
    const f = fixture()
    await f.engine.start('b', 'standard')
    expect(f.media.getUserMedia).toHaveBeenCalledWith({
      video: false,
      audio: {
        deviceId: { exact: 'b' },
        echoCancellation: { ideal: false },
        noiseSuppression: { ideal: false },
        autoGainControl: { ideal: false },
        channelCount: { ideal: 1 },
      },
    })
    expect(f.engine.snapshot.actualSettings?.echoCancellation).toBe(false)
    expect(f.gain.gain.value).toBe(0)
    expect(f.source.connect).toHaveBeenCalledWith(f.capture)
    f.engine.dispose()
    expect(f.track.stop).toHaveBeenCalled()
    expect(f.workers[0].terminate).toHaveBeenCalled()
    expect(f.capture.port.close).toHaveBeenCalled()
    expect(f.context.close).toHaveBeenCalled()
  })
  it('cancels a pending permission request and stops a late arriving stream', async () => {
    const f = fixture()
    let deliver!: (stream: MediaStream) => void
    f.media.getUserMedia.mockImplementation(
      () =>
        new Promise((resolve) => {
          deliver = resolve
        }),
    )
    const pending = f.engine.start('', 'standard')
    await Promise.resolve()
    f.engine.stop()
    deliver(f.stream)
    await pending
    expect(f.track.stop).toHaveBeenCalled()
    expect(f.engine.snapshot.status).toBe('idle')
    expect(f.workers).toHaveLength(0)
    f.engine.dispose()
  })
  it('handles rapid start/stop/start without adopting old streams or results', async () => {
    const f = fixture()
    const first = f.engine.start('', 'standard')
    f.engine.stop()
    const second = f.engine.start('', 'standard')
    await Promise.all([first, second])
    expect(f.media.getUserMedia).toHaveBeenCalledTimes(1)
    expect(f.workers).toHaveLength(1)
    expect(f.engine.snapshot.status).toBe('running')
    expect(f.contexts).toHaveLength(2)
    expect(f.contexts[0].state).toBe('closed')
    expect(f.contexts[1].state).toBe('running')
    f.engine.stop()
    f.workers[0].onmessage?.({ data: { measurement, generation: 1, dropped: 0 } })
    expect(f.engine.snapshot.measurement).toBeNull()
    f.engine.dispose()
  })
  it.each(['NotAllowedError', 'NotReadableError', 'NotFoundError', 'OverconstrainedError'])(
    'handles %s and releases context',
    async (name) => {
      const f = fixture()
      f.media.getUserMedia.mockRejectedValue(new DOMException('test', name))
      await f.engine.start('gone', 'standard')
      expect(f.engine.snapshot.status).toBe('error')
      expect(f.engine.snapshot.message).toBe(inputError(new DOMException('test', name), true))
      expect(f.context.close).toHaveBeenCalled()
      expect(f.fallback).toHaveBeenCalledTimes(
        ['NotFoundError', 'OverconstrainedError'].includes(name) ? 1 : 0,
      )
      f.engine.dispose()
    },
  )
  it('stops on track end and device disconnect', async () => {
    const f = fixture()
    await f.engine.start('', 'standard')
    f.track.onended?.()
    expect(f.engine.snapshot.status).toBe('idle')
    expect(f.fallback).toHaveBeenCalled()
    f.engine.dispose()
    const g = fixture()
    await g.engine.start('', 'standard')
    g.media.enumerateDevices.mockResolvedValue([])
    await g.engine.refreshDevices(true)
    expect(g.engine.snapshot.message).toContain('切断')
    expect(g.track.stop).toHaveBeenCalled()
    g.engine.dispose()
  })
  it('does not claim to have switched devices when the default input itself is unavailable', async () => {
    const f = fixture()
    f.media.getUserMedia.mockRejectedValue(new DOMException('No hardware', 'NotFoundError'))
    await f.engine.start('', 'standard')
    expect(f.engine.snapshot.message).toContain('利用できる音声入力が見つかりません')
    expect(f.engine.snapshot.message).not.toContain('戻しました')
    expect(f.fallback).not.toHaveBeenCalled()
    f.engine.dispose()
  })
  it('clears mute, interruption, and stale output instead of holding an old note', async () => {
    const f = fixture()
    await f.engine.start('', 'standard')
    f.workers[0].onmessage?.({ data: { measurement, generation: 1, dropped: 0 } })
    expect(f.engine.snapshot.measurement?.frequency).toBe(110)
    f.track.onmute?.()
    expect(f.engine.snapshot.measurement).toBeNull()
    f.context.currentTime = 1.4
    f.workers[0].onmessage?.({ data: { measurement, generation: 1, dropped: 0 } })
    expect(f.engine.snapshot.measurement).toBeNull()
    f.context.state = 'suspended'
    f.context.onstatechange?.()
    expect(f.engine.snapshot.status).toBe('idle')
    expect(f.engine.snapshot.message).toContain('中断')
    f.engine.dispose()
  })
  it('reinitializes the worker and capture window when analysis mode changes', async () => {
    const f = fixture()
    await f.engine.start('', 'standard')
    f.engine.setMode('precise')
    expect(f.workers[0].terminate).toHaveBeenCalled()
    expect(f.workers).toHaveLength(2)
    expect(f.capture.port.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'configure', windowSize: 8192, generation: 2 }),
    )
    f.workers[0].onmessage?.({ data: { measurement, generation: 1, dropped: 0 } })
    expect(f.engine.snapshot.measurement).toBeNull()
    f.engine.dispose()
  })
  it('reports sustained processing overload and clears/halt a stalled worker', async () => {
    vi.useFakeTimers()
    const f = fixture()
    await f.engine.start('', 'precise')
    for (let i = 0; i < 3; i++)
      f.workers[0].onmessage?.({
        data: { measurement: { ...measurement, processingMs: 40 }, generation: 1, dropped: i },
      })
    expect(f.engine.snapshot.overloaded).toBe(true)
    f.capture.port.onmessage?.({
      data: { samples: new Float32Array(8192), sampleRate: 48000, windowEnd: 1, dropped: 4, generation: 1 },
    })
    f.setClock(300)
    vi.advanceTimersByTime(80)
    expect(f.engine.snapshot.measurement).toBeNull()
    f.setClock(2100)
    vi.advanceTimersByTime(80)
    expect(f.engine.snapshot.status).toBe('idle')
    expect(f.engine.snapshot.message).toContain('標準モード')
    f.engine.dispose()
  })
  it('does not enqueue stale capture frames', async () => {
    const f = fixture()
    await f.engine.start('', 'standard')
    f.capture.port.onmessage?.({
      data: { samples: new Float32Array(4096), sampleRate: 48000, windowEnd: 0.1, generation: 1 },
    })
    expect(f.workers[0].postMessage).not.toHaveBeenCalled()
    expect(f.capture.port.postMessage).toHaveBeenCalledWith({ type: 'ready' })
    f.engine.dispose()
  })
  it('reports unsupported APIs without opening the microphone', async () => {
    const f = fixture()
    f.deps.supported = () => false
    await f.engine.start('', 'precise')
    expect(f.media.getUserMedia).not.toHaveBeenCalled()
    expect(f.engine.snapshot.message).toContain('対応していません')
    f.engine.dispose()
  })
  it('stops when an observed microphone permission is revoked', async () => {
    const permission = { state: 'granted', onchange: null as (() => void) | null }
    vi.stubGlobal('navigator', { permissions: { query: async () => permission } })
    const f = fixture()
    await f.engine.start('', 'standard')
    await Promise.resolve()
    permission.state = 'denied'
    permission.onchange?.()
    expect(f.engine.snapshot.message).toContain('権限が失効')
    expect(f.track.stop).toHaveBeenCalled()
    f.engine.dispose()
  })
  it('releases the stream after worklet loading fails', async () => {
    const f = fixture()
    f.context.audioWorklet.addModule.mockRejectedValue(Error('module unavailable'))
    await f.engine.start('', 'standard')
    expect(f.track.stop).toHaveBeenCalled()
    expect(f.context.close).toHaveBeenCalled()
    expect(f.engine.snapshot.status).toBe('error')
    f.engine.dispose()
  })
  it('releases input if creating a replacement worker fails', async () => {
    const f = fixture()
    await f.engine.start('', 'standard')
    f.deps.createWorker = () => { throw Error('worker unavailable') }
    expect(() => f.engine.setMode('precise')).not.toThrow()
    expect(f.engine.snapshot.status).toBe('idle')
    expect(f.track.stop).toHaveBeenCalled()
    expect(f.engine.snapshot.message).toContain('解析モードを切り替えられません')
    f.engine.dispose()
  })
})
