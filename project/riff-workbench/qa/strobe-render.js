import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { StrobeView } from '../src/tuner/StrobeView'
if (!import.meta.env.DEV) throw Error('Development render test only')
// Isolated rendering regression. This supplies a declared phase, not a measured
// audio result, and is kept separate from the real Worklet/Worker sequence tests.
const callbacks = new Map()
let next = 1
window.requestAnimationFrame = callback => { const id = next++; callbacks.set(id, callback); return id }
window.cancelAnimationFrame = id => callbacks.delete(id)
window.renderLab = {
  pending: () => callbacks.size,
  tick: time => { const batch = [...callbacks.values()]; callbacks.clear(); batch.forEach(callback => callback(time)) },
}
createRoot(document.querySelector('#root')).render(createElement(StrobeView, {
  phase: { status: 'tracking', reason: 'tracking', cycles: 1, deltaHz: 3, targetHz: 110, harmonic: 1, acquiredAt: .95, windowEnd: 1, epoch: 1 },
  cents: 46.6, waiting: '待機', receivedAtMs: 1000, ageAtReceipt: 0,
}))
