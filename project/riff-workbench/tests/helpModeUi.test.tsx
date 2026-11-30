import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { HelpModePreferences } from '../src/app/useHelpMode'
import { HelpModeToggle } from '../src/components/HelpModeToggle'
import type { MetronomePreferences } from '../src/metronome/useMetronomeSettings'
import { defaultSettings } from '../src/metronome/settings'
import { MetronomePage } from '../src/pages/MetronomePage'
import { SettingsPage } from '../src/pages/SettingsPage'

function help(enabled = false, status: HelpModePreferences['status'] = 'ready'): HelpModePreferences {
  return { enabled, status, setHelpMode: () => {}, resetSavedHelpMode: () => {} }
}
function metro(mode = help(), patch: Partial<MetronomePreferences> = {}) {
  const preferences: MetronomePreferences = {
    settings: defaultSettings(), status: 'ready', change: () => {}, restoreDefaults: () => {}, ...patch,
  }
  return renderToStaticMarkup(<MemoryRouter><MetronomePage preferences={preferences} helpMode={mode} /></MemoryRouter>)
}
function settings(mode = help()) {
  return renderToStaticMarkup(<SettingsPage helpMode={mode} settings={{ theme: 'dark', status: 'ready', selectTheme: () => {} }} />)
}

describe('help visibility and essential UI contract', () => {
  it('removes metronome explanations while keeping essential control labels', () => {
    const html = metro()
    expect(html).not.toContain('data-context-help')
    for (const label of ['設定BPM', 'TAP TEMPO', '拍子', '1拍の刻み方', '音量', 'スウィング（2分割）', 'プリカウント（停止中に設定）']) expect(html).toContain(label)
  })
  it('renders explanations when help is enabled', () => {
    const html = metro(help(true))
    expect(html).toContain('data-context-help="true"')
    expect(html).toContain('6/8の120 BPMは八分音符が毎分120回')
  })
  it.each(['read-error', 'write-error'] as const)('keeps help %s visible with explanations OFF', (status) => {
    expect(metro(help(false, status))).toContain('ヘルプ設定を保存・復元できませんでした。')
    expect(metro(help(false, status))).toContain('role="alert"')
  })
  it('keeps invalid training settings visible with explanations OFF', () => {
    const value = defaultSettings(); value.ramp.target = 100
    const html = metro(help(), { settings: value, status: 'invalid' })
    expect(html).toContain('目標BPMを開始BPM以上にしてください。')
    expect(html).toContain('設定に不正な組み合わせがあります。')
    expect(html).toContain('role="alert"')
  })
  it('announces loading even with explanations OFF', () => {
    const html = metro(help(), { status: 'loading' })
    expect(html).toContain('設定を読み込んでいます…')
    expect(html).toContain('LOADING')
  })
  it('removes optional settings explanations without removing theme choices or help control', () => {
    const html = settings()
    expect(html).not.toContain('data-context-help')
    expect(html).not.toContain('端末の外観設定に合わせる')
    for (const label of ['ダーク', 'ライト', 'システム', 'ヘルプモード', '保存対象', 'このブラウザ']) expect(html).toContain(label)
  })
  it.each(['read-error', 'write-error'] as const)('keeps settings %s and recovery visible with help OFF', (status) => {
    const html = settings(help(false, status))
    expect(html).toContain('role="alert"')
    expect(html).toContain(status === 'read-error' ? '現在のヘルプ設定で保存し直す' : '保存を再試行')
  })
  it.each([false, true])('has a stable accessible name for help %s and disables it while loading', (enabled) => {
    const html = renderToStaticMarkup(<HelpModeToggle preferences={help(enabled, 'loading')} />)
    expect(html).toContain('aria-label="ヘルプモード"')
    expect(html).toContain('disabled=""')
    expect(html).toContain('data-save-status="loading"')
    expect(html).toContain('読み込み中')
    expect(html).toContain(enabled ? '>ON<' : '>OFF<')
  })
})
