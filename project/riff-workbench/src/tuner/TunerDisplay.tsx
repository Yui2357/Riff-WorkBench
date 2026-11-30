import { centsPosition, noteOf, tuningState } from './music'
import { StrobeView } from './StrobeView'
import type { StrobePhase } from './strobe'
export interface DisplayReading {
  frequency: number
  targetFrequency: number
  midi: number
  cents: number
  confidence: number
  acquiredAt: number
  noteName?: string
  phase?: StrobePhase
  receivedAtMs?: number
  ageAtReceipt?: number
}
export function TunerDisplay({
  reading,
  fine,
  waiting,
  tunerType = 'needle',
}: {
  reading: DisplayReading | null
  fine: boolean
  waiting: string
  tunerType?: 'needle' | 'strobe'
}) {
  const valid = reading && reading.confidence >= 0.8 && Number.isFinite(reading.cents) ? reading : null
  const note = valid ? noteOf(valid.midi) : null
  const name = valid?.noteName ?? note?.name
  const cents = valid?.cents ?? null,
    state = tuningState(cents)
  const stateLabel = { none: waiting, low: '低い', tuned: '合っています', high: '高い' }[state]
  const rounded = cents === null ? null : Number(cents.toFixed(1))
  const formatted = rounded === null ? '—' : `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}`
  const outside = cents !== null && Math.abs(cents) > 50
  return (
    <div
      className={`tuner-display ${fine ? 'is-fine' : 'is-needle'}${tunerType === 'strobe' ? ' is-strobe' : ''} state-${state}`}
      data-cents={cents ?? ''}
      data-detected={!!valid}
      data-acquired-at={valid?.acquiredAt ?? ''}
    >
      <div className="tuner-note" aria-label={note ? `${name}${note.octave}` : '音程未検出'}>
        <span>{name ?? '—'}</span>
        {note && <sub>{note.octave}</sub>}
      </div>
      {tunerType === 'strobe' && <StrobeView phase={valid?.phase ?? null} cents={cents} waiting={waiting} receivedAtMs={valid?.receivedAtMs ?? 0} ageAtReceipt={valid?.ageAtReceipt ?? 0} />}
      {fine ? (
        <>
          <div className="fine-values">
            <span>
              {valid ? valid.frequency.toFixed(2) : '—'} <small>Hz</small>
            </span>
            <strong>
              {formatted} <small>cent</small>
            </strong>
          </div>
          <div
            className="fine-gauge"
            role="img"
            aria-label={valid ? `音程差 ${formatted} cent${outside ? '、表示範囲外' : ''}` : '音程差未検出'}
          >
            <div className="fine-scale">
              <span className="flat-symbol">♭</span>
              <span className="sharp-symbol">♯</span>
              <div className="fine-track">
                <div className="fine-axis" />
                {[-50, -20, 0, 20, 50].map((tick) => (
                  <span
                    className={`fine-tick${tick === 0 ? ' centre' : ''}`}
                    key={tick}
                    style={{ left: `${centsPosition(tick)}%` }}
                  >
                    <i />
                    <small>
                      {tick > 0 ? '+' : ''}
                      {tick}
                    </small>
                  </span>
                ))}
                {valid && (
                  <div
                    className="fine-indicator"
                    data-testid="fine-indicator"
                    style={{ left: `${centsPosition(valid.cents)}%` }}
                  >
                    {formatted}
                  </div>
                )}
              </div>
            </div>
          </div>
          <p className="tuner-target-hz">目標 {valid ? valid.targetFrequency.toFixed(2) : '—'} Hz</p>
        </>
      ) : tunerType === 'needle' ? (
        <svg
          className="needle-gauge"
          viewBox="0 0 600 225"
          role="img"
          aria-label={valid ? `針：${stateLabel}${outside ? '、表示範囲外' : ''}` : '針：未検出'}
        >
          <path className="needle-arc" d="M 153 87 A 180 180 0 0 1 447 87" />
          {[-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50].map((tick) => {
            const a = (tick * 1.1 * Math.PI) / 180,
              x = Math.sin(a),
              y = Math.cos(a)
            return (
              <line
                className={tick === 0 ? 'needle-centre' : 'needle-tick'}
                key={tick}
                x1={300 + x * 165}
                y1={190 - y * 165}
                x2={300 + x * 180}
                y2={190 - y * 180}
              />
            )
          })}
          <text className="needle-sign" x="100" y="145">
            ♭
          </text>
          <text className="needle-sign" x="480" y="145">
            ♯
          </text>
          <text className="needle-zero" x="300" y="216" textAnchor="middle">
            0
          </text>
          {valid && (
            <g
              className="needle-hand"
              data-testid="needle"
              style={{ transform: `rotate(${(centsPosition(valid.cents) - 50) * 1.1}deg)` }}
            >
              <line x1="300" y1="190" x2="300" y2="40" />
              <circle cx="300" cy="190" r="6" />
            </g>
          )}
        </svg>
      ) : null}
      {tunerType === 'needle' ? <p className="tuner-pitch-state" role="status">
        {stateLabel}
        {outside && <span className="tuner-offscale"> {cents! < 0 ? '← −50' : '+50 →'} cent 範囲外</span>}
      </p> : outside ? <p className="tuner-offscale">{cents! < 0 ? '← −50' : '+50 →'} cent 範囲外</p> : null}
    </div>
  )
}
