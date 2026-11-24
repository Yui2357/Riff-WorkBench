import { defaultTunerSettings, validateTunerSettings, migrateLegacyTuner } from '../tuner/settings'
import type { TunerSettings } from '../tuner/settings'
import { openDatabase } from './settingsRepository'
const KEY = 'tuner'
export async function loadTuner(): Promise<TunerSettings> {
  const db = await openDatabase()
  const tx = db.transaction('settings', 'readonly')
  const request = tx.objectStore('settings').get(KEY)
  const record = await new Promise<unknown>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    tx.onabort = () => reject(tx.error ?? Error('Tuner read aborted'))
  })
  if (record === undefined) return defaultTunerSettings()
  if (!record || typeof record !== 'object' || !('version' in record) || !('settings' in record)) throw Error('Unsupported tuner settings record')
  if (record.version === 1) {
    const migrated = migrateLegacyTuner(record.settings)
    if (migrated) return structuredClone(migrated)
  }
  if (record.version === 2 && validateTunerSettings(record.settings)) return structuredClone(record.settings)
  throw Error('Unsupported tuner settings record')
}
export async function saveTuner(settings: TunerSettings, replaceUnsupported = false): Promise<void> {
  if (!validateTunerSettings(settings)) throw Error('Invalid tuner settings')
  const db = await openDatabase()
  const tx = db.transaction('settings', 'readwrite')
  const store = tx.objectStore('settings')
  const read = store.get(KEY)
  // Check inside the write transaction too: another tab may have stored a newer schema.
  read.onsuccess = () => {
    const record = read.result
    const supported = record === undefined || (record && typeof record === 'object' &&
      ((record.version === 1 && migrateLegacyTuner(record.settings)) ||
       (record.version === 2 && validateTunerSettings(record.settings))))
    if (!supported && !replaceUnsupported) { tx.abort(); return }
    store.put({ version: 2, settings: structuredClone(settings) }, KEY)
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? Error('Tuner write aborted'))
    tx.onerror = () => reject(tx.error ?? Error('Tuner write failed'))
  })
}
