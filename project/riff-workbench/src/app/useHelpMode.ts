import { useEffect, useRef, useState } from 'react'
import { loadHelpMode, saveHelpMode } from '../data/helpModeRepository'

type HelpStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'read-error' | 'write-error'

export function useHelpMode() {
  const [enabled, setEnabled] = useState(false)
  const [status, setStatus] = useState<HelpStatus>('loading')
  const canSave = useRef(false)
  const queued = useRef(Promise.resolve())
  const revision = useRef(0)

  useEffect(() => {
    let mounted = true
    loadHelpMode().then(value => {
      if (!mounted) return
      setEnabled(value)
      canSave.current = true
      setStatus('ready')
    }, () => {
      if (mounted) setStatus('read-error')
    })
    return () => { mounted = false }
  }, [])

  function setHelpMode(value: boolean) {
    if (status === 'loading') return
    setEnabled(value)
    const id = ++revision.current
    if (!canSave.current) return
    setStatus('saving')
    queued.current = queued.current.then(() => saveHelpMode(value)).then(
      () => { if (revision.current === id) setStatus('saved') },
      () => { if (revision.current === id) setStatus('write-error') },
    )
  }

  function resetSavedHelpMode() {
    if (status !== 'read-error') return
    canSave.current = true
    setHelpMode(enabled)
  }

  return { enabled, status, setHelpMode, resetSavedHelpMode }
}
export type HelpModePreferences = ReturnType<typeof useHelpMode>
