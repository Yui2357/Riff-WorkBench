/** Weighted harmonic regression. Hum is a fitted nuisance component, not a
 * notch in the input PCM: nearby musical fundamentals remain in the model. */
export interface HarmonicModel {
  frequency: number
  explainedFraction: number
  lowHarmonicFraction: number
  nuisanceRatio: number
  harmonics: { cosine: number; sine: number }[]
}
function harmonicModel(samples: Float32Array, sampleRate: number, count: number) {
  const n = samples.length, centre = (n - 1) / 2, sumWeight = (n - 1) / 2
  const weighted = new Float64Array(n)
  for (let i = 0; i < n; i++) weighted[i] = samples[i] * (.5 - .5 * Math.cos(2 * Math.PI * i / (n - 1)))
  // Exact transform of the symmetric sampled Hann window. This provides all
  // basis cross-terms without an O(samples * harmonics^2) covariance loop.
  const dirichlet = (hz: number) => {
    const angle = Math.PI * hz / sampleRate
    return Math.abs(angle) < 1e-10 ? n : Math.sin(n * angle) / Math.sin(angle)
  }
  const windowAt = (hz: number) => .5 * dirichlet(hz) + .25 * (dirichlet(hz - sampleRate / (n - 1)) + dirichlet(hz + sampleRate / (n - 1)))
  const project = (hz: number): [number, number] => {
    const step = 2 * Math.PI * hz / sampleRate, ca = Math.cos(step), sa = Math.sin(step)
    let c = Math.cos(-step * centre), s = Math.sin(-step * centre), re = 0, im = 0
    for (const x of weighted) {
      re += x * c; im += x * s
      const next = c * ca - s * sa; s = s * ca + c * sa; c = next
    }
    return [re, im]
  }
  const nuisance = [50, 60, 100, 120].map(hz => ({ hz, projection: project(hz) }))
  const dc = weighted.reduce((a, b) => a + b, 0)
  let energy = 0
  for (let i = 0; i < n; i++) energy += weighted[i] * samples[i]
  const regress = (frequencies: number[], rhs: number[], sine: boolean) => {
    const count = frequencies.length, lower = Array.from({ length: count }, () => new Float64Array(count))
    for (let i = 0; i < count; i++) for (let j = 0; j <= i; j++) {
      let value = .5 * (windowAt(frequencies[i] - frequencies[j]) + (sine ? -1 : 1) * windowAt(frequencies[i] + frequencies[j]))
      for (let k = 0; k < j; k++) value -= lower[i][k] * lower[j][k]
      if (i === j) {
        if (value < sumWeight * 1e-10) return null
        lower[i][j] = Math.sqrt(value)
      } else lower[i][j] = value / lower[j][j]
    }
    // b^T G^-1 b = ||L^-1 b||^2, no explicit inverse.
    const solved = new Float64Array(count)
    let power = 0
    for (let i = 0; i < count; i++) {
      let value = rhs[i]
      for (let k = 0; k < i; k++) value -= lower[i][k] * solved[k]
      solved[i] = value / lower[i][i]; power += solved[i] ** 2
    }
    const coefficients = new Float64Array(count)
    for (let i = count - 1; i >= 0; i--) {
      let value = solved[i]
      for (let k = i + 1; k < count; k++) value -= lower[k][i] * coefficients[k]
      coefficients[i] = value / lower[i][i]
    }
    return { power, coefficients }
  }
  const score = (hz: number) => {
    const musical = Array.from({ length: count }, (_, i) => hz * (i + 1)).filter(f => f < sampleRate * .45)
    const frequencies = [...musical], projections = musical.map(project)
    for (const component of nuisance) {
      // Do not create a near-duplicate column at an actual 100/120Hz note.
      if (musical.some(f => Math.abs(f - component.hz) < 1)) continue
      frequencies.push(component.hz); projections.push(component.projection)
    }
    const cosine = regress([0, ...frequencies], [dc, ...projections.map(p => p[0])], false)
    const sine = regress(frequencies, projections.map(p => p[1]), true)
    if (!cosine || !sine) return null
    const harmonics = musical.map((_, i) => ({ cosine: cosine.coefficients[i + 1], sine: sine.coefficients[i] }))
    let nuisancePower = 0
    for (let i = musical.length; i < frequencies.length; i++) nuisancePower += (cosine.coefficients[i + 1] ** 2 + sine.coefficients[i] ** 2) / 2
    return { frequency: hz, explainedFraction: (cosine.power + sine.power) / Math.max(energy, 1e-15),
      lowHarmonicFraction: harmonics.slice(0, 3).reduce((sum, h) => sum + (h.cosine ** 2 + h.sine ** 2) / 2, 0) * sumWeight / Math.max(energy, 1e-15),
      nuisanceRatio: nuisancePower * sumWeight / Math.max(energy, 1e-15), harmonics }
  }
  return score
}

export function fitHarmonicsWithHum(samples: Float32Array, sampleRate: number, seedHz: number, precise: boolean): HarmonicModel | null {
  const model = harmonicModel(samples, sampleRate, precise ? 6 : 3)
  const score = (hz: number) => model(hz)?.explainedFraction ?? -Infinity
  let low = seedHz * .965, high = seedHz * 1.035
  const ratio = (Math.sqrt(5) - 1) / 2
  let a = high - ratio * (high - low), b = low + ratio * (high - low), va = score(a), vb = score(b)
  for (let i = 0; i < (precise ? 23 : 17); i++) {
    if (va > vb) { high = b; b = a; vb = va; a = high - ratio * (high - low); va = score(a) }
    else { low = a; a = b; va = vb; b = low + ratio * (high - low); vb = score(b) }
  }
  return model((low + high) / 2)
}

/** Fixed-frequency fit for real PCM phase measurement, with no search or pitch animation. */
export function projectHarmonicsWithHum(samples: Float32Array, sampleRate: number, hz: number, count: number): HarmonicModel | null {
  return harmonicModel(samples, sampleRate, count)(hz)
}
