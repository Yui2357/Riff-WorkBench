import { useEffect, useId, useRef, useState } from 'react'
import { centsBetween, centsPosition } from './music'
import { isStrobeFrameSafe, strobePosition, strobeScale } from './strobe'
import type { StrobePhase } from './strobe'

export function StrobeView({ phase, cents, waiting, receivedAtMs, ageAtReceipt }: {
  phase: StrobePhase | null; cents: number | null; waiting: string; receivedAtMs: number; ageAtReceipt: number
}) {
  const id = useId().replace(/:/g, '')
  const svg = useRef<SVGSVGElement>(null)
  const lastFrame = useRef({ time: 0, epoch: -1 })
  const [reduced, setReduced] = useState(false), [expired, setExpired] = useState(false), [slow, setSlow] = useState(false)
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    update(); media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    let frame = 0
    if (lastFrame.current.epoch !== phase?.epoch) lastFrame.current = { time: 0, epoch: phase?.epoch ?? -1 }
    setExpired(false)
    const element = svg.current
    if (!element) return
    if (reduced || phase?.status !== 'tracking') {
      element.dataset.moving = 'false'
      element.dataset.visualCycles = ''
      if (phase?.status !== 'tracking') setSlow(false)
    }
    const paint = (now: number) => {
      const position = strobePosition(phase, now, receivedAtMs, ageAtReceipt, reduced)
      const tooSlow = lastFrame.current.time > 0 && !isStrobeFrameSafe((phase?.deltaHz ?? 0)*strobeScale(phase?.targetHz ?? 440), now-lastFrame.current.time)
      lastFrame.current.time = now
      if (!reduced && phase?.status === 'tracking' && position === null) setExpired(true)
      setSlow(tooSlow)
      const active = position !== null && !tooSlow
      element.dataset.moving = String(active)
      element.dataset.visualCycles = active ? String(position) : ''
      element.dataset.frameTime = String(now)
      if (active) {
        for (let i = 0; i < 3; i++) {
          const pattern = element.querySelector(`#${id}-${i}`)
          const offset = ((position / 2 ** i) % 1 + 1) % 1 * 40
          pattern?.setAttribute('patternTransform', `translate(${offset} 0)`)
        }
      }
      // A single delayed frame must not permanently stop the render loop.
      // Keep checking while the measurement is fresh so a recovered frame rate
      // can resume safely; expiry still stops until a new measurement arrives.
      if (position !== null) frame = requestAnimationFrame(paint)
    }
    if (!reduced && phase?.status === 'tracking') frame = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(frame)
  }, [phase, receivedAtMs, ageAtReceipt, reduced, id])
  const phaseCents = phase?.deltaHz === null || !phase ? null : centsBetween(phase.targetHz + phase.deltaHz, phase.targetHz)
  const tooFast = !!phase && phase.deltaHz !== null && Math.abs(phase.deltaHz * strobeScale(phase.targetHz)) > 6.1
  const tracking = phase?.status === 'tracking' && !expired && !slow && !tooFast
  const label = !phase || phase.status === 'inactive' ? waiting : phase.status === 'uncertain' ? '位相と音程が不確かです' : phase.status === 'acquiring' ? '位相の安定を待っています' : tooFast ? '音程差が大きいため模様を停止しています。偏差表示を確認してください' : expired ? '測定の更新を待っています' : slow ? '描画が遅れています。偏差表示を確認してください' : phaseCents! < -.1 ? '← 低い' : phaseCents! > .1 ? '高い →' : 'ほぼ静止'
  return <div className={`strobe-view${reduced ? ' reduced-motion' : ''}`} data-phase-status={phase?.status ?? 'inactive'}>
    <div className="strobe-directions" aria-hidden="true"><span>♭ ←</span><span>→ ♯</span></div>
    <svg ref={svg} className="strobe-pattern" data-testid="strobe-pattern" data-phase-epoch={phase?.epoch ?? ''} data-moving="false" viewBox="0 0 600 144" role="img" aria-label={`ストロボ：${label}`}>
      <defs>{[0, 1, 2].map(i => <pattern key={i} id={`${id}-${i}`} patternUnits="userSpaceOnUse" width="40" height="44"><rect width={i === 0 ? 11 : 17} height="44" fill="currentColor" /></pattern>)}</defs>
      {[0, 1, 2].map(i => <rect key={i} className={`strobe-band band-${i}`} x="0" y={i * 50} width="600" height="44" fill={`url(#${id}-${i})`} />)}
      <line className="strobe-centre" x1="300" y1="0" x2="300" y2="144" />
    </svg>
    <p className={`strobe-status${tracking && Math.abs(phaseCents ?? Infinity) <= .1 ? ' at-reference' : ''}`} role="status">{label}</p>
    {(reduced || slow || tooFast) && <div className="strobe-reduced-deviation"><span>{reduced ? '動きを抑えた表示' : '音程の偏差'}</span><div className="strobe-static-scale"><i className="strobe-static-centre" />{cents !== null && <i className="strobe-static-marker" style={{ left: `${centsPosition(cents)}%` }} />}</div><strong>{cents === null ? '—' : `${cents > 0 ? '+' : ''}${Number(cents.toFixed(1)).toFixed(1)}`} cent</strong></div>}
  </div>
}
