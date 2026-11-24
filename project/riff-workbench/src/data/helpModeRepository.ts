import { openDatabase } from './settingsRepository'

const STORE = 'settings'
const KEY = 'help-mode'
const VERSION = 1

export async function loadHelpMode(): Promise<boolean> {
  const db = await openDatabase()
  const transaction = db.transaction(STORE, 'readonly')
  const request = transaction.objectStore(STORE).get(KEY)
  const value = await new Promise<unknown>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    transaction.onabort = () => reject(transaction.error ?? new Error('Help mode read aborted'))
  })
  if (value === undefined) return false
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== VERSION || !('enabled' in value) || typeof value.enabled !== 'boolean') {
    throw new Error('Unsupported help mode record')
  }
  return value.enabled
}

export async function saveHelpMode(enabled: boolean): Promise<void> {
  const db = await openDatabase()
  const transaction = db.transaction(STORE, 'readwrite')
  transaction.objectStore(STORE).put({ version: VERSION, enabled }, KEY)
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('Help mode write aborted'))
    transaction.onerror = () => reject(transaction.error ?? new Error('Help mode write failed'))
  })
}
