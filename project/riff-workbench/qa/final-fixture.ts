import { defaultSettings, accentsForGroups } from '../src/metronome/settings'

// Development-only fault injection. The production entry never imports this module.
const query = new URLSearchParams(location.search)
const scenario = query.get('case') ?? 'fresh'
const allowed = ['fresh', 'existing', 'audio-error', 'help-read-error', 'help-write-error']
if (!allowed.includes(scenario)) throw new Error('Unknown QA scenario')
const namespace = `riff-workbench--final-qa--${query.get('run') ?? 'local'}--${scenario}`
const nativeOpen = indexedDB.open.bind(indexedDB)
let created = false
const db = await new Promise<IDBDatabase>((resolve, reject) => {
  const request = nativeOpen(namespace, 1)
  request.onupgradeneeded = () => { created = true; request.result.createObjectStore('settings') }
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})
if (created && scenario !== 'fresh') {
  const saved = defaultSettings()
  Object.assign(saved, { bpm: 151, numerator: 7, denominator: 8, accents: accentsForGroups([2, 2, 3]), division: 2, swing: 66.7, volume: 41, precount: 2 })
  const tx = db.transaction('settings', 'readwrite')
  const store = tx.objectStore('settings')
  store.put({ version: 1, theme: 'light' }, 'app')
  store.put({ version: 1, settings: saved }, 'metronome')
  store.put({ version: scenario === 'help-read-error' ? 99 : 1, enabled: false }, 'help-mode')
  await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error) })
}
db.close()
Object.defineProperty(indexedDB, 'open', { value: (name: string, version?: number) => nativeOpen(name === 'riff-workbench' ? namespace : name, version) })

let failWrites = scenario === 'help-write-error'
const nativePut = IDBObjectStore.prototype.put
IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
  if (failWrites && this.name === 'settings' && key === 'help-mode') throw new DOMException('QA simulated storage failure', 'QuotaExceededError')
  return key === undefined ? nativePut.call(this, value) : nativePut.call(this, value, key)
}
if (scenario === 'audio-error') Object.defineProperty(window, 'AudioContext', { value: class { constructor() { throw new Error('QA simulated audio output failure') } } })
document.querySelector('#qa-case')!.textContent = `分離QA: ${scenario}`
document.querySelector('#qa-recover')!.addEventListener('click', () => {
  failWrites = false
  document.querySelector('#qa-recover')!.textContent = '保存失敗を解除しました'
})
document.querySelector('#qa-read')!.addEventListener('click', async () => {
  document.querySelector('#qa-records')!.textContent = '読み込み中…'
  const opened = nativeOpen(namespace, 1)
  const current = await new Promise<IDBDatabase>((resolve, reject) => { opened.onsuccess = () => resolve(opened.result); opened.onerror = () => reject(opened.error) })
  const values: Record<string, unknown> = {}
  const tx = current.transaction('settings', 'readonly')
  for (const key of ['app', 'metronome', 'help-mode']) {
    const request = tx.objectStore('settings').get(key)
    request.onsuccess = () => { values[key] = request.result ?? null }
  }
  tx.oncomplete = () => { document.querySelector('#qa-records')!.textContent = JSON.stringify(values, null, 2); current.close() }
})
await import('../src/main')
