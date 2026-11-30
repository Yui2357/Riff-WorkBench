import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { HelpModePreferences } from '../app/useHelpMode'
import { Link } from 'react-router'
import { HelpModeToggle } from '../components/HelpModeToggle'
import { PageHeader } from '../components/Ui'
import { MetronomeEngine } from '../metronome/engine'
import type { EngineState } from '../metronome/engine'
import { NumberField } from '../metronome/NumberField'
import { accentsForGroups, clampBpm, groupPatterns, METERS, validateSettings } from '../metronome/settings'
import type { Accent, Division, MetronomeSettings } from '../metronome/settings'
import { TapTempo } from '../metronome/timing'
import type { Tick } from '../metronome/timing'
import type { MetronomePreferences } from '../metronome/useMetronomeSettings'
import '../styles/metronome.css'

const accentNames = { strong: '強', normal: '通常', mute: '無音' }
const nextAccent: Record<Accent, Accent> = { strong: 'normal', normal: 'mute', mute: 'strong' }
const saveMessages = {
  loading: '設定を読み込んでいます…', ready: '設定はこのブラウザに自動保存されます。',
  saving: '設定を保存しています…', saved: '設定を保存しました。',
  'read-error': '保存済み設定を読み込めませんでした。変更はこのタブにだけ反映されます。元の保存内容は保持しています。',
  'write-error': '設定を保存できませんでした。変更はこのタブには反映されています。',
  invalid: '設定に不正な組み合わせがあります。修正するまで保存・再生できません。',
}

function useTransport(settings: MetronomeSettings) {
  const engine = useRef<MetronomeEngine | null>(null)
  const [state, setState] = useState<EngineState>({ status: 'stopped', message: '停止中' })
  const [visual, setVisual] = useState<Tick>()
  useEffect(() => {
    const instance = new MetronomeEngine((next) => {
      setState(next)
      if (next.status !== 'playing') setVisual(undefined)
    })
    engine.current = instance
    const hidden = () => { if (document.hidden) instance.interrupt('タブが非表示になったため停止しました。「再生」で先頭から再開してください。') }
    const pagehide = () => instance.interrupt('画面を離れたため停止しました。「再生」で先頭から再開してください。')
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', pagehide)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', pagehide)
      instance.dispose()
      engine.current = null
    }
  }, [])
  useEffect(() => { engine.current?.update(settings) }, [settings])
  useEffect(() => {
    if (state.status !== 'playing') return
    let frame: number
    const paint = () => {
      const tick = engine.current?.readVisual()
      setVisual((previous) => previous === tick ? previous : tick)
      frame = requestAnimationFrame(paint)
    }
    frame = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(frame)
  }, [state.status])
  return { engine, state, visual }
}

function HelpCopy({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  if (!enabled) return null
  return <p className="metro-hint" data-context-help="true">{children}</p>
}

export function MetronomePage({ preferences, helpMode }: { preferences: MetronomePreferences; helpMode: HelpModePreferences }) {
  const { settings: s, status, change, restoreDefaults } = preferences
  const showHelp = helpMode.enabled
  const { engine, state, visual } = useTransport(s)
  const tap = useRef(new TapTempo())
  const [tapMessage, setTapMessage] = useState('4回以上、一定の間隔でタップ')
  const active = state.status === 'playing' || state.status === 'starting'
  const invalid = validateSettings(s)
  const busy = status === 'loading'
  const groups = groupPatterns(s.numerator, s.denominator)
  const set = (patch: Partial<MetronomeSettings>) => change((previous) => ({ ...previous, ...patch }))
  const manualBpm = (bpm: number) => change((previous) => ({ ...previous, bpm: clampBpm(bpm), ramp: { ...previous.ramp, enabled: false } }))
  function setMeter(numerator: number, denominator: 4 | 8) {
    set({ numerator, denominator, accents: accentsForGroups(groupPatterns(numerator, denominator)[0]) })
  }
  function toggle() {
    if (active) engine.current?.stop()
    else if (!busy && !invalid) void engine.current?.start(s)
  }
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return
      const target = event.target
      if (target instanceof Element && target.closest('input, textarea, select, button, a, summary, [contenteditable], [role="button"]')) return
      event.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const displayBpm = visual?.bpm ?? (s.ramp.enabled ? s.ramp.start : s.bpm)
  const manualReference = s.ramp.enabled ? displayBpm : s.bpm
  const displayNumerator = visual?.numerator ?? s.numerator
  const displayDenominator = visual?.denominator ?? s.denominator
  const meterValue = `${s.numerator}/${s.denominator}`
  const knownMeter = METERS.some((meter) => meter === meterValue)
  const barLabel = visual ? visual.precount ? `カウントイン ${s.precount + visual.bar + 1} / ${s.precount}` : `第${visual.bar + 1}小節 · ${visual.silent ? '無音区間' : '発音区間'}` : s.precount ? `${s.precount}小節のカウントインから開始` : '第1小節から開始'

  return <div className="metronome-page">
    <Link className="metro-back" to="/tools">〈 ツールに戻る</Link>
    <div className="metro-page-heading">
      <PageHeader title="メトロノーム" description="" />
      <HelpModeToggle preferences={helpMode} />
    </div>
    <fieldset className="metro-controls" disabled={busy}>
      <legend className="sr-only">メトロノーム設定と再生</legend>
      <div className="metro-main-grid">
        <section className="metro-console" aria-label="再生コントロール">
          <div className="metro-console-top"><span className={`metro-state ${active ? 'is-playing' : ''}`}><i aria-hidden="true" />{busy ? 'LOADING' : active ? 'RUNNING' : 'READY'}</span><span>{displayNumerator}/{displayDenominator} · {displayDenominator === 4 ? '四分' : '八分'}音符基準</span></div>
          <div className="metro-tempo"><output aria-label="現在のBPM">{displayBpm}</output><span>BPM</span></div>
          <div className="metro-tempo-controls">
            <div className="metro-nudges"><button type="button" aria-label="BPMを5下げる" onClick={() => manualBpm(manualReference - 5)}>−5</button><button type="button" aria-label="BPMを1下げる" onClick={() => manualBpm(manualReference - 1)}>−1</button></div>
            <NumberField label="設定BPM" value={manualReference} min={20} max={300} onCommit={manualBpm} />
            <div className="metro-nudges"><button type="button" aria-label="BPMを1上げる" onClick={() => manualBpm(manualReference + 1)}>＋1</button><button type="button" aria-label="BPMを5上げる" onClick={() => manualBpm(manualReference + 5)}>＋5</button></div>
          </div>
          <HelpCopy enabled={showHelp}>20〜300 BPM。数値はEnter、または入力欄から移動すると確定します。</HelpCopy>
          <div className="metro-actions">
            <button type="button" className={`metro-play ${active ? 'is-playing' : ''}`} disabled={!active && !!invalid} onClick={toggle}>
              <span aria-hidden="true">{active ? '■' : '▶'}</span>{active ? '停止' : '再生'}<kbd>Space</kbd>
            </button>
            <button type="button" className="metro-tap" onClick={() => {
              const result = tap.current.tap(performance.now())
              if (result.bpm !== undefined) { manualBpm(result.bpm); setTapMessage(`${result.count}回 · ${result.bpm} BPMを適用`) }
              else setTapMessage(`${result.count}回 · 間隔をそろえて続けてください`)
            }}>TAP TEMPO</button>
          </div>
          <p className="metro-tap-feedback" role="status" aria-live="polite">{tapMessage === '4回以上、一定の間隔でタップ' ? (showHelp ? tapMessage : '') : tapMessage}</p>
          <ol className="metro-beats" aria-label="現在の拍位置">
            {Array.from({ length: displayNumerator }, (_, i) => <li key={i} className={visual?.beat === i ? 'current' : ''} aria-current={visual?.beat === i ? 'step' : undefined}>
              <span>{i + 1}</span><small>{accentNames[s.accents[i] ?? 'normal']}</small>
            </li>)}
          </ol>
          <p className={`metro-bar ${visual?.silent ? 'is-silent' : ''}`}>{barLabel}</p>
          {(state.status === 'error' || state.status === 'interrupted' || state.status === 'starting') &&
            <p className={`metro-system-message${state.status === 'starting' ? '' : ' storage-error'}`} role="status">{state.message}</p>}
        </section>
        <section className="metro-session" aria-labelledby="metro-session-title">
          <div className="metro-section-heading"><h2 id="metro-session-title">リズム設定</h2></div>
          <label className="metro-field"><span>拍子</span><select value={knownMeter ? meterValue : 'custom'} onChange={(event) => {
            if (event.target.value === 'custom') return
            const [n, d] = event.target.value.split('/').map(Number)
            setMeter(n, d as 4 | 8)
          }}>{METERS.map((meter) => <option key={meter}>{meter}</option>)}<option value="custom" disabled>カスタム {meterValue}</option></select></label>
          <details className="metro-custom"><summary>カスタム拍子</summary><div className="metro-two-fields">
            <label className="metro-field"><span>分子</span><select value={s.numerator} onChange={(event) => setMeter(Number(event.target.value), s.denominator)}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
            <label className="metro-field"><span>分母</span><select value={s.denominator} onChange={(event) => setMeter(s.numerator, Number(event.target.value) as 4 | 8)}><option value="4">4</option><option value="8">8</option></select></label>
          </div></details>
          <HelpCopy enabled={showHelp}>BPMは拍子の分母の音価が基準です。6/8の120 BPMは八分音符が毎分120回です。</HelpCopy>
          <label className="metro-field"><span>1拍の刻み方</span><select value={s.division} onChange={(event) => set({ division: Number(event.target.value) as Division })}>
            <option value="1">基本拍のみ（分割なし）</option><option value="2">2分割</option><option value="3">3分割</option><option value="4">4分割</option>
          </select></label>
          <label className="metro-field"><span>音量 <output>{s.volume}%</output></span><input aria-label="音量" type="range" min="0" max="100" value={s.volume} onChange={(event) => set({ volume: Number(event.target.value) })} /></label>
          <div className="metro-training-summary"><span>トレーニング</span><strong>{s.ramp.enabled ? `${s.ramp.start} → ${s.ramp.target} BPM` : '一定テンポ'}</strong><p>{s.silence.enabled ? `発音 ${s.silence.audible}小節 / 無音 ${s.silence.silent}小節` : 'すべての小節でクリック'}</p></div>
        </section>
      </div>
      <details className="metro-details">
        <summary><span><strong>詳細設定</strong>{showHelp && <small>アクセント・スウィング・反復トレーニング</small>}</span><span className="metro-expand" aria-hidden="true">＋</span></summary>
        <div className="metro-detail-grid">
          <section className="metro-detail-section" aria-labelledby="accent-title">
            <h2 id="accent-title">拍のアクセント</h2><HelpCopy enabled={showHelp}>各拍を押すと「強 → 通常 → 無音」。無音の拍は分割音も鳴りません。</HelpCopy>
            <div className="metro-group-buttons">{groups.map((group) => {
              const accents = accentsForGroups(group)
              return <button key={group.join('+')} type="button" aria-pressed={accents.join() === s.accents.join()} onClick={() => set({ accents })}>{group.join(' + ')}</button>
            })}</div>
            <div className="metro-accent-buttons">{s.accents.map((accent, index) => <button type="button" key={index} className={`accent-${accent}`} aria-label={`${index + 1}拍目：${accentNames[accent]}。変更する`} onClick={() => set({ accents: s.accents.map((a, i) => i === index ? nextAccent[a] : a) })}><span>{index + 1}</span><small>{accentNames[accent]}</small></button>)}</div>
            <h3>分割音の強さ</h3><HelpCopy enabled={showHelp}>分母の音符1つを分割します。0%は発音しません。</HelpCopy>
            {Array.from({ length: s.division }, (_, i) => <label className="metro-field" key={i}><span>{i === 0 ? '拍の先頭' : `分割音 ${i + 1}`} <output>{Math.round(s.divisionLevels[i] * 100)}%</output></span><input type="range" aria-label={`分割音${i + 1}の強さ`} min="0" max="100" value={s.divisionLevels[i] * 100} onChange={(event) => set({ divisionLevels: s.divisionLevels.map((v, index) => index === i ? Number(event.target.value) / 100 : v) })} /></label>)}
          </section>
          <section className="metro-detail-section" aria-labelledby="swing-title">
            <h2 id="swing-title">スウィングとカウントイン</h2>
            <label className="metro-field"><span>スウィング（2分割） <output>{s.swing.toFixed(1)}%</output></span><input type="range" aria-label="スウィング" min="50" max="75" step="0.1" disabled={s.division !== 2} value={s.swing} onChange={(event) => set({ swing: Number(event.target.value) })} /></label>
            <HelpCopy enabled={showHelp}>2分割のみ有効。50%はストレート、66.7%は3連系、75%は強いスウィング。ほかの分割は等間隔です。</HelpCopy>
            <div className="metro-group-buttons">{[50, 66.7, 75].map((v) => <button key={v} type="button" disabled={s.division !== 2} aria-pressed={s.swing === v} onClick={() => set({ swing: v })}>{v}%</button>)}</div>
            <label className="metro-field"><span>プリカウント（停止中に設定）</span><select disabled={active} value={s.precount} onChange={(event) => set({ precount: Number(event.target.value) as 0 | 1 | 2 })}><option value="0">オフ</option><option value="1">1小節</option><option value="2">2小節</option></select></label>
            <HelpCopy enabled={showHelp}>カウントインは開始BPMと同じ拍子・アクセントで鳴ります。自動上昇と無音小節のカウントには含みません。</HelpCopy>
          </section>
          <section className="metro-detail-section" aria-labelledby="ramp-title">
            <h2 id="ramp-title">自動テンポ上昇{active && <small className="metro-section-note">停止中に設定</small>}</h2>
            <fieldset className="metro-subfieldset" disabled={active}>
              <legend className="sr-only">自動テンポ上昇の設定</legend>
              <label className="metro-check"><input type="checkbox" checked={s.ramp.enabled} onChange={(event) => set({ ramp: { ...s.ramp, enabled: event.target.checked } })} /><span>自動上昇を使う</span></label>
              <div className="metro-two-fields">
                <NumberField label="開始BPM" value={s.ramp.start} min={20} max={300} onCommit={(start) => set({ ramp: { ...s.ramp, start } })} />
                <NumberField label="目標BPM" value={s.ramp.target} min={20} max={300} onCommit={(target) => set({ ramp: { ...s.ramp, target } })} />
                <NumberField label="上昇量（BPM）" value={s.ramp.step} min={1} max={100} onCommit={(step) => set({ ramp: { ...s.ramp, step } })} />
                <NumberField label="何小節ごと" value={s.ramp.every} min={1} max={64} onCommit={(every) => set({ ramp: { ...s.ramp, every } })} />
              </div>
            </fieldset>
            {s.ramp.target < s.ramp.start && <p className="storage-error" role="alert">目標BPMを開始BPM以上にしてください。</p>}
            <HelpCopy enabled={showHelp}>停止中に設定できます。目標に到達後はそのBPMで継続。BPMを手動変更すると自動上昇は解除されます。</HelpCopy>
          </section>
          <section className="metro-detail-section" aria-labelledby="silence-title">
            <h2 id="silence-title">無音小節トレーニング</h2>
            <label className="metro-check"><input type="checkbox" checked={s.silence.enabled} onChange={(event) => set({ silence: { ...s.silence, enabled: event.target.checked } })} /><span>発音と無音を繰り返す</span></label>
            <div className="metro-two-fields">
              <NumberField label="発音する小節数" value={s.silence.audible} min={1} max={64} onCommit={(audible) => set({ silence: { ...s.silence, audible } })} />
              <NumberField label="無音の小節数" value={s.silence.silent} min={1} max={64} onCommit={(silent) => set({ silence: { ...s.silence, silent } })} />
            </div>
            <HelpCopy enabled={showHelp}>無音区間も拍は進みます。自動テンポ上昇の小節数にも含まれます。設定変更は次の小節から反映されます。</HelpCopy>
          </section>
        </div>
      </details>
    </fieldset>
    <div className="metro-footer">{(showHelp || status === 'loading' || status === 'read-error' || status === 'write-error' || status === 'invalid') && <p role="status" className={status.includes('error') || status === 'invalid' ? 'storage-error' : ''}>{saveMessages[status]}</p>}
      {(helpMode.status === 'write-error' || helpMode.status === 'read-error') && <p className="storage-error" role="alert">ヘルプ設定を保存・復元できませんでした。設定画面で確認してください。</p>}
      {status === 'read-error' && <button type="button" className="retry-button" onClick={restoreDefaults}>メトロノーム設定だけを初期値で保存し直す</button>}
      {status === 'write-error' && <button type="button" className="retry-button" onClick={() => change((previous) => ({ ...previous }))}>保存を再試行</button>}
    </div>
    {showHelp && <p className="metro-policy">テンポ・刻み・アクセントは次の未予約拍、拍子は次の未予約小節から反映します。画面を離れると停止します。音声中断後は「再生」で先頭から再開してください。</p>}
    {invalid && <p className="storage-error metro-policy" role="alert">{invalid}</p>}
  </div>
}
