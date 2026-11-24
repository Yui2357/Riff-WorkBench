// Independent, deterministic PCM oracle. Does not import the production DSP.
export const PROFILES = ['harmonic', 'weak-fundamental', 'decay', 'hum50', 'hum60', 'hum-drift', 'hum-harmonic', 'hum-white', 'noise', 'colored-only', 'silence']
export function renderSignal({ midi = 40, cents = 0, sampleRate = 48000, seconds = 6, profile = 'harmonic', seed = 20261116 } = {}) {
  if (![44100, 48000, 96000].includes(sampleRate) || !Number.isFinite(seconds) || seconds < .1 || seconds > 30 ||
      !Number.isInteger(midi) || midi < 36 || midi > 88 || !Number.isFinite(cents) || Math.abs(cents) > 100 ||
      !PROFILES.includes(profile) || !Number.isInteger(seed)) throw Error('Invalid lab signal specification')
  const targetHz = 440 * 2 ** ((midi - 69) / 12)
  const hz = targetHz * 2 ** (cents / 1200)
  const samples = new Float32Array(Math.round(sampleRate * seconds))
  const amplitudes = profile === 'weak-fundamental' ? [.02, .35, .18, .08] : [.3, .12, .06]
  let state = seed >>> 0, colored = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const noise = state / 2147483648 - 1
    colored = .9 * colored + .1 * noise
    const envelope = Math.min(1, t / .02) * (profile === 'decay' ? Math.exp(-t * .5) : 1)
    let value = 0
    if (!['noise', 'colored-only', 'silence'].includes(profile)) {
      for (let h = 1; h <= amplitudes.length; h++) {
        if (h * hz < sampleRate / 2) value += amplitudes[h - 1] * Math.sin(2 * Math.PI * hz * h * t + h * .17)
      }
      value *= envelope
      if (profile.startsWith('hum')) {
        const humHz = profile === 'hum50' ? 50 : profile === 'hum-drift' ? 59.6 : 60
        value += .06 * Math.sin(2 * Math.PI * humHz * t)
        if (profile === 'hum-harmonic') value += .03 * Math.sin(2 * Math.PI * 120 * t + .39)
        if (profile === 'hum-white') value += .04 * noise
      }
    }
    if (profile === 'noise') value = .12 * noise
    if (profile === 'colored-only') value = .48 * colored
    if (Math.abs(value) > 1) throw Error('Fixture clipping: adjust amplitudes explicitly')
    samples[i] = value
  }
  return { samples, spec: { midi, cents, sampleRate, seconds, profile, seed, targetHz,
    fundamentalHz: ['noise', 'colored-only', 'silence'].includes(profile) ? null : hz,
    oracle: 'analytic harmonic PCM; not physical guitar or calibrated microphone', channels: 1 } }
}

export function encodeWav(samples, sampleRate) {
  if (!(samples instanceof Float32Array) || !Number.isInteger(sampleRate) || sampleRate <= 0) throw Error('Invalid PCM')
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const v = new DataView(buffer)
  const word = (offset, s) => [...s].forEach((c, i) => v.setUint8(offset + i, c.charCodeAt(0)))
  word(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); word(8, 'WAVE'); word(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true)
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); word(36, 'data'); v.setUint32(40, samples.length * 2, true)
  samples.forEach((x, i) => {
    if (!Number.isFinite(x) || Math.abs(x) > 1) throw Error('Non-finite or clipping PCM')
    v.setInt16(44 + 2 * i, Math.round(x * (x < 0 ? 32768 : 32767)), true)
  })
  return new Uint8Array(buffer)
}
