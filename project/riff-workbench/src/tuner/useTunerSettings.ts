import { useEffect, useRef, useState } from 'react'
import { loadTuner, saveTuner } from '../data/tunerRepository'
import { defaultTunerSettings, validateTunerSettings } from './settings'
import type { TunerSettings } from './settings'
export function useTunerSettings() {
  const [settings, setSettings] = useState(defaultTunerSettings)
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'saving' | 'saved' | 'read-error' | 'write-error'
  >('loading')
  const current = useRef(settings),
    writable = useRef(false),
    writes = useRef(Promise.resolve()),
    revision = useRef(0)
  useEffect(() => {
    let active = true
    loadTuner().then(
      (value) => {
        if (!active) return
        current.current = value
        setSettings(value)
        writable.current = true
        setStatus('ready')
      },
      () => {
        if (active) setStatus('read-error')
      },
    )
    return () => {
      active = false
    }
  }, [])
  function change(update: (previous: TunerSettings) => TunerSettings, replaceUnsupported = false) {
    if (status === 'loading') return
    const next = update(current.current)
    if (!validateTunerSettings(next)) return
    current.current = next
    setSettings(next)
    if (!writable.current) return
    const id = ++revision.current,
      snapshot = structuredClone(next)
    setStatus('saving')
    writes.current = writes.current
      .then(() => saveTuner(snapshot, replaceUnsupported))
      .then(
        () => {
          if (id === revision.current) setStatus('saved')
        },
        () => {
          if (id === revision.current) setStatus('write-error')
        },
      )
  }
  function recover() {
    writable.current = true
    change(() => current.current, true)
  }
  return { settings, status, change, recover }
}
export type TunerPreferences = ReturnType<typeof useTunerSettings>
