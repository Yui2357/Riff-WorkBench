import { MetronomeEngine, scheduleClick } from '../src/metronome/engine'
import { defaultSettings } from '../src/metronome/settings'
import type { MetronomeSettings } from '../src/metronome/settings'
import { Timeline } from '../src/metronome/timing'

const result = document.querySelector<HTMLPreElement>('#result')!
const button = document.querySelector<HTMLButtonElement>('#run')!
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function renderCase(name: string, settings: MetronomeSettings, duration: number) {
  const sampleRate = 48000
  const context = new OfflineAudioContext(1, Math.ceil(duration * sampleRate), sampleRate)
  const timeline = new Timeline(settings, 0.06)
  const expected: number[] = []
  while (timeline.peek().time < duration - 0.05) {
    const tick = timeline.take()
    if (tick.level > 0) { expected.push(tick.time); scheduleClick(context, context.destination, tick, () => {}) }
  }
  const buffer = await context.startRendering()
  const samples = buffer.getChannelData(0)
  const actual: number[] = []
  let lastNonzero = -10000
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) > 0.00001) {
      if (i - lastNonzero > sampleRate * 0.01) actual.push(i / sampleRate)
      lastNonzero = i
    }
  }
  const maxError = expected.length === actual.length ? Math.max(0, ...expected.map((t, i) => Math.abs(t - actual[i]))) : Infinity
  return { name, pass: maxError < 0.0002, expected, actual, maxErrorSeconds: maxError }
}

button.addEventListener('click', async () => {
  button.disabled = true
  result.textContent = '検証中…'
  let engine: MetronomeEngine | undefined
  try {
    const context = new AudioContext({ latencyHint: 'interactive' })
    const analyser = context.createAnalyser(); analyser.fftSize = 2048
    const originalGain = context.createGain.bind(context)
    const blackhole = originalGain(); blackhole.gain.value = 0; analyser.connect(blackhole); blackhole.connect(context.destination)
    let first = true
    context.createGain = () => { const gain = originalGain(); if (first) { first = false; gain.connect(analyser) }; return gain }
    const starts: { time: number; reservedAt: number }[] = []
    const originalOscillator = context.createOscillator.bind(context)
    context.createOscillator = () => {
      const oscillator = originalOscillator(); const start = oscillator.start.bind(oscillator)
      oscillator.start = (time = 0) => { starts.push({ time, reservedAt: context.currentTime }); start(time) }
      return oscillator
    }
    const states: unknown[] = []
    engine = new MetronomeEngine((state) => states.push(state), { createContext: () => context })
    const startPromise = engine.start(defaultSettings())
    await startPromise
    const samples = new Float32Array(analyser.fftSize)
    let livePeak = 0
    for (let i = 0; i < 140; i++) {
      analyser.getFloatTimeDomainData(samples)
      for (const value of samples) livePeak = Math.max(livePeak, Math.abs(value))
      await wait(10)
    }
    const liveState = context.state
    engine.stop()
    await wait(150)
    analyser.getFloatTimeDomainData(samples)
    const stoppedPeak = Math.max(...samples.map(Math.abs))
    engine.dispose(); engine = undefined
    const swing = defaultSettings(); swing.division = 2; swing.swing = 75
    const combined = defaultSettings(); combined.bpm = 300; combined.numerator = 2; combined.accents = ['strong', 'normal']; combined.precount = 1
    combined.ramp = { enabled: true, start: 280, target: 300, step: 15, every: 1 }; combined.silence = { enabled: true, audible: 1, silent: 1 }
    const mute = defaultSettings(); mute.division = 4; mute.accents[1] = 'mute'; mute.divisionLevels[2] = 0
    const offline = await Promise.all([renderCase('2分割・75%スウィング', swing, 2.2), renderCase('カウントイン・自動上昇・無音小節', combined, 2.3), renderCase('無音拍・無音分割', mute, 2.2)])
    const reservationsPass = starts.length >= 3 && starts.every((event, i) => event.time > event.reservedAt && (!i || Math.abs(event.time - starts[i - 1].time - 0.5) < 1e-9))
    result.textContent = JSON.stringify({
      pass: livePeak > 0.001 && stoppedPeak < 0.00001 && liveState === 'running' && reservationsPass && offline.every((test) => test.pass),
      userAgent: navigator.userAgent, liveState, livePeak, stoppedPeak, reservationsPass, starts, states, offline,
    }, null, 2)
  } catch (error) { result.textContent = JSON.stringify({ pass: false, error: String(error) }) }
  finally { engine?.dispose(); button.disabled = false }
})
