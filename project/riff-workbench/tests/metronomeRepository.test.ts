import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { decodeMetronome, defaultSettings } from '../src/metronome/settings'

async function rawDatabase() {
  const request = indexedDB.open('riff-workbench', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('settings')
  return new Promise<IDBDatabase>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
}
async function put(key: string, value: unknown) {
  const db = await rawDatabase(); const tx = db.transaction('settings', 'readwrite')
  tx.objectStore('settings').put(value, key)
  await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error) })
  db.close()
}
async function get(key: string) {
  const db = await rawDatabase(); const request = db.transaction('settings').objectStore('settings').get(key)
  return new Promise<unknown>((resolve, reject) => { request.onsuccess = () => { db.close(); resolve(request.result) }; request.onerror = () => reject(request.error) })
}

describe('metronome persistence alongside v0.1 settings', () => {
  beforeEach(() => { vi.resetModules(); vi.stubGlobal('indexedDB', new IDBFactory()) })
  afterEach(() => vi.unstubAllGlobals())
  it('provides defaults without creating a saved record or playback state', async () => {
    const { loadMetronome } = await import('../src/data/metronomeRepository')
    expect(await loadMetronome()).toEqual(defaultSettings())
    expect(await get('metronome')).toBeUndefined()
  })
  it('restores every setting through a fresh connection', async () => {
    const { saveMetronome } = await import('../src/data/metronomeRepository')
    const s = defaultSettings()
    Object.assign(s, { bpm: 87, numerator: 7, denominator: 8, accents: ['strong', 'mute', 'strong', 'normal', 'strong', 'normal', 'normal'], division: 2, swing: 66.7, volume: 42, precount: 2 })
    s.divisionLevels = [0.9, 0.3, 0, 0.4]; s.ramp = { enabled: true, start: 85, target: 155, step: 7, every: 2 }; s.silence = { enabled: true, audible: 3, silent: 2 }
    await saveMetronome(s)
    vi.resetModules()
    const { loadMetronome } = await import('../src/data/metronomeRepository')
    expect(await loadMetronome()).toEqual(s)
    expect(await get('metronome')).toEqual({ version: 1, settings: s })
  })
  it('preserves a real Task 1-1 DB, theme record and DB version without migration', async () => {
    await put('app', { version: 1, theme: 'light' })
    const { loadMetronome, saveMetronome } = await import('../src/data/metronomeRepository')
    const { loadSettings } = await import('../src/data/settingsRepository')
    await loadMetronome(); await saveMetronome(defaultSettings())
    expect(await get('app')).toEqual({ version: 1, theme: 'light' })
    expect(await loadSettings()).toEqual({ theme: 'light' })
    const db = await rawDatabase(); expect(db.version).toBe(1); expect([...db.objectStoreNames]).toEqual(['settings']); db.close()
  })
  it('keeps independent writes to theme and metronome intact', async () => {
    const { saveMetronome, loadMetronome } = await import('../src/data/metronomeRepository')
    const { saveSettings, loadSettings } = await import('../src/data/settingsRepository')
    const s = defaultSettings(); s.bpm = 230
    await Promise.all([saveSettings({ theme: 'system' }), saveMetronome(s)])
    expect(await loadSettings()).toEqual({ theme: 'system' }); expect(await loadMetronome()).toEqual(s)
  })
  it.each([null, { version: 2, settings: defaultSettings() }, { version: 1, settings: { ...defaultSettings(), bpm: 0 } }])('rejects invalid persisted data without overwriting it', async (raw) => {
    await put('metronome', raw)
    const { loadMetronome } = await import('../src/data/metronomeRepository')
    await expect(loadMetronome()).rejects.toThrow()
    expect(await get('metronome')).toEqual(raw)
  })
  it.each([
    { bpm: NaN }, { numerator: 13 }, { denominator: 16 }, { accents: ['strong'] }, { accents: ['strong', 'nope', 'normal', 'normal'] },
    { division: 5 }, { divisionLevels: [1, 0.5, Infinity, 0] }, { swing: 49.9 }, { volume: 101 }, { precount: 3 },
    { ramp: { enabled: true, start: 160, target: 120, step: 5, every: 4 } },
    { silence: { enabled: true, audible: 0, silent: 1 } },
  ])('validates malformed fields %s', (patch) => {
    expect(() => decodeMetronome({ version: 1, settings: { ...defaultSettings(), ...patch } })).toThrow()
  })
  it('refuses to write invalid settings, preserving the last good record', async () => {
    const { saveMetronome, loadMetronome } = await import('../src/data/metronomeRepository')
    await saveMetronome(defaultSettings())
    await expect(saveMetronome({ ...defaultSettings(), volume: -1 })).rejects.toThrow()
    expect(await loadMetronome()).toEqual(defaultSettings())
  })
  it('never persists transport state or unexpected fields from a saved record', async () => {
    const { saveMetronome } = await import('../src/data/metronomeRepository')
    const s = { ...defaultSettings(), playing: true, position: 12 }
    await saveMetronome(s)
    expect(await get('metronome')).toEqual({ version: 1, settings: defaultSettings() })
  })
  it('handles unavailable storage and retries once it becomes available', async () => {
    const { loadMetronome } = await import('../src/data/metronomeRepository')
    vi.stubGlobal('indexedDB', undefined); await expect(loadMetronome()).rejects.toThrow()
    vi.stubGlobal('indexedDB', new IDBFactory()); expect(await loadMetronome()).toEqual(defaultSettings())
  })
})
