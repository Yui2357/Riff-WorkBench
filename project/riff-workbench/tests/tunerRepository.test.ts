import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  defaultTunerSettings,
  deletePreset,
  FACTORY_PRESETS,
  upsertPreset,
  validateTunerSettings,
} from '../src/tuner/settings'

async function record(key: string, value?: unknown) {
  const { openDatabase } = await import('../src/data/settingsRepository')
  const db = await openDatabase()
  const tx = db.transaction('settings', value === undefined ? 'readonly' : 'readwrite')
  const request =
    value === undefined ? tx.objectStore('settings').get(key) : tx.objectStore('settings').put(value, key)
  let result: unknown
  request.onsuccess = () => {
    result = request.result
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
  return result
}
describe('tuner storage and presets', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('indexedDB', new IDBFactory())
  })
  afterEach(() => vi.unstubAllGlobals())
  it('loads without creating a record or activating input', async () => {
    const { loadTuner } = await import('../src/data/tunerRepository')
    expect(await loadTuner()).toEqual(defaultTunerSettings())
    expect(await record('tuner')).toBeUndefined()
    expect(defaultTunerSettings()).not.toHaveProperty('running')
  })
  it('restores every tuner setting after module reload', async () => {
    const { saveTuner } = await import('../src/data/tunerRepository')
    const value = upsertPreset(
      {
        ...defaultTunerSettings(),
        stringIndex: 4,
        detail: 'fine',
        analysisMode: 'precise',
        deviceId: 'device-actual-id',
      },
      { id: 'custom-test', name: 'My tuning', notes: [36, 43, 48, 53, 57, 62] },
    )
    await saveTuner(value)
    vi.resetModules()
    const { loadTuner } = await import('../src/data/tunerRepository')
    expect(await loadTuner()).toEqual(value)
  })
  it('reuses DB v1 settings store while preserving all existing records', async () => {
    const { saveSettings, openDatabase } = await import('../src/data/settingsRepository')
    const { saveHelpMode } = await import('../src/data/helpModeRepository')
    const { saveMetronome } = await import('../src/data/metronomeRepository')
    const { defaultSettings } = await import('../src/metronome/settings')
    const metro = defaultSettings()
    metro.bpm = 151
    await saveSettings({ theme: 'system' })
    await saveHelpMode(true)
    await saveMetronome(metro)
    const before = await Promise.all(['app', 'help-mode', 'metronome'].map((k) => record(k)))
    const { saveTuner } = await import('../src/data/tunerRepository')
    await saveTuner({ ...defaultTunerSettings(), detail: 'fine' })
    expect(await Promise.all(['app', 'help-mode', 'metronome'].map((k) => record(k)))).toEqual(before)
    const db = await openDatabase()
    expect(db.version).toBe(1)
    expect([...db.objectStoreNames]).toEqual(['settings'])
  })
  it.each([
    null,
    {},
    { version: 99, settings: defaultTunerSettings() },
    { version: 1, settings: { ...defaultTunerSettings(), analysisMode: 'fake' } },
    { version: 1, settings: { ...defaultTunerSettings(), presetId: 'missing' } },
    { version: 1, settings: { ...defaultTunerSettings(), stringIndex: 6 } },
  ])('rejects malformed/future record %# and preserves it', async (invalid) => {
    await record('tuner', invalid)
    const { loadTuner } = await import('../src/data/tunerRepository')
    await expect(loadTuner()).rejects.toThrow('Unsupported tuner')
    expect(await record('tuner')).toEqual(invalid)
  })
  it('rejects invalid writes before changing storage', async () => {
    const { saveTuner } = await import('../src/data/tunerRepository')
    await saveTuner(defaultTunerSettings())
    await expect(saveTuner({ ...defaultTunerSettings(), stringIndex: -1 })).rejects.toThrow()
    expect(await record('tuner')).toEqual({ version: 2, settings: defaultTunerSettings() })
  })
  it('creates, selects, edits and deletes custom presets without changing factory values', () => {
    const before = structuredClone(FACTORY_PRESETS)
    const p = { id: 'custom-one', name: 'Heavy', notes: [36, 43, 48, 53, 57, 62] }
    const a = upsertPreset(defaultTunerSettings(), p)
    expect(a.presetId).toBe(p.id)
    expect(a.targetMode).toBe('preset')
    const b = upsertPreset(a, { ...p, name: 'Edited', notes: [38, 45, 50, 55, 59, 64] })
    expect(b.customPresets).toHaveLength(1)
    expect(b.customPresets[0].name).toBe('Edited')
    const c = deletePreset(b, p.id)
    expect(c.customPresets).toEqual([])
    expect(c.presetId).toBe('standard-e')
    expect(FACTORY_PRESETS).toEqual(before)
    expect(() => deletePreset(c, 'standard-e')).toThrow()
    expect(() => upsertPreset(c, { ...p, id: 'standard-e' })).toThrow()
  })
  it.each([
    { name: '' },
    { notes: [36] },
    { notes: [35, 43, 48, 53, 57, 62] },
    { notes: [36.5, 43, 48, 53, 57, 62] },
    { notes: [36, 43, 48, 53, 57, 89] },
    { id: 'factory-spoof' },
  ])('validates custom preset %#', (patch) => {
    expect(() =>
      upsertPreset(defaultTunerSettings(), {
        id: 'custom-test',
        name: 'Valid',
        notes: [36, 43, 48, 53, 57, 62],
        ...patch,
      }),
    ).toThrow()
  })
  it('rejects duplicate custom IDs, too many presets, and oversized device IDs', () => {
    const p = { id: 'custom-test', name: 'Valid', notes: [36, 43, 48, 53, 57, 62] }
    expect(validateTunerSettings({ ...defaultTunerSettings(), customPresets: [p, p] })).toBe(false)
    expect(validateTunerSettings({ ...defaultTunerSettings(), deviceId: 'a'.repeat(513) })).toBe(false)
    const full = {
      ...defaultTunerSettings(),
      customPresets: Array.from({ length: 32 }, (_, i) => ({ ...p, id: `custom-${i}` })),
    }
    expect(() => upsertPreset(full, p)).toThrow('32')
  })
})
