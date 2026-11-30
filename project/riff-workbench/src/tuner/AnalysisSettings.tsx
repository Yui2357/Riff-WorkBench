import type { TunerPreferences } from './useTunerSettings'
export function AnalysisSettings({
  preferences,
  help,
  disabled = false,
  name = 'tuner-analysis',
}: {
  preferences: TunerPreferences
  help: boolean
  disabled?: boolean
  name?: string
}) {
  return (
    <fieldset className="tuner-analysis" disabled={disabled || preferences.status === 'loading'}>
      <legend>解析モード</legend>
      <div className="tuner-mode-options">
        <label>
          <input
            type="radio"
            name={name}
            value="standard"
            checked={preferences.settings.analysisMode === 'standard'}
            onChange={() => preferences.change((s) => ({ ...s, analysisMode: 'standard' }))}
          />
          <span>標準</span>
        </label>
        <label>
          <input
            type="radio"
            name={name}
            value="precise"
            checked={preferences.settings.analysisMode === 'precise'}
            onChange={() => preferences.change((s) => ({ ...s, analysisMode: 'precise' }))}
          />
          <span>高精度</span>
        </label>
      </div>
      {help && (
        <p className="tuner-help" data-context-help="true">
          標準は反応速度を優先。高精度は長い解析窓・複数周期とフレームの統合で揺れを抑えます。音の変化への反応は遅くなります。内蔵マイクでも利用できます。
        </p>
      )}
    </fieldset>
  )
}
