import { authScope } from './authScope'

// Best-effort IndexedDB persistence for models that may exceed localStorage limits.

const DB_NAME = 'repoexplorer'
const DB_VERSION = 1
const STORE = 'analysis'
const KEY_PREFIX = 'latest'

// Models may contain private data; partition them by authentication fingerprint.
function cacheKey(pat) {
  return `${KEY_PREFIX}:${authScope(pat)}`
}

export const CACHE_TTL_MS = 60 * 60 * 1000

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'))
      return
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION)

    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB blocked'))
  })
}

function withStore(mode, run) {
  return openDb().then(db =>
    new Promise((resolve, reject) => {
      let result
      const tx = db.transaction(STORE, mode)
      const req = run(tx.objectStore(STORE))

      if (req) req.onsuccess = () => { result = req.result }
      tx.oncomplete = () => { db.close(); resolve(result) }
      tx.onerror = () => { db.close(); reject(tx.error) }
      tx.onabort = () => { db.close(); reject(tx.error) }
    })
  )
}

export async function saveAnalysis(payload, pat = '') {
  try {
    await withStore('readwrite', store =>
      store.put({ ...payload, savedAt: Date.now() }, cacheKey(pat))
    )
    return true
  } catch {
    return false
  }
}

// Ignore stale, unreadable, and legacy unscoped records.
export async function loadAnalysis(pat = '') {
  try {
    const record = await withStore('readonly', store => store.get(cacheKey(pat)))

    if (!record?.model) return null

    if (Date.now() - record.savedAt > CACHE_TTL_MS) {
      await clearAnalysis(pat)
      return null
    }

    return record
  } catch {
    return null
  }
}

// No PAT argument clears every authentication partition.
export async function clearAnalysis(...args) {
  try {
    const clearEveryPartition = args.length === 0
    const pat = args[0] || ''
    await withStore('readwrite', store =>
      clearEveryPartition ? store.clear() : store.delete(cacheKey(pat))
    )
    return true
  } catch {
    return false
  }
}
