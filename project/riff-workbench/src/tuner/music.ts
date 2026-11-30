export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const
export const MIN_MIDI = 36 // C2
export const MAX_MIDI = 88 // E6; detection extends above the required E5.
export function midiFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}
export function frequencyMidi(hz: number): number {
  return hz > 0 && Number.isFinite(hz) ? 69 + 12 * Math.log2(hz / 440) : NaN
}
export function centsBetween(hz: number, target: number): number {
  return hz > 0 && target > 0 ? 1200 * Math.log2(hz / target) : NaN
}
export function noteOf(midi: number) {
  const rounded = Math.round(midi)
  return { midi: rounded, name: NOTE_NAMES[((rounded % 12) + 12) % 12], octave: Math.floor(rounded / 12) - 1 }
}
export function noteLabel(midi: number): string {
  const n = noteOf(midi)
  return `${n.name}${n.octave}`
}
export function presetNoteName(presetId: string, midi: number): string {
  return presetId === 'half-step-down'
    ? ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'][midi % 12]
    : noteOf(midi).name
}
export function presetNoteLabel(presetId: string, midi: number): string {
  return `${presetNoteName(presetId, midi)}${noteOf(midi).octave}`
}
export function centsPosition(cents: number): number {
  return Math.max(-50, Math.min(50, cents)) + 50
}
export function tuningState(cents: number | null): 'none' | 'low' | 'tuned' | 'high' {
  return cents === null || !Number.isFinite(cents)
    ? 'none'
    : cents < -2
      ? 'low'
      : cents > 2
        ? 'high'
        : 'tuned'
}

/** Retain the current chromatic target until 55 cents from its centre. No string selection. */
export class ChromaticTarget {
  private midi: number | null = null
  reset() {
    this.midi = null
  }
  get(hz: number): number {
    const value = frequencyMidi(hz)
    if (this.midi === null || Math.abs(value - this.midi) > 0.55) this.midi = Math.round(value)
    return this.midi
  }
}
