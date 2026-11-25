export type Accent = 'strong' | 'normal' | 'mute'
export type Division = 1 | 2 | 3 | 4
export interface MetronomeSettings {
  bpm: number
  numerator: number
  denominator: 4 | 8
  accents: Accent[]
  division: Division
  divisionLevels: number[]
  swing: number
  volume: number
  precount: 0 | 1 | 2
  ramp: { enabled: boolean; start: number; target: number; step: number; every: number }
  silence: { enabled: boolean; audible: number; silent: number }
}

export const METERS = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8'] as const

export function groupPatterns(numerator: number, denominator: number): number[][] {
  if (denominator === 8) {
    if (numerator === 6) return [[3, 3]]
    if (numerator === 7) return [[2, 2, 3], [2, 3, 2], [3, 2, 2]]
    if (numerator === 9) return [[3, 3, 3]]
    if (numerator === 12) return [[3, 3, 3, 3]]
  }
  return [[numerator]]
}

export function accentsForGroups(groups: number[]): Accent[] {
  return groups.flatMap((length) => Array.from({ length }, (_, i) => i === 0 ? 'strong' as const : 'normal' as const))
}

export function defaultSettings(): MetronomeSettings {
  return {
    bpm: 120, numerator: 4, denominator: 4, accents: accentsForGroups([4]),
    division: 1, divisionLevels: [1, 0.5, 0.5, 0.5], swing: 50, volume: 65, precount: 0,
    ramp: { enabled: false, start: 120, target: 160, step: 5, every: 4 },
    silence: { enabled: false, audible: 3, silent: 1 },
  }
}

export function clampBpm(value: number): number {
  return Number.isFinite(value) ? Math.min(300, Math.max(20, Math.round(value))) : 120
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function bounded(value: unknown, min: number, max: number, integer = false): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value))
}

// Unknown versions and malformed records must not silently overwrite the user's data.
export function decodeMetronome(value: unknown): MetronomeSettings {
  if (value === undefined) return defaultSettings()
  if (!record(value) || value.version !== 1 || !record(value.settings)) throw new Error('保存形式に対応していません。')
  const s = value.settings
  if (!bounded(s.bpm, 20, 300, true) || !bounded(s.numerator, 1, 12, true) ||
      (s.denominator !== 4 && s.denominator !== 8) || !Array.isArray(s.accents) || s.accents.length !== s.numerator ||
      !s.accents.every((x) => x === 'strong' || x === 'normal' || x === 'mute') ||
      ![1, 2, 3, 4].includes(s.division as number) || !Array.isArray(s.divisionLevels) || s.divisionLevels.length !== 4 ||
      !s.divisionLevels.every((x) => bounded(x, 0, 1)) || !bounded(s.swing, 50, 75) || !bounded(s.volume, 0, 100) ||
      ![0, 1, 2].includes(s.precount as number) || !record(s.ramp) || typeof s.ramp.enabled !== 'boolean' ||
      !bounded(s.ramp.start, 20, 300, true) || !bounded(s.ramp.target, 20, 300, true) || s.ramp.target < s.ramp.start ||
      !bounded(s.ramp.step, 1, 100, true) || !bounded(s.ramp.every, 1, 64, true) ||
      !record(s.silence) || typeof s.silence.enabled !== 'boolean' ||
      !bounded(s.silence.audible, 1, 64, true) || !bounded(s.silence.silent, 1, 64, true)) {
    throw new Error('保存された設定に不正な値があります。')
  }
  return {
    bpm: s.bpm, numerator: s.numerator, denominator: s.denominator, accents: [...s.accents] as Accent[],
    division: s.division as Division, divisionLevels: [...s.divisionLevels], swing: s.swing, volume: s.volume,
    precount: s.precount as 0 | 1 | 2,
    ramp: { enabled: s.ramp.enabled, start: s.ramp.start, target: s.ramp.target, step: s.ramp.step, every: s.ramp.every },
    silence: { enabled: s.silence.enabled, audible: s.silence.audible, silent: s.silence.silent },
  }
}

export function validateSettings(settings: MetronomeSettings): string | undefined {
  try { decodeMetronome({ version: 1, settings }); return undefined }
  catch { return 'BPMは20〜300、目標は開始BPM以上にしてください。上昇量は1〜100、小節数は1〜64の整数です。' }
}
