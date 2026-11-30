import { useEffect, useRef, useState } from 'react'
import type { Theme } from '../data/models'
import { loadSettings, saveSettings } from '../data/settingsRepository'

type SettingsStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'read-error' | 'write-error'

export function useThemeSettings() {
  const [theme, setTheme] = useState<Theme>('dark')
  const [status, setStatus] = useState<SettingsStatus>('loading')
  const writes = useRef(Promise.resolve())
  const latestWrite = useRef(0)

  useEffect(() => {
    let active = true

    loadSettings().then(
      (settings) => {
        if (!active) return
        setTheme(settings.theme)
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

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  function selectTheme(nextTheme: Theme) {
    setTheme(nextTheme)
    if (status === 'read-error') return

    setStatus('saving')
    const writeId = ++latestWrite.current
    // 前の保存が失敗しても、後から選んだテーマの保存を続ける。
    writes.current = writes.current
      .then(() => saveSettings({ theme: nextTheme }))
      .then(
        () => { if (writeId === latestWrite.current) setStatus('saved') },
        () => { if (writeId === latestWrite.current) setStatus('write-error') },
      )
  }

  return { theme, status, selectTheme }
}

export type ThemeSettings = ReturnType<typeof useThemeSettings>
