import { renderSignal } from '../lab/signals.mjs'
if (!import.meta.env.DEV) throw Error('Guitar Lab is development only')

const params = new URLSearchParams(location.search)
const source = params.get('source') === 'chromium' ? 'chromium-wav' : 'synthetic-buffer'
const namespace = `riff-workbench--guitar-lab--${params.get('run') ?? 'manual'}`
const nativeOpen = indexedDB.open.bind(indexedDB)
Object.defineProperty(indexedDB, 'open', { value: (name, version) => nativeOpen(name === 'riff-workbench' ? namespace : name, version) })
const state = { schemaVersion: 1, source, namespace, userAgent: navigator.userAgent, timeOrigin: performance.timeOrigin,
  measurements: [], frames: [], events: [], errors: [], constraints: [], truncated: false }
const tracks = [], contexts = [], workers = new Set(), captures = new Set()
let holdWorkerMessages = false
const heldMessages = []
const push = (array, value) => { array.push(value); if (array.length > 12000) { array.shift(); state.truncated = true } }
const event = (type, extra = {}) => push(state.events, { type, timeMs: performance.now(), ...extra })
const NativeWorker = Worker
window.Worker = class extends NativeWorker {
  constructor(...args) {
    super(...args); workers.add(this); event('worker-created')
    this.addEventListener('message', message => {
      const { data } = message
      if (data?.measurement) push(state.measurements, { ...data.measurement, generation: data.generation, receivedAtMs: performance.now() })
      if (holdWorkerMessages) {
        message.stopImmediatePropagation()
        heldMessages.push({ worker: this, data })
        event('worker-message-held')
      }
    })
  }
  terminate() { workers.delete(this); event('worker-terminated'); super.terminate() }
}
const NativeContext = AudioContext
window.AudioContext = class extends NativeContext {
  constructor(...args) { super(...args); contexts.push(this); event('context-created', { sampleRate: this.sampleRate }) }
}
const NativeCapture = AudioWorkletNode
window.AudioWorkletNode = class extends NativeCapture {
  constructor(...args) {
    super(...args); captures.add(this); event('capture-created')
    const close = this.port.close.bind(this.port)
    this.port.close = () => { captures.delete(this); event('capture-closed'); close() }
  }
}
let prepared = null
let bufferSource = null
const providers = new Set()
function updateProvider(provider) {
  provider.node?.stop(); provider.node?.disconnect()
  const node = provider.context.createBufferSource()
  const buffer = provider.context.createBuffer(1, prepared.samples.length, prepared.spec.sampleRate)
  buffer.copyToChannel(prepared.samples, 0); node.buffer = buffer; node.loop = true
  node.connect(provider.destination); node.start(); provider.node = node
  event('signal-started', { contextTime: provider.context.currentTime, spec: prepared.spec })
}
const media = navigator.mediaDevices
const realGetUserMedia = media.getUserMedia.bind(media)
Object.defineProperty(media, 'getUserMedia', { value: async constraints => {
  push(state.constraints, constraints); event('input-request')
  let stream
  if (source === 'chromium-wav') stream = await realGetUserMedia(constraints)
  else {
    if (!prepared) throw new DOMException('先にlabで信号を準備してください', 'NotAllowedError')
    const context = new NativeContext(), destination = context.createMediaStreamDestination()
    const provider = { context, destination, node: null }
    providers.add(provider); updateProvider(provider); await context.resume()
    stream = destination.stream
    bufferSource = provider
  }
  for (const track of stream.getTracks()) {
    tracks.push(track)
    const stop = track.stop.bind(track)
    const provider = source === 'synthetic-buffer' ? bufferSource : null
    track.stop = () => {
      stop(); event('track-stopped')
      if (provider && providers.has(provider)) {
        provider.node?.stop(); provider.node?.disconnect(); void provider.context.close(); providers.delete(provider)
      }
    }
    event('track-acquired', { settings: track.getSettings() })
  }
  return stream
} })
if (source === 'synthetic-buffer') Object.defineProperty(media, 'enumerateDevices', { value: async () => [] })

let lastFrame = 0
function frame(timeMs) {
  if (timeMs - lastFrame > 25) {
    const display = document.querySelector('.tuner-display'), svg = document.querySelector('.strobe-pattern')
    push(state.frames, { timeMs, cents: display?.getAttribute('data-cents') ?? '', detected: display?.getAttribute('data-detected'),
      moving: svg?.dataset.moving ?? null, epoch: svg?.dataset.phaseEpoch ?? null, visualCycles: svg?.dataset.visualCycles ?? null,
      transform: svg?.querySelector('pattern')?.getAttribute('patternTransform') ?? null,
      status: document.querySelector('.strobe-status')?.textContent ?? null })
    lastFrame = timeMs
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
window.addEventListener('error', e => push(state.errors, String(e.message)))
window.addEventListener('unhandledrejection', e => push(state.errors, String(e.reason)))
const snapshot = () => structuredClone({ ...state, collectedAt: new Date().toISOString(),
  resources: { activeWorkers: workers.size, activeCaptures: captures.size, activeContexts: contexts.filter(c => c.state !== 'closed').length,
    liveTracks: tracks.filter(t => t.readyState === 'live').length, activeSyntheticProviders: providers.size } })
// A dev-only observational API. Does not supply analysis results or bypass production freshness checks.
window.riffLab = {
  snapshot,
  clear: () => { state.measurements.length = 0; state.frames.length = 0; event('interval-reset'); state.truncated = false },
  // Timing fault injection only: keep the real Worker payload unchanged.
  holdWorker: hold => {
    holdWorkerMessages = hold
    event(hold ? 'hold-worker' : 'release-worker')
    if (!hold) for (const { worker, data } of heldMessages.splice(0)) {
      if (workers.has(worker)) worker.dispatchEvent(new MessageEvent('message', { data }))
    }
  },
}
document.querySelector('#lab-apply').addEventListener('click', () => {
  try {
    prepared = renderSignal({ midi: Number(document.querySelector('#lab-midi').value), cents: Number(document.querySelector('#lab-cents').value), profile: document.querySelector('#lab-profile').value })
    for (const provider of providers) updateProvider(provider)
    document.querySelector('#lab-status').textContent = `準備済み：${prepared.spec.fundamentalHz?.toFixed(4) ?? '基音なし'} Hz / ${prepared.spec.cents} cent。入力はアプリから開始してください。`
    event('signal-prepared', { spec: prepared.spec })
  } catch (error) { document.querySelector('#lab-status').textContent = error.message }
})
document.querySelector('#lab-clear').addEventListener('click', window.riffLab.clear)
document.querySelector('#lab-download').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' }))
  const a = document.createElement('a'); a.href = url; a.download = 'riff-guitar-lab.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
})
if (source === 'chromium-wav') {
  for (const key of ['midi', 'cents', 'profile']) {
    const control = document.querySelector(`#lab-${key}`)
    if (params.has(key)) control.value = params.get(key)
    control.disabled = true
  }
  document.querySelector('#lab-apply').disabled = true
  document.querySelector('#lab-status').textContent = 'Chromium WAV入力：生成条件はrunnerのmanifestに記録。マイク取得APIはChromium本来の実装を使用します。'
}
await import('../src/main.tsx')
