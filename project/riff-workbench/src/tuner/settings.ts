import { MAX_MIDI, MIN_MIDI } from './music'
export type AnalysisMode = 'standard' | 'precise'
export interface TuningPreset {
  id: string
  name: string
  notes: number[]
}
export const FACTORY_PRESETS: readonly TuningPreset[] = [
  { id: 'standard-e', name: 'Standard E', notes: [40, 45, 50, 55, 59, 64] },
  { id: 'half-step-down', name: 'Half Step Down', notes: [39, 44, 49, 54, 58, 63] },
  { id: 'd-standard', name: 'D Standard', notes: [38, 43, 48, 53, 57, 62] },
  { id: 'drop-d', name: 'Drop D', notes: [38, 45, 50, 55, 59, 64] },
  { id: 'drop-c-sharp', name: 'Drop C♯', notes: [37, 44, 49, 54, 58, 63] },
  { id: 'drop-c', name: 'Drop C', notes: [36, 43, 48, 53, 57, 62] },
  { id: 'dadgad', name: 'DADGAD', notes: [38, 45, 50, 55, 57, 62] },
  { id: 'open-d', name: 'Open D', notes: [38, 45, 50, 54, 57, 62] },
  { id: 'open-g', name: 'Open G', notes: [38, 43, 50, 55, 59, 62] },
]
export interface TunerSettings {
  targetMode: 'chromatic' | 'preset'
  presetId: string
  stringIndex: number
  tunerType: 'needle' | 'strobe'
  detail: 'normal' | 'fine'
  analysisMode: AnalysisMode
  customPresets: TuningPreset[]
  deviceId: string
  // A versioned record leaves room for a future display type without implementing it here.
}
export function defaultTunerSettings(): TunerSettings {
  return {
    targetMode: 'chromatic',
    presetId: 'standard-e',
    stringIndex: 0,
    tunerType: 'needle',
    detail: 'normal',
    analysisMode: 'standard',
    customPresets: [],
    deviceId: '',
  }
}
export function validatePreset(value: unknown): value is TuningPreset {
  if (!value || typeof value !== 'object') return false
  const p = value as TuningPreset
  return (
    typeof p.id === 'string' &&
    /^custom-[a-zA-Z0-9-]{1,80}$/.test(p.id) &&
    typeof p.name === 'string' &&
    p.name.trim().length > 0 &&
    p.name.length <= 40 &&
    Array.isArray(p.notes) &&
    p.notes.length === 6 &&
    p.notes.every((n) => Number.isInteger(n) && n >= MIN_MIDI && n <= MAX_MIDI)
  )
}
export function validateTunerSettings(value: unknown): value is TunerSettings {
  if (!value || typeof value !== 'object') return false
  const s = value as TunerSettings
  return (
    (s.targetMode === 'chromatic' || s.targetMode === 'preset') &&
    (s.tunerType === 'needle' || s.tunerType === 'strobe') &&
    (s.detail === 'normal' || s.detail === 'fine') &&
    (s.analysisMode === 'standard' || s.analysisMode === 'precise') &&
    Number.isInteger(s.stringIndex) &&
    s.stringIndex >= 0 &&
    s.stringIndex < 6 &&
    typeof s.deviceId === 'string' &&
    s.deviceId.length <= 512 &&
    Array.isArray(s.customPresets) &&
    s.customPresets.length <= 32 &&
    s.customPresets.every(validatePreset) &&
    new Set(s.customPresets.map((p) => p.id)).size === s.customPresets.length &&
    [...FACTORY_PRESETS, ...s.customPresets].some((p) => p.id === s.presetId)
  )
}
/** Version 1 used view=needle/fine for detail, not for renderer selection. */
export function migrateLegacyTuner(value: unknown): TunerSettings | null {
  if (!value || typeof value !== 'object' || !('view' in value) || (value.view !== 'needle' && value.view !== 'fine')) return null
  const { view, ...rest } = value
  const result = { ...rest, tunerType: 'needle', detail: view === 'fine' ? 'fine' : 'normal' }
  return validateTunerSettings(result) ? result : null
}
export interface TunerTarget { key: string; midi: number | null }
export function targetForSettings(settings: TunerSettings): TunerTarget {
  if (settings.targetMode === 'chromatic') return { key: 'chromatic', midi: null }
  const preset = [...FACTORY_PRESETS, ...settings.customPresets].find(p => p.id === settings.presetId)!
  const midi = preset.notes[settings.stringIndex]
  return { key: `${preset.id}/${settings.stringIndex}/${midi}`, midi }
}
export function upsertPreset(settings: TunerSettings, preset: TuningPreset): TunerSettings {
  if (!validatePreset(preset)) throw Error('プリセットの名前・6弦分の音程を確認してください。')
  const existing = settings.customPresets.some((p) => p.id === preset.id)
  if (!existing && settings.customPresets.length >= 32) throw Error('オリジナルプリセットは32件までです。')
  return {
    ...settings,
    presetId: preset.id,
    targetMode: 'preset',
    customPresets: existing
      ? settings.customPresets.map((p) => (p.id === preset.id ? structuredClone(preset) : p))
      : [...settings.customPresets, structuredClone(preset)],
  }
}
export function deletePreset(settings: TunerSettings, id: string): TunerSettings {
  if (FACTORY_PRESETS.some((p) => p.id === id)) throw Error('初期プリセットは削除できません。')
  return {
    ...settings,
    presetId: settings.presetId === id ? 'standard-e' : settings.presetId,
    customPresets: settings.customPresets.filter((p) => p.id !== id),
  }
}
