// Independent test oracle: no production pitch, window, or phase helpers.
export interface NoiseProfile {
  name: string
  harmonics?: number[]
  hum?: number
  amount?: number
  overtone?: number
  noise?: number
  inharmonicity?: number
  decay?: number
  colored?: boolean
  impulses?: boolean
}
export const noiseProfiles: NoiseProfile[] = [
  { name: 'clean' },
  { name: 'hum50', hum: 50, amount: .06 },
  { name: 'hum60', hum: 60, amount: .06 },
  { name: 'hum60-loud', hum: 60, amount: .15 },
  { name: 'drift59.6', hum: 59.6, amount: .06 },
  { name: 'hum60-harmonic', hum: 60, amount: .06, overtone: .03 },
  { name: 'white', noise: .08 },
  { name: 'hum-white', hum: 60, amount: .06, noise: .04 },
  { name: 'weak-hum', harmonics: [.02, .35, .18, .08], hum: 60, amount: .06 },
  { name: 'inharmonic-decay', harmonics: [.12, .24, .12, .06], inharmonicity: .0002, decay: 1.4 },
  // Additional conditions not used while selecting the regression model.
  { name: 'drift50.4', hum: 50.4, amount: .06 },
  { name: 'hum50-harmonic', hum: 50, amount: .06, overtone: .03 },
  { name: 'colored-noise', noise: .08, colored: true },
  { name: 'impulses', noise: .08, impulses: true },
]
export function noisySignal(hz: number, sr: number, n: number, profile: NoiseProfile, offset = 0, seed = 13579): Float32Array {
  let colored = 0
  return Float32Array.from({ length: n }, (_, i) => {
    const t = (i + offset) / sr
    let value = 0
    ;(profile.harmonics ?? [.3, .12, .06]).forEach((a, k) => {
      const h = k + 1, f = hz * h * Math.sqrt((1 + (profile.inharmonicity ?? 0) * h * h) / (1 + (profile.inharmonicity ?? 0)))
      value += a * Math.exp(-(profile.decay ?? 0) * t) * Math.sin(2 * Math.PI * f * t + .43 * h)
    })
    if (profile.hum) value += (profile.amount ?? 0) * Math.sin(2 * Math.PI * profile.hum * t + .71)
      + (profile.overtone ?? 0) * Math.sin(4 * Math.PI * profile.hum * t + .39)
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const white = seed / 2147483648 - 1
    colored = .9 * colored + .1 * white
    let noise = profile.colored ? colored * 4 : white
    if (profile.impulses) noise = (i + offset) % 1777 < 3 ? white * 5 : white * .1
    return value + (profile.noise ?? 0) * noise
  })
}
