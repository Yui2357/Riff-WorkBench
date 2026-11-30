import { decodeMetronome } from '../metronome/settings'
import type { MetronomeSettings } from '../metronome/settings'
import { openDatabase } from './settingsRepository'

const KEY = 'metronome'

export async function loadMetronome(): Promise<MetronomeSettings> {
  const db = await openDatabase()
  const tx = db.transaction('settings', 'readonly')
  const request = tx.objectStore('settings').get(KEY)
  const value = await new Promise<unknown>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    tx.onabort = () => reject(tx.error ?? new Error('設定の読み込みが中断しました。'))
  })
  return decodeMetronome(value)
}

export async function saveMetronome(settings: MetronomeSettings): Promise<void> {
  const validated = decodeMetronome({ version: 1, settings })
  const db = await openDatabase()
  const tx = db.transaction('settings', 'readwrite')
  tx.objectStore('settings').put({ version: 1, settings: validated }, KEY)
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('設定の保存が中断しました。'))
  })
}
