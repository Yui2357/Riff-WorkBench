import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { HelpModePreferences } from '../app/useHelpMode'
import { HelpModeToggle } from '../components/HelpModeToggle'
import { PageHeader } from '../components/Ui'
import { AnalysisSettings } from '../tuner/AnalysisSettings'
import { analysisConfig } from '../tuner/dsp'
import { TunerInputEngine, idleInput } from '../tuner/inputEngine'
import { centsBetween, ChromaticTarget, midiFrequency, presetNoteLabel, presetNoteName } from '../tuner/music'
import { PresetEditor } from '../tuner/PresetEditor'
import { FACTORY_PRESETS, targetForSettings } from '../tuner/settings'
import { TunerDisplay } from '../tuner/TunerDisplay'
import type { DisplayReading } from '../tuner/TunerDisplay'
import type { TunerPreferences } from '../tuner/useTunerSettings'
import '../styles/tuner.css'

export function TunerPage({
  preferences,
  helpMode,
}: {
  preferences: TunerPreferences
  helpMode: HelpModePreferences
}) {
  const { settings, status, change } = preferences
  const engine = useRef<TunerInputEngine | null>(null)
  const [input, setInput] = useState(idleInput)
  const changeRef = useRef(change)
  changeRef.current = change
  const target = useRef(new ChromaticTarget())
  useEffect(() => {
    const instance = new TunerInputEngine(setInput, () => changeRef.current((s) => ({ ...s, deviceId: '' })))
    engine.current = instance
    void instance.refreshDevices()
    const hide = () => {
      if (document.hidden && ['running', 'requesting'].includes(instance.snapshot.status))
        instance.stop('画面が非表示になったため入力を停止しました。入力を開始し直してください。')
    }
    const leave = () => instance.stop()
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', leave)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', leave)
      instance.dispose()
      engine.current = null
    }
  }, [])
  useEffect(() => {
    engine.current?.setMode(settings.analysisMode)
    target.current.reset()
  }, [settings.analysisMode])
  useEffect(() => {
    target.current.reset()
  }, [settings.targetMode, settings.presetId, settings.stringIndex])
  const presets = [...FACTORY_PRESETS, ...settings.customPresets]
  const preset = presets.find((p) => p.id === settings.presetId) ?? FACTORY_PRESETS[0]
  const selectedTarget = targetForSettings(settings)
  useEffect(() => { engine.current?.setTarget(selectedTarget) }, [selectedTarget.key, selectedTarget.midi])
  const measurement = input.measurement
  let reading: DisplayReading | null = null
  if (measurement?.frequency && measurement.confidence >= 0.8 && (!measurement.targetKey || measurement.targetKey === selectedTarget.key)) {
    const midi =
      settings.targetMode === 'chromatic'
        ? measurement.targetMidi ?? target.current.get(measurement.frequency)
        : preset.notes[settings.stringIndex]
    const targetFrequency = midiFrequency(midi)
    reading = {
      frequency: measurement.frequency,
      targetFrequency,
      midi,
      cents: centsBetween(measurement.frequency, targetFrequency),
      confidence: measurement.confidence,
      acquiredAt: measurement.acquiredAt,
      noteName: settings.targetMode === 'preset' ? presetNoteName(preset.id, midi) : undefined,
      phase: measurement.phase, receivedAtMs: measurement.receivedAtMs, ageAtReceipt: measurement.ageAtReceipt,
    }
  }
  const running = input.status === 'running',
    requesting = input.status === 'requesting'
  const waiting = !running
    ? '入力を開始してください'
    : measurement?.reason === 'low-level'
      ? '入力レベルが不足しています'
      : measurement?.reason === 'uncertain'
        ? '音程を確定できません'
        : measurement?.reason === 'unstable'
          ? '音の安定を待っています'
          : '単音を鳴らしてください'
  const config = input.sampleRate ? analysisConfig(input.sampleRate, settings.analysisMode) : null
  const saveMessage = {
    loading: '設定を読み込んでいます…',
    ready: '',
    saving: '保存中…',
    saved: '保存しました',
    'read-error':
      '保存したチューナー設定を読み込めませんでした。元のデータを保持し、このタブの設定を使用します。',
    'write-error': 'チューナー設定を保存できません。このタブには反映されています。',
  }[status]
  return (
    <div className="tuner-page">
      <Link className="tuner-back" to="/tools">
        ← ツール
      </Link>
      <div className="tuner-page-heading">
        <PageHeader
          title="チューナー"
          description={helpMode.enabled ? '単音を鳴らして調律。音声はこの端末内で解析します。' : ''}
        />
        <HelpModeToggle preferences={helpMode} />
      </div>
      <fieldset className="tuner-controls" disabled={status === 'loading'}>
        <legend className="tuner-sr-only">チューナー操作</legend>
        <div className="tuner-kind-switch tuner-segmented" role="group" aria-label="チューナーの種類">
          <button type="button" aria-pressed={settings.tunerType === 'needle'} onClick={() => change(s => ({ ...s, tunerType: 'needle' }))}>ニードル</button>
          <button type="button" aria-pressed={settings.tunerType === 'strobe'} onClick={() => change(s => ({ ...s, tunerType: 'strobe' }))}>ストロボ</button>
        </div>
        <section className="tuner-console" aria-label={settings.tunerType === 'strobe' ? 'ストロボチューナー' : 'ニードルチューナー'}>
          <div className="tuner-console-top">
            <span className={`tuner-input-state${running ? ' active' : ''}`}>
              <i />
              {requesting ? '入力を準備中' : running ? '入力中' : '入力停止中'}
              <span className="tuner-analysis-label">
                {settings.analysisMode === 'precise' ? '高精度' : '標準'}
              </span>
            </span>
            <div className="tuner-segmented" role="group" aria-label="表示">
              <button
                type="button"
                aria-pressed={settings.detail === 'normal'}
                onClick={() => change((s) => ({ ...s, detail: 'normal' }))}
              >
                通常
              </button>
              <button
                type="button"
                aria-pressed={settings.detail === 'fine'}
                onClick={() => change((s) => ({ ...s, detail: 'fine' }))}
              >
                ファイン
              </button>
            </div>
          </div>
          <TunerDisplay
            reading={reading}
            fine={settings.detail === 'fine'}
            tunerType={settings.tunerType}
            waiting={requesting ? 'マイクの許可を確認してください' : waiting}
          />
          {helpMode.enabled && settings.tunerType === 'strobe' && <p className="tuner-help strobe-help" data-context-help="true">低い音は左、高い音は右へ流れます。入力の位相変化を追跡し、基準音付近ではゆっくり動きます。基準音はクロマチックの判定音、または選択した弦です。ファインではHz・centと緑の四角を共通表示します。</p>}
          <div className="tuner-transport">
            <button
              type="button"
              className={`tuner-start${running || requesting ? ' is-stop' : ''}`}
              onClick={() => {
                target.current.reset()
                if (running || requesting) engine.current?.stop()
                else void engine.current?.start(settings.deviceId, settings.analysisMode)
              }}
            >
              {requesting ? '開始をキャンセル' : running ? '入力を停止' : '入力を開始'}
            </button>
            <span>A4 = 440 Hz</span>
          </div>
          {input.message && (
            <p className="tuner-warning" role="alert">
              {input.message}
            </p>
          )}
          {measurement?.clipped && (
            <p className="tuner-warning" role="alert">
              入力がクリッピングしています。機器側の入力ゲインを下げてください。
            </p>
          )}
          {running &&
            (input.actualSettings?.echoCancellation ||
              input.actualSettings?.noiseSuppression ||
              input.actualSettings?.autoGainControl) && (
              <p className="tuner-warning" role="alert">
                ブラウザの音声処理が有効です。音程測定へ影響する可能性があります。入力・解析設定で報告値を確認できます。
              </p>
            )}
          {input.overloaded && (
            <p className="tuner-warning" role="alert">
              解析負荷が高く、フレームを間引いています。古い測定値は表示しません。標準モードへの切り替えを検討してください。
            </p>
          )}
        </section>
        <section className="tuner-target-controls" aria-label="目標音の設定">
          <div className="tuner-segmented tuner-target-mode" role="group" aria-label="調律モード">
            <button
              type="button"
              aria-pressed={settings.targetMode === 'chromatic'}
              onClick={() => change((s) => ({ ...s, targetMode: 'chromatic' }))}
            >
              クロマチック
            </button>
            <button
              type="button"
              aria-pressed={settings.targetMode === 'preset'}
              onClick={() => change((s) => ({ ...s, targetMode: 'preset' }))}
            >
              プリセット
            </button>
          </div>
          {settings.targetMode === 'preset' && (
            <div className="tuner-preset-controls">
              <label className="tuner-field">
                <span>チューニング</span>
                <select
                  value={settings.presetId}
                  onChange={(e) => change((s) => ({ ...s, presetId: e.target.value }))}
                >
                  <optgroup label="初期プリセット">
                    {FACTORY_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                  {settings.customPresets.length > 0 && (
                    <optgroup label="オリジナル">
                      {settings.customPresets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
              <div className="tuner-string-buttons" role="group" aria-label="対象弦">
                {preset.notes.map((n, i) => (
                  <button
                    type="button"
                    key={i}
                    aria-label={`${6 - i}弦 ${presetNoteLabel(preset.id, n)}`}
                    aria-pressed={settings.stringIndex === i}
                    onClick={() => change((s) => ({ ...s, stringIndex: i }))}
                  >
                    <small>{6 - i}弦</small>
                    <strong>{presetNoteLabel(preset.id, n)}</strong>
                  </button>
                ))}
              </div>
            </div>
          )}
          {helpMode.enabled && (
            <p className="tuner-help" data-context-help="true">
              クロマチックは最も近い音を自動判定。プリセットは選択した弦の音が目標です。入力が途切れると表示を消します。ニードルの中央判定は±2 cent、ストロボは基準音付近でも位相の変化を表示します。
            </p>
          )}
        </section>
        <details className="tuner-details">
          <summary>
            入力・解析設定<span aria-hidden="true">＋</span>
          </summary>
          <div className="tuner-detail-grid">
            <section aria-labelledby="tuner-device-title">
              <h2 id="tuner-device-title">音声入力</h2>
              <label className="tuner-field">
                <span>入力デバイス</span>
                <select
                  disabled={requesting}
                  value={settings.deviceId}
                  onChange={(e) => {
                    const id = e.target.value
                    change((s) => ({ ...s, deviceId: id }))
                    if (running) void engine.current?.start(id, settings.analysisMode)
                  }}
                >
                  <option value="">既定の入力</option>
                  {settings.deviceId && !input.devices.some((d) => d.id === settings.deviceId) && (
                    <option value={settings.deviceId}>前回の入力（未確認）</option>
                  )}
                  {input.devices
                    .filter((d) => d.id)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                </select>
              </label>
              <button
                type="button"
                className="tuner-refresh"
                onClick={() => void engine.current?.refreshDevices(true)}
              >
                入力一覧を更新
              </button>
              {helpMode.enabled && (
                <p className="tuner-help" data-context-help="true">
                  入力開始時だけマイクを要求します。許可前は名称が分からない場合があります。入力の切り替え時は測定を初期化します。機器が見つからない場合は既定の入力で再開してください。
                </p>
              )}
              <p className="tuner-privacy">音声の録音・外部送信・スピーカーへの返しは行いません。</p>
            </section>
            <section aria-labelledby="tuner-analysis-title">
              <h2 id="tuner-analysis-title">音程解析</h2>
              <AnalysisSettings preferences={preferences} help={helpMode.enabled} disabled={requesting} />
              {input.sampleRate && (
                <dl className="tuner-diagnostics">
                  <div>
                    <dt>解析サンプルレート</dt>
                    <dd>{input.sampleRate.toLocaleString()} Hz</dd>
                  </div>
                  <div>
                    <dt>解析窓 / 更新要求</dt>
                    <dd>
                      {config
                        ? `${((config.windowSize / input.sampleRate) * 1000).toFixed(1)} / ${((config.hopSize / input.sampleRate) * 1000).toFixed(1)}`
                        : '—'}{' '}
                      ms
                    </dd>
                  </div>
                  <div>
                    <dt>処理時間 / 間引き</dt>
                    <dd>
                      {input.processingMs.toFixed(1)} ms / {input.dropped}
                    </dd>
                  </div>
                  <div>
                    <dt>信頼度</dt>
                    <dd>{measurement ? `${Math.round(measurement.confidence * 100)}%` : '—'}</dd>
                  </div>
                </dl>
              )}
              <p className="tuner-accuracy-note">表示桁数は実機での絶対精度を保証しません。</p>
            </section>
            {input.actualSettings && (
              <section className="tuner-actual" aria-labelledby="actual-input-title">
                <h2 id="actual-input-title">
                  {running ? 'ブラウザが報告した入力設定' : '前回の入力設定（入力停止中）'}
                </h2>
                <dl className="tuner-diagnostics">
                  {(
                    [
                      'sampleRate',
                      'channelCount',
                      'echoCancellation',
                      'noiseSuppression',
                      'autoGainControl',
                    ] as const
                  ).map((key) => (
                    <div key={key}>
                      <dt>
                        {
                          {
                            sampleRate: '入力サンプルレート',
                            channelCount: 'チャンネル数',
                            echoCancellation: 'エコー除去',
                            noiseSuppression: 'ノイズ抑制',
                            autoGainControl: '自動ゲイン',
                          }[key]
                        }
                      </dt>
                      <dd>
                        {input.actualSettings?.[key] === undefined
                          ? '未報告'
                          : typeof input.actualSettings[key] === 'boolean'
                            ? input.actualSettings[key]
                              ? 'ON'
                              : 'OFF'
                            : String(input.actualSettings[key])}
                      </dd>
                    </div>
                  ))}
                </dl>
                {helpMode.enabled && (
                  <p className="tuner-help" data-context-help="true">
                    音声処理は無効化を要求しますが、適用は端末とブラウザに依存します。ここにはgetSettings()で取得した値だけを表示します。
                  </p>
                )}
              </section>
            )}
          </div>
        </details>
        <details className="tuner-details">
          <summary>
            プリセットを管理<span aria-hidden="true">＋</span>
          </summary>
          <PresetEditor preferences={preferences} selected={preset} help={helpMode.enabled} />
        </details>
      </fieldset>
      <div className="tuner-save-status" data-save-status={status}>
        <p role={status.endsWith('error') ? 'alert' : 'status'}>{saveMessage}</p>
        {status.endsWith('error') && (
          <button type="button" className="retry-button" onClick={preferences.recover}>
            {status === 'read-error' ? '現在のチューナー設定で保存し直す' : '保存を再試行'}
          </button>
        )}
      </div>
      {helpMode.status.endsWith('error') && (
        <p className="tuner-error" role="alert">
          ヘルプ設定を保存・復元できませんでした。設定画面で再試行できます。
        </p>
      )}
    </div>
  )
}
