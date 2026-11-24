import { useEffect, useRef, useState } from 'react'
import { loadMetronome, saveMetronome } from '../data/metronomeRepository'
import { defaultSettings, validateSettings } from './settings'
import type { MetronomeSettings } from './settings'

type SaveStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'read-error' | 'write-error' | 'invalid'
export function useMetronomeSettings() {
  const [settings, setSettings] = useState(defaultSettings)
  const [status, setStatus] = useState<SaveStatus>('loading')
  const writable = useRef(false)
  const writes = useRef(Promise.resolve())
  const latest = useRef(0)
  const current = useRef(settings)

  useEffect(() => {
    let active = true
    loadMetronome().then((value) => {
      if (!active) return
      current.current = value
      setSettings(value)
      writable.current = true
      setStatus('ready')
    }, () => { if (active) setStatus('read-error') })
    return () => { active = false }
  }, [])

  function change(update: (previous: MetronomeSettings) => MetronomeSettings) {
    if (status === 'loading') return
    const next = update(current.current)
    current.current = next
    setSettings(next)
    const id = ++latest.current
    if (!writable.current) return
    if (validateSettings(next)) { setStatus('invalid'); return }
    setStatus('saving')
    const snapshot = structuredClone(next)
    writes.current = writes.current.then(() => saveMetronome(snapshot)).then(
      () => { if (id === latest.current) setStatus('saved') },
      () => { if (id === latest.current) setStatus('write-error') },
    )
  }

  function restoreDefaults() {
    writable.current = true
    change(() => defaultSettings())
  }

  return { settings, status, change, restoreDefaults }
}
export type MetronomePreferences = ReturnType<typeof useMetronomeSettings>
