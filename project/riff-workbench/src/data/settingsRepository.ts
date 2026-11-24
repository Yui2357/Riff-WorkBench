import type { AppSettings, Theme } from './models'

const DB_NAME = 'riff-workbench'
const DB_VERSION = 1
const STORE = 'settings'
const KEY = 'app'
const RECORD_VERSION = 1
const defaults: AppSettings = { theme: 'dark' }

let databasePromise: Promise<IDBDatabase> | undefined

export function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise

  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    let blocked = false

    request.onupgradeneeded = (event) => {
      if (event.oldVersion < 1) request.result.createObjectStore(STORE)
    }
    request.onblocked = () => {
      blocked = true
      reject(new Error('IndexedDB upgrade is blocked by another tab'))
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      if (blocked) {
        database.close()
        return
      }
      database.onversionchange = () => {
        database.close()
        databasePromise = undefined
      }
      database.onclose = () => {
        databasePromise = undefined
      }
      resolve(database)
    }
  }).catch((error: unknown) => {
    databasePromise = undefined
    throw error
  })

  return databasePromise
}

function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light' || value === 'system'
}

function decodeSettings(value: unknown): AppSettings {
  if (value === undefined) return { ...defaults }
  if (
    typeof value !== 'object' ||
    value === null ||
    !('version' in value) ||
    value.version !== RECORD_VERSION ||
    !('theme' in value) ||
    !isTheme(value.theme)
  ) {
    throw new Error('Unsupported settings record')
  }
  return { theme: value.theme }
}

export async function loadSettings(): Promise<AppSettings> {
  const database = await openDatabase()
  const transaction = database.transaction(STORE, 'readonly')
  const request = transaction.objectStore(STORE).get(KEY)
  const value = await new Promise<unknown>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    transaction.onabort = () => reject(transaction.error ?? new Error('Settings read aborted'))
  })
  return decodeSettings(value)
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction(STORE, 'readwrite')
  transaction.objectStore(STORE).put({ version: RECORD_VERSION, theme: settings.theme }, KEY)

  // put の成功はコミット前なので、トランザクションが完了してから保存済みとする。
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('Settings write aborted'))
  })
}
