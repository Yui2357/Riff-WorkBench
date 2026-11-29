import { analysisConfig } from './dsp'
import InlinePitchWorker from './pitch.worker?worker&inline'
import captureSource from '../../public/audio/tuner-capture.js?raw'
import type { AnalysisMode } from './settings'
import type { TunerTarget } from './settings'
import type { AnalysisResponse, CaptureFrame } from './protocol'
import { isFresh } from './tracker'
import type { Measurement } from './tracker'

export interface InputDevice {
  id: string
  label: string
}
export interface InputSnapshot {
  status: 'idle' | 'requesting' | 'running' | 'error'
  message: string
  devices: InputDevice[]
  measurement: Measurement | null
  actualSettings: MediaTrackSettings | null
  sampleRate: number | null
  processingMs: number
  dropped: number
  overloaded: boolean
}
export const idleInput = (): InputSnapshot => ({
  status: 'idle',
  message: '',
  devices: [],
  measurement: null,
  actualSettings: null,
  sampleRate: null,
  processingMs: 0,
  dropped: 0,
  overloaded: false,
})
export interface InputDependencies {
  media: MediaDevices | undefined
  createContext: () => AudioContext
  createWorker: () => Worker
  createCapture: (context: AudioContext, options: AudioWorkletNodeOptions) => AudioWorkletNode
  supported: () => boolean
  now: () => number
}
function browserDependencies(): InputDependencies {
  return {
    media: typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined,
    createContext: () => new AudioContext({ latencyHint: 'interactive' }),
    createWorker: () => import.meta.env.MODE === 'single'
      ? new InlinePitchWorker()
      : new Worker(new URL('./pitch.worker.ts', import.meta.url), { type: 'module' }),
    createCapture: (context, options) => new AudioWorkletNode(context, 'riff-tuner-capture', options),
    supported: () => typeof AudioWorkletNode !== 'undefined' && typeof Worker !== 'undefined',
    now: () => performance.now(),
  }
}
interface Session {
  token: number
  context: AudioContext
  stream?: MediaStream
  source?: MediaStreamAudioSourceNode
  capture?: AudioWorkletNode
  silent?: GainNode
  worker?: Worker
  timer?: ReturnType<typeof setInterval>
  generation: number
  busySince: number | null
  expensiveFrames: number
  permission?: PermissionStatus
}
export function inputError(error: unknown, selectedDevice = false): string {
  const name = error instanceof Error || error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'マイクを利用できません。ブラウザのマイク権限と安全な接続（HTTPS）を確認し、入力を開始し直してください。'
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return selectedDevice
      ? '選択した入力が見つかりません。既定の入力へ戻しました。接続を確認して入力を開始してください。'
      : '利用できる音声入力が見つかりません。機器の接続とOS・ブラウザの入力設定を確認してください。'
  if (name === 'NotReadableError')
    return '音声入力を開けません。他のアプリによる使用や機器の接続を確認してください。'
  return '音声入力を開始できませんでした。入力機器・ブラウザの対応状況を確認して、開始し直してください。'
}

/** Owns the entire input lifetime. Nothing is recorded, uploaded, or monitored to the speakers. */
export class TunerInputEngine {
  private state = idleInput()
  private token = 0
  private session?: Session
  private disposed = false
  private mode: AnalysisMode = 'standard'
  private target: TunerTarget = { key: 'chromatic', midi: null }
  private targetRevision = 0
  setTarget(target: TunerTarget) {
    if (target.key === this.target.key && target.midi === this.target.midi) return
    this.target = target; this.targetRevision++
    this.update({ measurement: null })
  }
  private deviceChanged = () => {
    void this.refreshDevices(true)
  }
  constructor(
    private notify: (snapshot: InputSnapshot) => void,
    private fallbackDevice: () => void,
    private deps: InputDependencies = browserDependencies(),
  ) {
    deps.media?.addEventListener('devicechange', this.deviceChanged)
  }
  get snapshot() {
    return this.state
  }
  private update(patch: Partial<InputSnapshot>) {
    this.state = { ...this.state, ...patch }
    if (!this.disposed) this.notify(this.state)
  }
  async refreshDevices(checkDisconnect = false): Promise<void> {
    if (!this.deps.media) return
    try {
      const list = (await this.deps.media.enumerateDevices()).filter((d) => d.kind === 'audioinput')
      if (this.disposed) return
      this.update({
        devices: list.map((d, i) => ({
          id: d.deviceId,
          label: d.label || `音声入力 ${i + 1}（名称未取得）`,
        })),
      })
      const activeId = this.session?.stream?.getAudioTracks()[0]?.getSettings().deviceId
      if (checkDisconnect && activeId && !list.some((d) => d.deviceId === activeId)) {
        this.stop('入力デバイスが切断されました。既定の入力で開始し直してください。')
        this.fallbackDevice()
      }
    } catch {
      this.update({ message: '入力デバイス一覧を取得できません。ブラウザの権限を確認してください。' })
    }
  }
  setMode(mode: AnalysisMode) {
    if (mode === this.mode) return
    this.mode = mode
    const session = this.session
    this.update({ measurement: null, overloaded: false, processingMs: 0, dropped: 0 })
    if (session?.capture && this.state.status === 'running') {
      try {
        session.worker?.terminate()
        session.generation++
        session.busySince = null
        session.expensiveFrames = 0
        this.attachWorker(session)
        const config = analysisConfig(session.context.sampleRate, mode)
        session.capture.port.postMessage({ type: 'configure', ...config, generation: session.generation })
      } catch {
        this.stop('解析モードを切り替えられませんでした。入力を開始し直してください。')
      }
    }
  }
  private current(session: Session): boolean {
    return !this.disposed && session.token === this.token && this.session === session
  }
  async start(deviceId: string, mode: AnalysisMode): Promise<void> {
    if (this.disposed) return
    this.stop()
    this.mode = mode
    if (!this.deps.media?.getUserMedia || !this.deps.supported()) {
      this.update({
        status: 'error',
        message:
          'この環境は音声入力・AudioWorklet・Workerに対応していません。HTTPS上の対応ブラウザを使用してください。',
      })
      return
    }
    this.update({ status: 'requesting', message: '', actualSettings: null, sampleRate: null })
    let session: Session | undefined
    try {
      // Called directly by a user gesture, before permission / module-loading awaits.
      const context = this.deps.createContext()
      session = { token: this.token, context, generation: 1, busySince: null, expensiveFrames: 0 }
      this.session = session
      await context.resume()
      if (!this.current(session)) {
        this.release(session)
        return
      }
      const stream = await this.deps.media.getUserMedia({
        video: false,
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: { ideal: false },
          noiseSuppression: { ideal: false },
          autoGainControl: { ideal: false },
          channelCount: { ideal: 1 },
        },
      })
      session.stream = stream
      if (!this.current(session)) {
        this.release(session)
        return
      }
      const track = stream.getAudioTracks()[0]
      if (!track) throw Error('No audio track')
      const ownSession = session
      track.onended = () => {
        if (this.current(ownSession)) {
          this.stop('音声入力が終了しました。権限と接続を確認して開始し直してください。')
          this.fallbackDevice()
        }
      }
      track.onmute = () => {
        if (this.current(ownSession))
          this.update({
            measurement: null,
            message: '音声入力が一時ミュートされています。入力が戻るまで測定を停止します。',
          })
      }
      track.onunmute = () => {
        if (this.current(ownSession)) this.update({ message: '' })
      }
      if (import.meta.env.MODE === 'single') {
        await context.audioWorklet.addModule(`data:text/javascript;charset=utf-8,${encodeURIComponent(captureSource)}`)
      } else {
        await context.audioWorklet.addModule(`${import.meta.env.BASE_URL}audio/tuner-capture.js`)
      }
      if (!this.current(session)) {
        this.release(session)
        return
      }
      const config = analysisConfig(context.sampleRate, this.mode)
      session.capture = this.deps.createCapture(context, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit',
        processorOptions: { ...config, generation: session.generation },
      })
      session.source = context.createMediaStreamSource(stream)
      session.silent = context.createGain()
      session.silent.gain.value = 0
      session.source.connect(session.capture)
      session.capture.connect(session.silent)
      session.silent.connect(context.destination)
      this.attachWorker(session)
      session.capture.port.onmessage = ({ data }: MessageEvent<CaptureFrame & { generation: number }>) => {
        if (!this.current(ownSession) || data.generation !== ownSession.generation) return
        if (!isFresh(data.windowEnd, context.currentTime) || track.muted) {
          ownSession.capture?.port.postMessage({ type: 'ready' })
          this.update({ measurement: null })
          return
        }
        ownSession.busySince = this.deps.now()
        ownSession.worker?.postMessage({ ...data, mode: this.mode, target: this.target, targetRevision: this.targetRevision }, [data.samples.buffer])
      }
      session.capture.onprocessorerror = () => {
        if (this.current(ownSession))
          this.stop('音声の取り込み処理が停止しました。入力を開始し直してください。')
      }
      context.onstatechange = () => {
        if (this.current(ownSession) && this.state.status === 'running' && context.state !== 'running')
          this.stop('音声入力が中断されました。入力を開始し直してください。')
      }
      if (context.state !== 'running') await context.resume()
      if (!this.current(session)) {
        this.release(session)
        return
      }
      if (context.state !== 'running') throw Error('Audio context did not resume')
      this.update({ status: 'running', actualSettings: track.getSettings(), sampleRate: context.sampleRate })
      session.timer = setInterval(() => {
        if (!this.current(ownSession)) return
        if (this.state.measurement && !isFresh(this.state.measurement.windowEnd, context.currentTime))
          this.update({ measurement: null })
        if (ownSession.busySince !== null && this.deps.now() - ownSession.busySince > 240)
          this.update({ measurement: null, overloaded: true })
        if (ownSession.busySince !== null && this.deps.now() - ownSession.busySince > 2000)
          this.stop('解析が追いつかず停止しました。標準モードで入力を開始し直してください。')
      }, 80)
      void this.watchPermission(session)
      void this.refreshDevices()
    } catch (error) {
      if (session && !this.current(session)) {
        this.release(session)
        return
      }
      this.stop()
      if (
        deviceId &&
        (error instanceof Error || error instanceof DOMException) &&
        ['NotFoundError', 'OverconstrainedError'].includes(error.name)
      )
        this.fallbackDevice()
      this.update({ status: 'error', message: inputError(error, !!deviceId) })
    }
  }
  private attachWorker(session: Session) {
    const worker = this.deps.createWorker()
    session.worker = worker
    worker.onmessage = ({ data }: MessageEvent<AnalysisResponse>) => {
      if (!this.current(session) || data.generation !== session.generation) return
      session.busySince = null
      if ((data.targetRevision ?? 0) !== this.targetRevision) { session.capture?.port.postMessage({ type: 'ready' }); return }
      const hopMs =
        (analysisConfig(session.context.sampleRate, this.mode).hopSize / session.context.sampleRate) * 1000
      session.expensiveFrames =
        data.measurement.processingMs > hopMs * 0.7
          ? session.expensiveFrames + 1
          : Math.max(0, session.expensiveFrames - 1)
      const overloaded = session.expensiveFrames >= 3 || data.dropped > this.state.dropped + 2
      this.update({
        measurement:
          isFresh(data.measurement.windowEnd, session.context.currentTime) &&
          !session.stream?.getAudioTracks()[0]?.muted
            ? { ...data.measurement, receivedAtMs: this.deps.now(), ageAtReceipt: session.context.currentTime - data.measurement.windowEnd }
            : null,
        processingMs: data.measurement.processingMs,
        dropped: data.dropped,
        overloaded,
      })
      session.capture?.port.postMessage({ type: 'ready' })
    }
    worker.onerror = (event) => {
      event.preventDefault()
      if (this.current(session)) this.stop('音程解析が停止しました。入力を開始し直してください。')
    }
  }
  private async watchPermission(session: Session) {
    try {
      if (typeof navigator === 'undefined' || !navigator.permissions) return
      const permission = await navigator.permissions.query({ name: 'microphone' as PermissionName })
      if (!this.current(session)) return
      session.permission = permission
      permission.onchange = () => {
        if (permission.state === 'denied' && this.current(session))
          this.stop('マイク権限が失効しました。ブラウザの権限を確認してください。')
      }
    } catch {
      /* Permissions API microphone querying is optional. Track ended remains monitored. */
    }
  }
  private release(session: Session) {
    if (session.timer) clearInterval(session.timer)
    if (session.permission) session.permission.onchange = null
    session.worker?.terminate()
    session.worker = undefined
    if (session.capture) {
      session.capture.port.postMessage({ type: 'stop' })
      session.capture.port.onmessage = null
      session.capture.port.close()
      session.capture.disconnect()
      session.capture = undefined
    }
    session.source?.disconnect()
    session.source = undefined
    session.silent?.disconnect()
    session.silent = undefined
    for (const track of session.stream?.getTracks() ?? []) {
      track.onended = null
      track.onmute = null
      track.onunmute = null
      track.stop()
    }
    session.stream = undefined
    session.context.onstatechange = null
    if (session.context.state !== 'closed') void session.context.close().catch(() => {})
  }
  stop(message = '') {
    this.token++
    if (this.session) this.release(this.session)
    this.session = undefined
    this.update({
      status: 'idle',
      measurement: null,
      message,
      processingMs: 0,
      dropped: 0,
      overloaded: false,
    })
  }
  dispose() {
    this.disposed = true
    this.stop()
    this.deps.media?.removeEventListener('devicechange', this.deviceChanged)
  }
}
