import { useState } from 'react'
import { MAX_MIDI, MIN_MIDI, NOTE_NAMES, noteLabel } from './music'
import { deletePreset, upsertPreset, validatePreset } from './settings'
import type { TuningPreset } from './settings'
import type { TunerPreferences } from './useTunerSettings'
export function PresetEditor({
  preferences,
  selected,
  help,
}: {
  preferences: TunerPreferences
  selected: TuningPreset
  help: boolean
}) {
  const [draft, setDraft] = useState<TuningPreset | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<TuningPreset | null>(null)
  const custom = preferences.settings.customPresets.some((p) => p.id === selected.id)
  function save() {
    if (!draft || !validatePreset(draft)) {
      setError('名前は1〜40文字、各弦の音程はC2〜E6で指定してください。')
      return
    }
    try {
      preferences.change((s) => upsertPreset(s, { ...draft, name: draft.name.trim() }))
      setDraft(null)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存できませんでした。')
    }
  }
  return (
    <section className="tuner-preset-editor" aria-labelledby="custom-preset-title">
      <div className="tuner-section-title">
        <h2 id="custom-preset-title">オリジナルプリセット</h2>
        <span>{preferences.settings.customPresets.length} / 32</span>
      </div>
      <div className="tuner-inline-actions">
        <button
          type="button"
          disabled={!!draft || preferences.settings.customPresets.length >= 32}
          onClick={() => {
            setDraft({ id: `custom-${crypto.randomUUID()}`, name: '', notes: [...selected.notes] })
            setError('')
            setConfirm(null)
          }}
        >
          新規作成
        </button>
        {custom && (
          <>
            <button
              type="button"
              disabled={!!draft}
              onClick={() => {
                setDraft(structuredClone(selected))
                setError('')
                setConfirm(null)
              }}
            >
              選択中を編集
            </button>
            <button type="button" disabled={!!draft} onClick={() => setConfirm(structuredClone(selected))}>
              選択中を削除
            </button>
          </>
        )}
      </div>
      {help && (
        <p className="tuner-help" data-context-help="true">
          6弦から1弦の順です。初期プリセットは編集・削除できません。新規作成では、選択中の音程を引き継ぎます。
        </p>
      )}
      {confirm && (
        <div className="tuner-confirm" role="alert">
          <p>「{confirm.name}」を削除しますか？</p>
          <button
            type="button"
            onClick={() => {
              preferences.change((s) => deletePreset(s, confirm.id))
              setConfirm(null)
            }}
          >
            削除する
          </button>
          <button type="button" onClick={() => setConfirm(null)}>
            キャンセル
          </button>
        </div>
      )}
      {draft && (
        <form
          className="preset-form"
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
        >
          <label className="tuner-field">
            <span>プリセット名</span>
            <input
              autoFocus
              name="presetName"
              value={draft.name}
              maxLength={40}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <p className="tuner-help">各弦の音名 / オクターブ</p>
          <div className="preset-strings">
            {draft.notes.map((midi, i) => (
              <div className="preset-string-row" key={i}>
                <strong>{6 - i}弦</strong>
                <label>
                  <span className="tuner-sr-only">{6 - i}弦の音名</span>
                  <select
                    value={midi % 12}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        notes: draft.notes.map((n, j) =>
                          i === j ? Math.floor(n / 12) * 12 + Number(e.target.value) : n,
                        ),
                      })
                    }
                  >
                    {NOTE_NAMES.map((n, k) => (
                      <option value={k} key={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="tuner-sr-only">{6 - i}弦のオクターブ</span>
                  <select
                    value={Math.floor(midi / 12) - 1}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        notes: draft.notes.map((n, j) =>
                          i === j ? (Number(e.target.value) + 1) * 12 + (n % 12) : n,
                        ),
                      })
                    }
                  >
                    {[2, 3, 4, 5, 6].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <output className={midi < MIN_MIDI || midi > MAX_MIDI ? 'tuner-error' : ''}>
                  {noteLabel(midi)}
                </output>
              </div>
            ))}
          </div>
          {error && (
            <p className="tuner-error" role="alert">
              {error}
            </p>
          )}
          <div className="tuner-inline-actions">
            <button className="tuner-primary" type="submit">
              プリセットを保存
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(null)
                setError('')
              }}
            >
              編集をキャンセル
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
