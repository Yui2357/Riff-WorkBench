import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
interface Capture {
  port: { onmessage: (e: { data: unknown }) => void; postMessage: ReturnType<typeof vi.fn> }
  process: (inputs: Float32Array[][], outputs: Float32Array[][]) => boolean
}
function fixture() {
  let Processor!: new (options: unknown) => Capture
  const scope = {
    Float32Array,
    sampleRate: 48000,
    currentTime: 0,
    AudioWorkletProcessor: class {
      port = { onmessage: null, postMessage: vi.fn() }
    },
    registerProcessor: (_name: string, ctor: typeof Processor) => {
      Processor = ctor
    },
  }
  runInNewContext(readFileSync('public/audio/tuner-capture.js', 'utf8'), scope)
  const processor = new Processor({ processorOptions: { windowSize: 512, hopSize: 128, generation: 1 } })
  let samples = 0
  const quantum = () => {
    const input = Float32Array.from({ length: 128 }, (_, i) => (samples + i) / 4096),
      output = new Float32Array(128).fill(1)
    scope.currentTime = samples / 48000
    const result = processor.process([[input]], [[output]])
    samples += 128
    return { result, output }
  }
  return { processor, quantum }
}
describe('real capture processor source', () => {
  it('collects chronological audio samples with an audio-clock timestamp and silent output', () => {
    const f = fixture()
    for (let i = 0; i < 4; i++) expect([...f.quantum().output].every((x) => x === 0)).toBe(true)
    const frame = f.processor.port.postMessage.mock.calls[0][0]
    expect(frame.windowEnd).toBeCloseTo(512 / 48000, 12)
    expect(frame.samples.length).toBe(512)
    expect(frame.samples[0]).toBe(0)
    expect(frame.samples[511]).toBe(511 / 4096)
    expect(frame.generation).toBe(1)
  })
  it('drops busy frames and sends the latest window after credit returns', () => {
    const f = fixture()
    for (let i = 0; i < 8; i++) f.quantum()
    expect(f.processor.port.postMessage).toHaveBeenCalledTimes(1)
    f.processor.port.onmessage({ data: { type: 'ready' } })
    f.quantum()
    const frame = f.processor.port.postMessage.mock.calls[1][0]
    expect(frame.dropped).toBe(4)
    expect(frame.samples[0]).toBe(640 / 4096)
    expect(frame.windowEnd).toBeCloseTo(1152 / 48000, 12)
  })
  it('clears old samples on reconfigure and terminates on stop', () => {
    const f = fixture()
    for (let i = 0; i < 4; i++) f.quantum()
    f.processor.port.onmessage({ data: { type: 'configure', windowSize: 512, hopSize: 128, generation: 2 } })
    for (let i = 0; i < 3; i++) f.quantum()
    expect(f.processor.port.postMessage).toHaveBeenCalledTimes(1)
    f.quantum()
    expect(f.processor.port.postMessage.mock.calls[1][0].generation).toBe(2)
    f.processor.port.onmessage({ data: { type: 'stop' } })
    expect(f.quantum().result).toBe(false)
  })
})
