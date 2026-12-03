import { authScope } from '../authScope'

/**
 * IndexedDB-backed HTTP cache for the typed org data client.
 *
 * Entries are partitioned by an authentication fingerprint so anonymous and
 * PAT requests never share private data. Reads use stale-while-revalidate:
 * a fresh entry is returned immediately; a stale entry is returned immediately
 * while the caller refreshes it in the background; a missing entry is awaited.
 */

const DB_NAME = 'repoexplorer_cache'
const DB_VERSION = 1
const STORE = 'cache'
let generation = 0
export function cacheGeneration(): number { return generation }
export function invalidateCacheWrites(): void { generation++; inFlight.clear() }

/** Fresh window: serve without revalidation. */
export const CACHE_TTL_MS = 3_600_000 // 1 hour

/** Stale window: serve stale while revalidating in the background. */
export const CACHE_STALE_TTL_MS = 24 * 3_600_000 // 24 hours

export interface CacheRecord<T> {
  k: string
  v: T
  ts: number
  etag?: string
}

export type CacheStatus = 'fresh' | 'stale' | 'miss'

export interface CacheRead<T> {
  status: CacheStatus
  value: T | null
  ageMs: number
}

export function normalizeCacheKey(url: string): string {
  try {
    const u = new URL(url)
    u.pathname = (u.pathname.replace(/\/+$/, '') || '/').toLowerCase()
    u.searchParams.sort()
    return u.toString()
  } catch {
    return url
  }
}

export function scopedCacheKey(key: string, scope: string): string {
  return `${scope}|${normalizeCacheKey(key)}`
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'))
      return
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION)

    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'k' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB blocked'))
  })
}

function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | null
): Promise<T | undefined> {
  return openDB().then(
    db =>
      new Promise<T | undefined>((resolve, reject) => {
        let result: T | undefined
        const tx = db.transaction(storeName, mode)
        const req = run(tx.objectStore(storeName))

        if (req) {
          req.onsuccess = () => {
            result = req.result
          }
          req.onerror = () => {
            /* transaction handlers report the error */
          }
        }

        tx.oncomplete = () => {
          db.close()
          resolve(result)
        }
        tx.onerror = () => {
          db.close()
          reject(tx.error)
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      })
  )
}

function ageOf(record: CacheRecord<unknown>): number {
  return Math.max(0, Date.now() - record.ts)
}

/** Read a key and classify it as fresh, stale, or missing. */
export async function readCache<T>(key: string, pat = ''): Promise<CacheRead<T>> {
  try {
    const cacheKey = scopedCacheKey(key, authScope(pat))
    const record = await withStore<CacheRecord<T>>(STORE, 'readonly', store =>
      store.get(cacheKey)
    )

    if (!record || record.v === undefined || record.v === null) {
      return { status: 'miss', value: null, ageMs: 0 }
    }

    const ageMs = ageOf(record)
    if (ageMs <= CACHE_TTL_MS) return { status: 'fresh', value: record.v, ageMs }
    if (ageMs <= CACHE_STALE_TTL_MS) return { status: 'stale', value: record.v, ageMs }

    // Beyond the stale window: treat as a miss and evict.
    await deleteCacheEntry(cacheKey)
    return { status: 'miss', value: null, ageMs }
  } catch {
    return { status: 'miss', value: null, ageMs: 0 }
  }
}

export async function writeCache<T>(key: string, value: T, pat?: string): Promise<boolean>
export async function writeCache<T>(
  key: string,
  value: T,
  pat: string,
  etag?: string
): Promise<boolean>
export async function writeCache<T>(
  key: string,
  value: T,
  pat = '',
  etag?: string
): Promise<boolean> {
  try {
    const cacheKey = scopedCacheKey(key, authScope(pat))
    const record: CacheRecord<T> = { k: cacheKey, v: value, ts: Date.now() }
    if (etag) record.etag = etag
    await withStore(STORE, 'readwrite', store => store.put(record))
    return true
  } catch {
    return false
  }
}

async function deleteCacheEntry(cacheKey: string): Promise<void> {
  try {
    await withStore(STORE, 'readwrite', store => store.delete(cacheKey))
  } catch {
    /* best-effort eviction */
  }
}

/** Backward-compatible fresh-only read used by legacy callers/tests. */
export async function cacheGet<T>(key: string, pat = ''): Promise<T | null> {
  const read = await readCache<T>(key, pat)
  return read.status === 'fresh' ? read.value : null
}

/** Backward-compatible write used by legacy callers/tests. */
export async function cacheSet<T>(key: string, value: T, pat?: string): Promise<boolean> {
  return writeCache(key, value, pat)
}

/** Clear every cached API response across all authentication partitions. */
export async function cacheClear(): Promise<boolean>
export async function cacheClear(pat: string): Promise<boolean>
export async function cacheClear(pat?: string): Promise<boolean> {
  invalidateCacheWrites()
  try {
    if (pat === undefined) {
      await withStore(STORE, 'readwrite', store => store.clear())
      return true
    }
    const prefix = `${authScope(pat)}|`
    const db = await openDB()
    return await new Promise<boolean>(resolve => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      const req = store.openCursor()
      req.onsuccess = () => {
        const cursor = req.result
        if (!cursor) return
        if (String(cursor.key).startsWith(prefix)) cursor.delete()
        cursor.continue()
      }
      tx.oncomplete = () => {
        db.close()
        resolve(true)
      }
      tx.onerror = () => {
        db.close()
        resolve(false)
      }
    })
  } catch {
    return false
  }
}

/**
 * Deduplicate background revalidation across callers so one stale entry only
 * triggers one network refresh per tab.
 */
const inFlight = new Map<string, Promise<unknown>>()

export function runRevalidation<T>(
  key: string,
  task: () => Promise<T>
): Promise<T> {
  const existing = inFlight.get(key)
  if (existing) return existing as Promise<T>

  const promise = task().finally(() => {
    if (inFlight.get(key) === promise) inFlight.delete(key)
  })
  inFlight.set(key, promise)
  return promise
}

export function clearRevalidationState(): void {
  inFlight.clear()
}

/**
 * Stale-while-revalidate lookup.
 *
 * - fresh: returns immediately; no network work.
 * - stale: invokes `onStale` with the cached value, starts `revalidate`, and
 *   returns the stale value immediately.
 * - miss: awaits `revalidate` and returns the result.
 */
export async function staleWhileRevalidate<T>(options: {
  key: string
  pat: string
  revalidate: () => Promise<T>
  onStale?: (value: T) => void
}): Promise<T> {
  const { key, pat, revalidate, onStale } = options
  const currentGeneration = cacheGeneration()
  const read = await readCache<T>(key, pat)

  if (read.status === 'fresh' && read.value !== null) return read.value

  if (read.status === 'stale' && read.value !== null) {
    if (onStale) onStale(read.value)
    void runRevalidation(scopedCacheKey(key, authScope(pat)), async () => {
      const next = await revalidate()
      if (currentGeneration === cacheGeneration()) await writeCache(key, next, pat)
      return next
    }).catch(() => { /* retain stale data on background failure */ })
    return read.value
  }

  const value = await runRevalidation(scopedCacheKey(key, authScope(pat)), async () => {
    const next = await revalidate()
    if (currentGeneration === cacheGeneration()) await writeCache(key, next, pat)
    return next
  })
  return value
}
