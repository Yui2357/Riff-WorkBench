import { mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { renderSignal, encodeWav } from './signals.mjs'

export const cases = [
  { id: 'e2-plus8-48k', midi: 40, cents: 8, sampleRate: 48000, gate: 'accuracy' },
  { id: 'c2-minus5-44k', midi: 36, cents: -5, sampleRate: 44100, gate: 'accuracy' },
  { id: 'e4-plus5-48k', midi: 64, cents: 5, sampleRate: 48000, gate: 'accuracy' },
  { id: 'a2-zero-48k', midi: 45, cents: 0, sampleRate: 48000, gate: 'accuracy' },
  { id: 'a2-minus5-48k', midi: 45, cents: -5, sampleRate: 48000, gate: 'accuracy' },
  { id: 'weak-e2-plus8-48k', midi: 40, cents: 8, sampleRate: 48000, profile: 'weak-fundamental', gate: 'accuracy' },
  { id: 'silence-48k', profile: 'silence', gate: 'reject' },
  { id: 'noise-48k', profile: 'noise', gate: 'reject' },
  { id: 'hum60-c2-48k', midi: 36, cents: 8, profile: 'hum60', gate: 'accuracy' },
  { id: 'hum50-c2-44k', midi: 36, cents: -5, sampleRate: 44100, profile: 'hum50', gate: 'accuracy' },
  { id: 'hum-drift-c2-48k', midi: 36, cents: 8, profile: 'hum-drift', gate: 'accuracy' },
  { id: 'hum-harmonic-c2-48k', midi: 36, cents: 8, profile: 'hum-harmonic', gate: 'accuracy' },
  { id: 'hum-white-c2-48k', midi: 36, cents: 8, profile: 'hum-white', gate: 'accuracy' },
  { id: 'g2-near100-48k', midi: 43, cents: 35, gate: 'accuracy' },
  { id: 'colored-only-48k', profile: 'colored-only', gate: 'reject' },
  { id: 'decay-e2-48k', midi: 40, profile: 'decay', gate: 'characterize' },
]
export async function generate(directory = new URL('./generated/', import.meta.url)) {
  await mkdir(directory, { recursive: true })
  const rows = []
  for (const { id, gate, ...options } of cases) {
    // Long, non-looped capture avoids injecting an artificial phase/envelope
    // discontinuity while a slow CI browser is collecting a settled interval.
    const { samples, spec } = renderSignal({ seconds: 30, ...options })
    const bytes = encodeWav(samples, spec.sampleRate)
    await writeFile(new URL(`${id}.wav`, directory), bytes)
    rows.push({ id, gate, ...spec, pcmFormat: 'mono PCM16 little endian', frames: samples.length,
      sha256: createHash('sha256').update(bytes).digest('hex'), file: `${id}.wav` })
  }
  const manifest = { schemaVersion: 1, generatorVersion: 2, cases: rows }
  await writeFile(new URL('manifest.json', directory), JSON.stringify(manifest, null, 2))
  return manifest
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(await generate(), null, 2))
