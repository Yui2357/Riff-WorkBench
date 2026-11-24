export function signal(
  hz: number,
  sampleRate: number,
  size: number,
  options: { harmonics?: number[]; noise?: number; phase?: number; offset?: number; decay?: number } = {},
): Float32Array {
  const { harmonics = [0.4], noise = 0, phase = 0.43, offset = 0, decay = 0 } = options
  let seed = 13579
  return Float32Array.from({ length: size }, (_, i) => {
    const t = (i + offset) / sampleRate
    let x = 0
    harmonics.forEach((a, k) => {
      x += a * Math.sin(2 * Math.PI * hz * (k + 1) * t + phase * (k + 1))
    })
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return x * Math.exp((-decay * i) / sampleRate) + noise * (seed / 2147483648 - 1)
  })
}
