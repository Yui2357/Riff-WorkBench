import type { AnalysisMode } from './settings'
import type { TunerTarget } from './settings'
import type { Measurement } from './tracker'
export interface CaptureFrame {
  samples: Float32Array
  sampleRate: number
  windowEnd: number
  dropped: number
}
export interface AnalysisRequest extends CaptureFrame {
  mode: AnalysisMode
  generation: number
  target?: TunerTarget
  targetRevision?: number
}
export interface AnalysisResponse {
  measurement: Measurement
  generation: number
  dropped: number
  targetRevision?: number
}
