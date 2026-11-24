import { useEffect, useState } from 'react'

export function NumberField({ label, value, min, max, onCommit }: {
  label: string; value: number; min: number; max: number; onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  function commit() {
    const numeric = Number(draft)
    const next = draft.trim() && Number.isFinite(numeric) ? Math.min(max, Math.max(min, Math.round(numeric))) : value
    setDraft(String(next))
    if (next !== value) onCommit(next)
  }
  return <label className="metro-field">
    <span>{label}</span>
    <input type="number" inputMode="numeric" min={min} max={max} step="1" value={draft}
      onChange={(event) => setDraft(event.target.value)} onBlur={commit}
      onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }} />
  </label>
}
