import type { HelpModePreferences } from '../app/useHelpMode'

export function HelpModeToggle({ preferences }: { preferences: HelpModePreferences }) {
  const messages = { loading: '読み込み中', ready: '', saving: '保存中', saved: '保存しました', 'read-error': 'このタブのみ', 'write-error': '未保存' }
  return <div className="help-control" data-save-status={preferences.status}>
    <label className="help-toggle">
    <input type="checkbox" aria-label="ヘルプモード" checked={preferences.enabled}
      disabled={preferences.status === 'loading'} aria-busy={preferences.status === 'saving'}
      onChange={(event) => preferences.setHelpMode(event.target.checked)} />
    <span aria-hidden="true">ヘルプ</span>
    <strong aria-hidden="true">{preferences.enabled ? 'ON' : 'OFF'}</strong>
    </label>
    <span className="help-save-status" role="status">{messages[preferences.status]}</span>
  </div>
}
