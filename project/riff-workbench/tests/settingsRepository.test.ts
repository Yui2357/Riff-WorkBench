import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Theme } from '../src/data/models'

async function openRawSettingsDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open('riff-workbench')
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

describe('settings repository', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('indexedDB', new IDBFactory())
  })

  afterEach(() => vi.unstubAllGlobals())

  it('uses dark on first launch', async () => {
    const { loadSettings } = await import('../src/data/settingsRepository')
    await expect(loadSettings()).resolves.toEqual({ theme: 'dark' })
  })

  it.each<Theme>(['dark', 'light', 'system'])('restores %s through a fresh repository connection', async (theme) => {
    const { saveSettings } = await import('../src/data/settingsRepository')
    await saveSettings({ theme })

    vi.resetModules()
    const { loadSettings } = await import('../src/data/settingsRepository')
    await expect(loadSettings()).resolves.toEqual({ theme })
  })

  it('commits consecutive writes in their transaction order', async () => {
    const { loadSettings, saveSettings } = await import('../src/data/settingsRepository')
    await Promise.all([saveSettings({ theme: 'light' }), saveSettings({ theme: 'system' })])
    await expect(loadSettings()).resolves.toEqual({ theme: 'system' })
  })

  it('rejects an unsupported record instead of replacing it with defaults', async () => {
    const { loadSettings } = await import('../src/data/settingsRepository')
    await loadSettings()

    const database = await openRawSettingsDatabase()
    const transaction = database.transaction('settings', 'readwrite')
    transaction.objectStore('settings').put({ version: 2, theme: 'light' }, 'app')
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
    })
    database.close()

    await expect(loadSettings()).rejects.toThrow('Unsupported settings record')
  })

  it('can retry after IndexedDB could not be opened', async () => {
    const { loadSettings } = await import('../src/data/settingsRepository')
    vi.stubGlobal('indexedDB', undefined)
    await expect(loadSettings()).rejects.toThrow()

    vi.stubGlobal('indexedDB', new IDBFactory())
    await expect(loadSettings()).resolves.toEqual({ theme: 'dark' })
  })
})
