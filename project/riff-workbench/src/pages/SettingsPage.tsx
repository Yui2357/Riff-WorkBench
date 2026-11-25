import type { ThemeSettings } from '../app/useThemeSettings'
import type { HelpModePreferences } from '../app/useHelpMode'
import { Icon } from '../components/Icon'
import type { IconName } from '../components/Icon'
import { Card, PageHeader } from '../components/Ui'
import { HelpModeToggle } from '../components/HelpModeToggle'
import type { Theme } from '../data/models'
import type { TunerPreferences } from '../tuner/useTunerSettings'
import { AnalysisSettings } from '../tuner/AnalysisSettings'
import '../styles/tuner.css'

const options = [
  { value: 'dark', label: 'ダーク', detail: '暗い背景で表示', icon: 'moon' },
  { value: 'light', label: 'ライト', detail: '明るい背景で表示', icon: 'sun' },
  { value: 'system', label: 'システム', detail: '端末の外観設定に合わせる', icon: 'monitor' },
] as const satisfies ReadonlyArray<{ value: Theme; label: string; detail: string; icon: IconName }>

const statusMessages = {
  loading: '設定を読み込んでいます…',
  ready: '変更はこのブラウザに自動保存されます。',
  saving: 'テーマ設定を保存しています…',
  saved: 'テーマ設定を保存しました。',
  'read-error': '保存済みの設定を読み込めませんでした。テーマの変更はこのタブにだけ反映されます。',
  'write-error': 'テーマ設定を保存できませんでした。このタブには反映されています。',
} satisfies Record<ThemeSettings['status'], string>

export function SettingsPage({ settings, helpMode, tuner }: { settings: ThemeSettings; helpMode: HelpModePreferences; tuner?: TunerPreferences }) {
  const { theme, status, selectTheme } = settings
  const storageError = status === 'read-error' || status === 'write-error'

  return (
    <>
      <PageHeader label="アプリ設定" title="設定" description={helpMode.enabled ? '表示テーマ・操作ガイドと、このブラウザへの保存を設定します。' : ''} />
      <div className="settings-grid">
        <div className="settings-primary">
        <Card id="appearance-title" title="外観" icon="sun">
          <fieldset className="theme-fieldset" disabled={status === 'loading'}>
            <legend>テーマ</legend>
            <div className="theme-options">
              {options.map(({ value, label, detail, icon }) => (
                <label key={value} className="theme-option">
                  <input type="radio" name="theme" value={value} checked={theme === value}
                    onChange={() => selectTheme(value)} />
                  <span className="theme-icon"><Icon name={icon} size={20} /></span>
                  <span className="theme-label"><strong>{label}</strong>{helpMode.enabled && <small data-context-help="true">{detail}</small>}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {(helpMode.enabled || status !== 'ready') && <div className={`settings-status${storageError ? ' storage-error' : ''}`}>
            <p role="status"><Icon name="info" size={17} /><span>{statusMessages[status]}</span></p>
            {status === 'write-error' && <button className="retry-button" type="button" onClick={() => selectTheme(theme)}>保存を再試行</button>}
          </div>}
        </Card>
        {tuner && <Card id="tuner-settings-title" title="チューナーの解析" icon="activity"><div className="settings-tuner"><AnalysisSettings preferences={tuner} help={helpMode.enabled} name="settings-tuner-analysis" />
          {tuner.status === 'loading' && <p className="tuner-save-status" role="status">設定を読み込んでいます…</p>}
          {tuner.status === 'saving' && <p className="tuner-save-status" role="status">保存中…</p>}
          {tuner.status === 'saved' && <p className="tuner-save-status" role="status">保存しました</p>}
          {tuner.status.endsWith('error') && <p className="tuner-error" role="alert">チューナー設定を保存・復元できませんでした。<button type="button" className="retry-button" onClick={tuner.recover}>現在のチューナー設定で保存し直す</button></p>}
        </div></Card>}
        </div>
        <div className="settings-secondary">
        <Card id="help-mode-title" title="操作ガイド" icon="info">
          <div className="help-settings-row">
            <span><strong>項目の説明</strong>{helpMode.enabled && <small data-context-help="true">必要なときだけ表示</small>}</span>
            <HelpModeToggle preferences={helpMode} />
          </div>
          {helpMode.status === 'read-error' && <p className="storage-error" role="alert">保存済みのヘルプ設定を読み込めませんでした。元のデータは保持しています。
            <button type="button" className="retry-button" onClick={helpMode.resetSavedHelpMode}>現在のヘルプ設定で保存し直す</button></p>}
          {helpMode.status === 'write-error' && <p className="storage-error" role="alert">ヘルプ設定を保存できませんでした。
            <button type="button" className="retry-button" onClick={() => helpMode.setHelpMode(helpMode.enabled)}>保存を再試行</button></p>}
        </Card>
        <Card id="storage-title" title="データの保存先" icon="database" tone="violet">
          <dl className="storage-details">
            <div><dt>保存対象</dt><dd>表示テーマ・メトロノーム設定・ヘルプ表示・チューナー設定</dd></div>
            <div><dt>保存先</dt><dd>このブラウザ</dd></div>
          </dl>
          {helpMode.enabled && <p className="muted" data-context-help="true">同じブラウザのプロファイルと同じURLの配信元で、保存した設定を使えます。</p>}
        </Card>
        </div>
      </div>
    </>
  )
}
