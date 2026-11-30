import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { TunerDisplay } from '../src/tuner/TunerDisplay'
import type { DisplayReading } from '../src/tuner/TunerDisplay'
import { centsPosition, midiFrequency } from '../src/tuner/music'
import { defaultTunerSettings, FACTORY_PRESETS } from '../src/tuner/settings'
import { TunerPage } from '../src/pages/TunerPage'
import { SettingsPage } from '../src/pages/SettingsPage'
import type { TunerPreferences } from '../src/tuner/useTunerSettings'
import type { HelpModePreferences } from '../src/app/useHelpMode'

const help = (enabled = false): HelpModePreferences => ({
  enabled,
  status: 'ready',
  setHelpMode: () => {},
  resetSavedHelpMode: () => {},
})
const preferences = (): TunerPreferences => ({
  settings: defaultTunerSettings(),
  status: 'ready',
  change: () => {},
  recover: () => {},
})
function reading(cents: number): DisplayReading {
  return {
    frequency: 110 * 2 ** (cents / 1200),
    targetFrequency: 110,
    midi: 45,
    cents,
    confidence: 0.99,
    acquiredAt: 1,
  }
}
describe('tuner display contract', () => {
  it.each([
    [-50, 0],
    [-20, 30],
    [0, 50],
    [20, 70],
    [50, 100],
    [-80, 0],
    [80, 100],
  ])('fine square at %s cents maps to %s percent', (cents, position) => {
    const html = renderToStaticMarkup(
      <TunerDisplay reading={reading(cents)} fine waiting="単音を鳴らしてください" />,
    )
    expect(centsPosition(cents)).toBe(position)
    expect(html).toContain(`data-testid="fine-indicator" style="left:${position}%"`)
    expect(html).toContain(`data-cents="${cents}"`)
    const formatted = `${cents > 0 ? '+' : ''}${cents.toFixed(1)}`
    expect(html).toContain(`${formatted}</div>`)
    expect(html).toContain(`${formatted} <small>cent</small>`)
    expect(html.includes('範囲外')).toBe(Math.abs(cents) > 50)
  })
  it.each([-50, -20, 0, 20, 50])('needle uses signed %s cents and text, not only colour', (cents) => {
    const html = renderToStaticMarkup(<TunerDisplay reading={reading(cents)} fine={false} waiting="待機" />)
    expect(html).toContain(`rotate(${cents * 1.1}deg)`)
    expect(html).toContain(cents < -2 ? '低い' : cents > 2 ? '高い' : '合っています')
  })
  it.each([false, true])('never displays zero or tuned state on no input, fine=%s', (fine) => {
    const html = renderToStaticMarkup(
      <TunerDisplay reading={null} fine={fine} waiting="単音を鳴らしてください" />,
    )
    expect(html).toContain('音程未検出')
    expect(html).not.toContain('data-testid="needle"')
    expect(html).not.toContain('data-testid="fine-indicator"')
    expect(html).not.toContain('合っています')
    expect(html).not.toContain('0.0')
  })
  it('does not confirm a low-confidence measurement', () => {
    const html = renderToStaticMarkup(
      <TunerDisplay reading={{ ...reading(0), confidence: 0.3 }} fine waiting="音程を確定できません" />,
    )
    expect(html).not.toContain('fine-indicator')
    expect(html).toContain('音程を確定できません')
  })
  it('keeps target and detected frequency separate', () => {
    const html = renderToStaticMarkup(<TunerDisplay reading={reading(20)} fine waiting="待機" />)
    expect(html).toContain(reading(20).frequency.toFixed(2))
    expect(html).toContain('目標 110.00 Hz')
  })
  it('normalizes a rounded negative zero without inventing a silent reading', () => {
    const html = renderToStaticMarkup(<TunerDisplay reading={reading(-0.001)} fine waiting="待機" />)
    expect(html).toContain('>0.0</div>')
    expect(html).not.toContain('>-0.0<')
  })
})
describe('tuner integration and factory pitches', () => {
  it.each([
    ['standard-e', [40, 45, 50, 55, 59, 64]],
    ['half-step-down', [39, 44, 49, 54, 58, 63]],
    ['d-standard', [38, 43, 48, 53, 57, 62]],
    ['drop-d', [38, 45, 50, 55, 59, 64]],
    ['drop-c-sharp', [37, 44, 49, 54, 58, 63]],
    ['drop-c', [36, 43, 48, 53, 57, 62]],
    ['dadgad', [38, 45, 50, 55, 57, 62]],
    ['open-d', [38, 45, 50, 54, 57, 62]],
    ['open-g', [38, 43, 50, 55, 59, 62]],
  ] as const)('preserves all six pitches in %s', (id, notes) => {
    const preset = FACTORY_PRESETS.find((p) => p.id === id)!
    expect(preset.notes).toEqual(notes)
    expect(preset.notes.map(midiFrequency)).toHaveLength(6)
  })
  it.each([false, true])('uses shared help=%s without removing necessary labels', (enabled) => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TunerPage preferences={preferences()} helpMode={help(enabled)} />
      </MemoryRouter>,
    )
    expect(html.includes('data-context-help')).toBe(enabled)
    for (const label of [
      '入力を開始',
      'クロマチック',
      'プリセット',
      'ファイン',
      '入力デバイス',
      '解析モード',
      '高精度',
      'ヘルプモード',
    ])
      expect(html).toContain(label)
    expect(html).not.toContain('data-testid="strobe-pattern"')
    expect(html).not.toContain('対象弦') // Chromatic mode needs no string selection.
  })
  it('shows manual strings in preset mode and keeps default presets immutable', () => {
    const p = preferences()
    p.settings.targetMode = 'preset'
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TunerPage preferences={p} helpMode={help()} />
      </MemoryRouter>,
    )
    expect(html).toContain('対象弦')
    expect(html).toContain('6弦 E2')
    expect(html).toContain('1弦 E4')
    expect(html).not.toContain('選択中を編集')
    expect(html).not.toContain('選択中を削除')
  })
  it('exposes analysis mode in application settings', () => {
    const html = renderToStaticMarkup(
      <SettingsPage
        settings={{ theme: 'dark', status: 'ready', selectTheme: () => {} }}
        helpMode={help()}
        tuner={preferences()}
      />,
    )
    expect(html).toContain('チューナーの解析')
    expect(html).toContain('settings-tuner-analysis')
    expect(html).toContain('高精度')
  })
  it.each(['read-error', 'write-error'] as const)(
    'does not hide important storage %s with help off',
    (status) => {
      const p = preferences()
      p.status = status
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <TunerPage preferences={p} helpMode={help()} />
        </MemoryRouter>,
      )
      expect(html).toContain('role="alert"')
      expect(html).toContain(status === 'read-error' ? '現在のチューナー設定で保存し直す' : '保存を再試行')
    },
  )
})
