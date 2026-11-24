import { estimatePitch } from './dsp'
import { PitchTracker } from './tracker'
import { StrobeTracker } from './strobe'
import { ChromaticTarget, midiFrequency } from './music'
import type { AnalysisRequest, AnalysisResponse } from './protocol'
const tracker = new PitchTracker()
const phaseTracker = new StrobeTracker(), chromatic = new ChromaticTarget()
let generation = -1
let targetRevision = -1
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<AnalysisRequest>) => void) | null
  postMessage: (message: AnalysisResponse) => void
}
scope.onmessage = ({ data }) => {
  if (data.generation !== generation) {
    tracker.reset()
    phaseTracker.reset(); chromatic.reset()
    generation = data.generation
  }
  if (targetRevision !== (data.targetRevision ?? 0)) { phaseTracker.reset(); chromatic.reset(); targetRevision = data.targetRevision ?? 0 }
  const start = performance.now()
  const estimate = estimatePitch(data.samples, data.sampleRate, data.mode)
  const acquiredAt = data.windowEnd - data.samples.length / data.sampleRate / 2
  const measurement = tracker.process(
    estimate,
    data.mode,
    acquiredAt,
    data.windowEnd,
    performance.now() - start,
  )
  const target = data.target ?? { key: 'chromatic', midi: null }
  const midi = target.midi ?? (measurement.frequency ? chromatic.get(measurement.frequency) : null)
  const targetHz = midi === null ? 0 : midiFrequency(midi)
  measurement.phase = phaseTracker.process(data.samples, data.sampleRate, measurement, data.windowEnd, targetHz, `${targetRevision}/${target.key}/${midi}`)
  measurement.targetKey = target.key
  if (midi !== null) measurement.targetMidi = midi
  measurement.processingMs = performance.now() - start
  scope.postMessage({ measurement, generation, dropped: data.dropped, targetRevision })
}
