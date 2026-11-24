import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSignal, encodeWav } from '../signals.mjs'

test('oracle frequency is independently recoverable from PCM zero crossings', () => {
  // Use fundamental + harmonics: locate positive fundamental crossings over a long window.
  for (const sampleRate of [44100, 48000]) {
    const { samples, spec } = renderSignal({ midi: 40, cents: 8, sampleRate, seconds: 4 })
    const crossings = []
    for (let i = sampleRate; i < samples.length; i++) {
      if (samples[i - 1] < 0 && samples[i] >= 0) crossings.push(i - 1 - samples[i - 1] / (samples[i] - samples[i - 1]))
    }
    const measured = (crossings.length - 1) * sampleRate / (crossings.at(-1) - crossings[0])
    assert.ok(Math.abs(1200 * Math.log2(measured / spec.fundamentalHz)) < .001)
  }
})
test('noise and WAV are reproducible; header, length and PCM quantization agree', () => {
  const a = renderSignal({ seconds: .1, profile: 'noise' }), b = renderSignal({ seconds: .1, profile: 'noise' })
  assert.deepEqual(a.samples, b.samples)
  const wav = encodeWav(a.samples, a.spec.sampleRate), v = new DataView(wav.buffer)
  assert.equal(new TextDecoder().decode(wav.slice(0, 4)), 'RIFF')
  assert.equal(v.getUint32(24, true), 48000)
  assert.equal(v.getUint16(22, true), 1)
  assert.equal(v.getUint32(40, true), a.samples.length * 2)
  for (let i = 0; i < a.samples.length; i++) assert.ok(Math.abs(v.getInt16(44 + i * 2, true) / 32768 - a.samples[i]) < 1 / 32768)
  assert.equal(a.spec.fundamentalHz, null)
})
test('silence has no artificial fundamental and invalid/clipping specifications fail', () => {
  const { samples, spec } = renderSignal({ profile: 'silence', seconds: .1 })
  assert.ok(samples.every(x => x === 0)); assert.equal(spec.fundamentalHz, null)
  for (const input of [{ seconds: Infinity }, { sampleRate: 12 }, { midi: NaN }, { cents: NaN }, { profile: 'unknown' }]) assert.throws(() => renderSignal(input))
  assert.throws(() => encodeWav(new Float32Array([NaN]), 48000))
  assert.throws(() => encodeWav(new Float32Array([1.1]), 48000))
})
