import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

async function rawRecord(key: string): Promise<unknown> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('riff-workbench', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('settings')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const tx = db.transaction('settings', 'readonly')
  const request = tx.objectStore('settings').get(key)
  return new Promise<unknown>((resolve, reject) => {
    request.onsuccess = () => { db.close(); resolve(request.result) }
    request.onerror = () => { db.close(); reject(request.error) }
  })
}

async function putRecord(key: string, value: unknown) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('riff-workbench', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('settings')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const tx = db.transaction('settings', 'readwrite')
  tx.objectStore('settings').put(value, key)
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onabort = () => { db.close(); reject(tx.error) }
  })
}

describe('help mode settings', () => {
  beforeEach(() => { vi.resetModules(); vi.stubGlobal('indexedDB', new IDBFactory()) })
  afterEach(() => vi.unstubAllGlobals())

  it('starts disabled and does not create a record by loading', async () => {
    const { loadHelpMode } = await import('../src/data/helpModeRepository')
    expect(await loadHelpMode()).toBe(false)
    expect(await rawRecord('help-mode')).toBeUndefined()
  })

  it('persists both values after module reload', async () => {
    const { saveHelpMode } = await import('../src/data/helpModeRepository')
    await saveHelpMode(true)
    expect(await rawRecord('help-mode')).toEqual({ version: 1, enabled: true })
    vi.resetModules()
    const { loadHelpMode, saveHelpMode: saveAgain } = await import('../src/data/helpModeRepository')
    expect(await loadHelpMode()).toBe(true)
    await saveAgain(false)
    expect(await loadHelpMode()).toBe(false)
  })

  it('keeps theme and metronome data when help changes', async () => {
    const { saveSettings } = await import('../src/data/settingsRepository')
    const { saveMetronome } = await import('../src/data/metronomeRepository')
    const { defaultSettings } = await import('../src/metronome/settings')
    const { saveHelpMode } = await import('../src/data/helpModeRepository')
    await saveSettings({ theme: 'light' })
    const metro = defaultSettings(); metro.bpm = 151
    await saveMetronome(metro)
    await saveHelpMode(true)
    expect(await rawRecord('app')).toEqual({ version: 1, theme: 'light' })
    expect(await rawRecord('metronome')).toEqual({ version: 1, settings: metro })
  })

  it('rejects invalid records without overwriting them', async () => {
    const { loadHelpMode } = await import('../src/data/helpModeRepository')
    await putRecord('help-mode', { version: 1, enabled: 'yes' })
    await expect(loadHelpMode()).rejects.toThrow('Unsupported help mode record')
    expect(await rawRecord('help-mode')).toEqual({ version: 1, enabled: 'yes' })
  })

  it('rejects a future record version without changing theme or metronome settings', async () => {
    const { loadHelpMode } = await import('../src/data/helpModeRepository')
    await putRecord('app', { version: 1, theme: 'light' })
    await putRecord('metronome', { version: 1, settings: { bpm: 151 } })
    await putRecord('help-mode', { version: 99, enabled: true })
    await expect(loadHelpMode()).rejects.toThrow('Unsupported help mode record')
    expect(await rawRecord('app')).toEqual({ version: 1, theme: 'light' })
    expect(await rawRecord('metronome')).toEqual({ version: 1, settings: { bpm: 151 } })
    expect(await rawRecord('help-mode')).toEqual({ version: 99, enabled: true })
  })

  it('retries after storage is unavailable', async () => {
    const { loadHelpMode, saveHelpMode } = await import('../src/data/helpModeRepository')
    vi.stubGlobal('indexedDB', undefined)
    await expect(loadHelpMode()).rejects.toThrow()
    vi.stubGlobal('indexedDB', new IDBFactory())
    await expect(loadHelpMode()).resolves.toBe(false)
    await saveHelpMode(true)
    await expect(loadHelpMode()).resolves.toBe(true)
  })
})
