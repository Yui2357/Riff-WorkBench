import { defaultSettings } from '../src/metronome/settings'
import { defaultTunerSettings } from '../src/tuner/settings'
if (!import.meta.env.DEV) throw Error('QA fixture is development only')
const query = new URLSearchParams(location.search),
  scenario = query.get('case') ?? 'fresh'
if (query.get('motion') === 'reduce') {
  const nativeMatch = window.matchMedia.bind(window)
  window.matchMedia = (q:string) => q === '(prefers-reduced-motion: reduce)' ? Object.assign(new EventTarget(), {matches:true,media:q,onchange:null,addListener:()=>{},removeListener:()=>{},dispatchEvent:()=>true}) as MediaQueryList : nativeMatch(q)
}
const namespace = `riff-workbench--tuner-qa--${query.get('run') ?? 'local'}--${scenario}`
const nativeOpen = indexedDB.open.bind(indexedDB)
let created = false
const db = await new Promise<IDBDatabase>((resolve, reject) => {
  const r = nativeOpen(namespace, 1)
  r.onupgradeneeded = () => {
    created = true
    r.result.createObjectStore('settings')
  }
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})
if (created && scenario !== 'fresh') {
  const tx = db.transaction('settings', 'readwrite'),
    store = tx.objectStore('settings')
  const metro = defaultSettings()
  metro.bpm = 151
  metro.division = 2
  metro.swing = 66.7
  metro.volume = 41
  store.put({ version: 1, theme: 'light' }, 'app')
  store.put({ version: 1, enabled: true }, 'help-mode')
  store.put({ version: 1, settings: metro }, 'metronome')
  if (scenario === 'invalid') store.put({ version: 99, settings: defaultTunerSettings() }, 'tuner')
  if (scenario === 'legacy-fine' || scenario === 'legacy-normal') {
    const { tunerType: _type, detail: _detail, ...settings } = defaultTunerSettings()
    store.put({ version: 1, settings: { ...settings, view: scenario === 'legacy-fine' ? 'fine' : 'needle', analysisMode: 'precise', deviceId: 'qa-b', stringIndex: 1 } }, 'tuner')
  }
  await new Promise<void>((resolve) => {
    tx.oncomplete = () => resolve()
  })
}
db.close()
Object.defineProperty(indexedDB, 'open', {
  value: (name: string, version?: number) =>
    nativeOpen(name === 'riff-workbench' ? namespace : name, version),
})

// Real Web Audio -> real MediaStream -> unchanged production capture/Worker/DSP/UI.
// Only the browser device provider is replaced, and it exists only in this dev entry.
const media = navigator.mediaDevices
const requestLog: unknown[] = [],
  tracks: MediaStreamTrack[] = [],
  workerMeasurements: unknown[] = []
let denied = false,
  sourceContext: AudioContext | null = null,
  destination: MediaStreamAudioDestinationNode | null = null
let oscillator: OscillatorNode | null = null,
  gain: GainNode | null = null,
  noiseGain: GainNode | null = null
let stoppedTracks = 0,
  startedAt = 0,
  firstConfirmedMs: number | null = null
const signals: Record<string, { hz: number; harmonics: number[]; amplitude: number; noise?: number }> = {
  e2: { hz: 82.4068892282175, harmonics: [0.6, 0.2, 0.1], amplitude: 0.5 },
  c2: { hz: 65.40639132514966, harmonics: [0.6, 0.2, 0.1], amplitude: 0.5 },
  a2: { hz: 110, harmonics: [1], amplitude: 0.4 },
  minus1: { hz: 110 * 2 ** (-1 / 1200), harmonics: [1], amplitude: .4 },
  plus1: { hz: 110 * 2 ** (1 / 1200), harmonics: [1], amplitude: .4 },
  minus5: { hz: 110 * 2 ** (-5 / 1200), harmonics: [1], amplitude: .4 },
  plus5: { hz: 110 * 2 ** (5 / 1200), harmonics: [1], amplitude: .4 },
  strong2: { hz: 110 * 2 ** (5 / 1200), harmonics: [.02, .7, .25], amplitude: .5 },
  e6: { hz: 1318.51022765148 * 2 ** (20 / 1200), harmonics: [1], amplitude: .4 },
  minus50: { hz: 110 * 2 ** (-50 / 1200), harmonics: [1], amplitude: 0.4 },
  minus20: { hz: 110 * 2 ** (-20 / 1200), harmonics: [1], amplitude: 0.4 },
  plus20: { hz: 110 * 2 ** (20 / 1200), harmonics: [1], amplitude: 0.4 },
  plus50: { hz: 110 * 2 ** (50 / 1200), harmonics: [1], amplitude: 0.4 },
  plus80: { hz: 110 * 2 ** (80 / 1200), harmonics: [1], amplitude: 0.4 },
  weak: { hz: 329.6275569128699, harmonics: [0.03, 0.65, 0.3], amplitude: 0.5 },
  silence: { hz: 110, harmonics: [1], amplitude: 0 },
  low: { hz: 110, harmonics: [1], amplitude: .001 },
  noise: { hz: 110, harmonics: [1], amplitude: 0, noise: 0.4 },
  clip: { hz: 110, harmonics: [1], amplitude: 1.7 },
}
function updateSignal() {
  if (!sourceContext || !oscillator || !gain || !noiseGain) return
  const selected = (document.querySelector('#qa-signal') as HTMLSelectElement).value
  const s = signals[selected]
  const real = new Float32Array(s.harmonics.length + 1),
    imaginary = new Float32Array(s.harmonics.length + 1)
  s.harmonics.forEach((a, i) => {
    imaginary[i + 1] = a
  })
  oscillator.setPeriodicWave(
    sourceContext.createPeriodicWave(real, imaginary, { disableNormalization: true }),
  )
  oscillator.frequency.setValueAtTime(s.hz, sourceContext.currentTime)
  gain.gain.setValueAtTime(s.amplitude, sourceContext.currentTime)
  noiseGain.gain.setValueAtTime(s.noise ?? 0, sourceContext.currentTime)
}
async function syntheticInput(constraints: MediaStreamConstraints): Promise<MediaStream> {
  requestLog.push(constraints)
  if (denied) throw new DOMException('QA simulated denial', 'NotAllowedError')
  if (!sourceContext) {
    sourceContext = new AudioContext()
    destination = sourceContext.createMediaStreamDestination()
    oscillator = sourceContext.createOscillator()
    gain = sourceContext.createGain()
    oscillator.connect(gain)
    gain.connect(destination)
    const buffer = sourceContext.createBuffer(1, sourceContext.sampleRate * 2, sourceContext.sampleRate)
    let seed = 123
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      data[i] = seed / 2147483648 - 1
    }
    const noise = sourceContext.createBufferSource()
    noise.buffer = buffer
    noise.loop = true
    noiseGain = sourceContext.createGain()
    noise.connect(noiseGain)
    noiseGain.connect(destination)
    noise.start()
    updateSignal()
    oscillator.start()
  }
  await sourceContext.resume()
  const stream = destination!.stream.clone()
  for (const track of stream.getTracks()) {
    const stop = track.stop.bind(track)
    let stopped = false
    track.stop = () => {
      if (!stopped) {
        stoppedTracks++
        stopped = true
      }
      stop()
    }
    tracks.push(track)
  }
  startedAt = performance.now()
  firstConfirmedMs = null
  return stream
}
Object.defineProperty(media, 'getUserMedia', { value: syntheticInput })
Object.defineProperty(media, 'enumerateDevices', {
  value: async () => [
    { kind: 'audioinput', deviceId: 'qa-a', label: 'QA 合成入力 A', groupId: '' },
    { kind: 'audioinput', deviceId: 'qa-b', label: 'QA 合成入力 B', groupId: '' },
  ],
})
const NativeWorker = Worker
let workersCreated = 0, workersTerminated = 0, capturesCreated = 0, capturesClosed = 0
const contexts: AudioContext[] = [], NativeContext = AudioContext
Object.defineProperty(window, 'AudioContext', { value: class extends NativeContext {
  constructor(options?: AudioContextOptions) { super(options); contexts.push(this) }
} })
Object.defineProperty(window, 'Worker', {
  value: class extends NativeWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      workersCreated++
      this.addEventListener('message', (event) => {
        const m = event.data?.measurement
        if (!m) return
        workerMeasurements.push({ ...m, generation: event.data.generation, receivedAtMs: performance.now() })
        if (workerMeasurements.length > 3000) workerMeasurements.shift()
        if (m.frequency && firstConfirmedMs === null) firstConfirmedMs = performance.now() - startedAt
      })
    }
    terminate() { workersTerminated++; super.terminate() }
  },
})
const NativeCapture = AudioWorkletNode
const monitors: AnalyserNode[] = []
Object.defineProperty(window, 'AudioWorkletNode', {
  value: class extends NativeCapture {
    constructor(context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
      super(context, name, options)
      if (name === 'riff-tuner-capture') {
        capturesCreated++
        const close = this.port.close.bind(this.port)
        this.port.close = () => { capturesClosed++; close() }
        const analyser = context.createAnalyser(),
          silent = context.createGain()
        silent.gain.value = 0
        this.connect(analyser)
        analyser.connect(silent)
        silent.connect(context.destination)
        monitors.push(analyser)
      }
    }
  },
})
document.querySelector('#qa-signal')!.addEventListener('change', updateSignal)
document.querySelector('#qa-compact')!.addEventListener('click',()=>{
  const compact=document.querySelector('#qa-bar')!.classList.toggle('compact')
  document.querySelector('#qa-compact')!.textContent=compact?'検証バーを開く':'検証バーをたたむ'
})
document.querySelector('#qa-deny')!.addEventListener('click', () => {
  denied = !denied
  document.querySelector('#qa-deny')!.textContent = `権限拒否：${denied ? 'ON' : 'OFF'}`
})
document.querySelector('#qa-end')!.addEventListener('click', () => {
  for (const t of tracks.filter((t) => t.readyState === 'live')) t.dispatchEvent(new Event('ended'))
})
document.querySelector('#qa-read')!.addEventListener('click', async () => {
  document.querySelector('#qa-evidence')!.textContent = '読み込み中…'
  const r = nativeOpen(namespace, 1),
    current = await new Promise<IDBDatabase>((resolve) => {
      r.onsuccess = () => resolve(r.result)
    })
  const values: Record<string, unknown> = {},
    tx = current.transaction('settings', 'readonly')
  for (const key of ['app', 'metronome', 'help-mode', 'tuner']) {
    const read = tx.objectStore('settings').get(key)
    read.onsuccess = () => {
      values[key] = read.result ?? null
    }
  }
  tx.oncomplete = () => {
    current.close()
    const captureOutputPeak = Math.max(
      0,
      ...monitors.map((a) => {
        const b = new Float32Array(a.fftSize)
        a.getFloatTimeDomainData(b)
        return Math.max(...b.map(Math.abs))
      }),
    )
    document.querySelector('#qa-evidence')!.textContent = JSON.stringify(
      {
        syntheticInput: true,
        collectedAt: new Date().toISOString(),
        browser: navigator.userAgent,
        analysisMode: document.querySelector('.tuner-analysis-label')?.textContent ?? null,
        displayedCents: document.querySelector('.tuner-display')?.getAttribute('data-cents') ?? null,
        requestCount: requestLog.length,
        constraints: requestLog,
        activeTracks: tracks.filter((t) => t.readyState === 'live').length,
        stoppedTracks,
        resources: { workersCreated, workersTerminated, activeWorkers: workersCreated-workersTerminated, capturesCreated, capturesClosed, activeCaptures: capturesCreated-capturesClosed, contextsCreated: contexts.length, activeContexts: contexts.filter(c=>c.state!=='closed').length, contextStates: contexts.map(c=>c.state) },
        firstConfirmedMs,
        captureOutputPeak,
        latestMeasurements: workerMeasurements.slice(-8),
        records: values,
      },
      null,
      2,
    )
  }
})
// App-owned QA sequence: only the synthetic PCM generator changes. Production UI and analysis are untouched.
const sequenceButton = document.querySelector<HTMLButtonElement>('#qa-sequence')!
sequenceButton.addEventListener('click', async () => {
  sequenceButton.disabled = true
  const result = document.querySelector('#qa-motion')!, startIndex = workerMeasurements.length
  const frames: Record<string,unknown>[] = [], segments: Record<string,unknown>[] = []
  let recording = true
  const sample = (time:number) => {
    if (!recording) return
    const svg=document.querySelector<SVGElement>('.strobe-pattern')
    frames.push({ timeMs:time, signal:(document.querySelector('#qa-signal') as HTMLSelectElement).value, moving:svg?.dataset.moving??null, visualCycles:svg?.dataset.visualCycles??null, transform:svg?.querySelector('pattern')?.getAttribute('patternTransform')??null, cents:document.querySelector('.tuner-display')?.getAttribute('data-cents')??null, status:document.querySelector('.strobe-status')?.textContent??null })
    requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
  for (const name of ['a2','minus1','plus1','minus5','plus5','minus20','plus20','minus50','plus50','strong2','silence','a2']) {
    (document.querySelector('#qa-signal') as HTMLSelectElement).value=name
    updateSignal()
    segments.push({ signal:name, startMs:performance.now(), inputHz:signals[name].hz, cents:1200*Math.log2(signals[name].hz/110) })
    sequenceButton.textContent=`記録中：${name}`
    await new Promise(resolve=>setTimeout(resolve,1400))
  }
  recording=false
  result.textContent=JSON.stringify({ syntheticInput:true, note:'Real MediaStream/Worklet/Worker/production I/Q and actual rAF DOM transforms; fixture PCM replaces hardware only', sampleRate:sourceContext?.sampleRate, segments, measurements:workerMeasurements.slice(startIndex), frames },null,2)
  result.setAttribute('data-complete','true')
  sequenceButton.textContent='動作記録を再実行'; sequenceButton.disabled=false
})
await import('../src/main')
