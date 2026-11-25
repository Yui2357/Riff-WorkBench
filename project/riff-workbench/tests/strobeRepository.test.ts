import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultTunerSettings, migrateLegacyTuner, targetForSettings } from '../src/tuner/settings'

async function record(value?: unknown) {
  const { openDatabase } = await import('../src/data/settingsRepository')
  const db = await openDatabase(), tx = db.transaction('settings', value === undefined ? 'readonly' : 'readwrite')
  const req = value === undefined ? tx.objectStore('settings').get('tuner') : tx.objectStore('settings').put(value, 'tuner')
  let result: unknown
  req.onsuccess = () => { result = req.result }
  await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error) })
  return result
}
describe('independent tuner renderer/detail and v1 migration', () => {
  beforeEach(() => { vi.resetModules(); vi.stubGlobal('indexedDB', new IDBFactory()) })
  afterEach(() => vi.unstubAllGlobals())
  it.each(['needle', 'fine'] as const)('migrates v1 view=%s without writing or losing any preferences', async view => {
    const { tunerType: _type, detail: _detail, ...rest } = defaultTunerSettings()
    const legacy = { version: 1, settings: { ...rest, view, analysisMode: 'precise', deviceId: 'remembered', stringIndex: 4, presetId: 'custom-mine', targetMode: 'preset', customPresets: [{ id: 'custom-mine', name: 'Mine', notes: [36,43,48,53,57,62] }] } }
    await record(legacy)
    const { loadTuner, saveTuner } = await import('../src/data/tunerRepository')
    const loaded = await loadTuner()
    expect(loaded.tunerType).toBe('needle'); expect(loaded.detail).toBe(view === 'fine' ? 'fine' : 'normal')
    expect(loaded.customPresets).toEqual(legacy.settings.customPresets)
    expect(loaded.deviceId).toBe('remembered'); expect(loaded.analysisMode).toBe('precise'); expect(loaded.stringIndex).toBe(4)
    expect(await record()).toEqual(legacy) // Migration is in memory until an intentional change.
    await saveTuner({ ...loaded, tunerType: 'strobe' })
    expect(await record()).toEqual({ version: 2, settings: { ...loaded, tunerType: 'strobe' } })
    expect((await record() as { settings: unknown }).settings).not.toHaveProperty('view')
  })
  for (const tunerType of ['needle', 'strobe'] as const) for (const detail of ['normal', 'fine'] as const) {
    it(`roundtrips ${tunerType}/${detail} independently`, async () => {
      const { saveTuner, loadTuner } = await import('../src/data/tunerRepository')
      const value = { ...defaultTunerSettings(), tunerType, detail }
      await saveTuner(value); vi.resetModules()
      expect(await loadTuner()).toEqual(value)
    })
  }
  it('protects a future record written by another tab between read and write', async () => {
    const { saveTuner, loadTuner } = await import('../src/data/tunerRepository')
    const current = await loadTuner(), future = { version: 3, settings: { something: 'new' } }
    await record(future)
    await expect(saveTuner({ ...current, tunerType: 'strobe' })).rejects.toThrow()
    expect(await record()).toEqual(future)
    await expect(loadTuner()).rejects.toThrow()
    // Only the explicit, labelled recovery action may replace unsupported data.
    await saveTuner(current, true)
    expect(await loadTuner()).toEqual(current)
  })
  it.each([undefined, null, {}, { view: 'strobe' }, { ...defaultTunerSettings(), view: 'fine', stringIndex: -1 }])('rejects invalid legacy data %#', value => {
    expect(migrateLegacyTuner(value)).toBeNull()
  })
  it.each([{ tunerType: 'future' }, { detail: 'needle' }, { detail: null }])('preserves malformed v2 %#', async patch => {
    const invalid = { version: 2, settings: { ...defaultTunerSettings(), ...patch } }
    await record(invalid)
    const { loadTuner, saveTuner } = await import('../src/data/tunerRepository')
    await expect(loadTuner()).rejects.toThrow()
    await expect(saveTuner(defaultTunerSettings())).rejects.toThrow()
    expect(await record()).toEqual(invalid)
  })
  it('changes target identity for preset/string/edit, but not renderer/detail', () => {
    const s = defaultTunerSettings()
    expect(targetForSettings(s)).toEqual(targetForSettings({ ...s, tunerType: 'strobe', detail: 'fine' }))
    const p = { ...s, targetMode: 'preset' as const }
    expect(targetForSettings(p)).toEqual({ key: 'standard-e/0/40', midi: 40 })
    expect(targetForSettings({ ...p, stringIndex: 1 }).key).not.toBe(targetForSettings(p).key)
  })
})
