import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearAnalysis, loadAnalysis, saveAnalysis } from './cache'

function installFakeIndexedDB() {
  const records = new Map()
  let storeCreated = false

  const makeStore = tx => ({
    get(key) {
      const req = { result: records.get(key) }
      queueMicrotask(() => {
        req.onsuccess?.()
        queueMicrotask(() => tx.oncomplete?.())
      })
      return req
    },
    put(value, key) {
      const req = {}
      records.set(key, value)
      queueMicrotask(() => {
        req.onsuccess?.()
        queueMicrotask(() => tx.oncomplete?.())
      })
      return req
    },
    delete(key) {
      const req = {}
      records.delete(key)
      queueMicrotask(() => {
        req.onsuccess?.()
        queueMicrotask(() => tx.oncomplete?.())
      })
      return req
    },
    clear() {
      const req = {}
      records.clear()
      queueMicrotask(() => {
        req.onsuccess?.()
        queueMicrotask(() => tx.oncomplete?.())
      })
      return req
    },
  })

  const db = {
    objectStoreNames: { contains: () => storeCreated },
    createObjectStore() { storeCreated = true },
    close() {},
    transaction() {
      const tx = { oncomplete: null, onerror: null, onabort: null }
      tx.objectStore = () => makeStore(tx)
      return tx
    },
  }

  vi.stubGlobal('indexedDB', {
    open() {
      const req = { result: db, error: null }
      queueMicrotask(() => {
        if (!storeCreated) req.onupgradeneeded?.()
        req.onsuccess?.()
      })
      return req
    },
  })

  return records
}

const payload = label => ({
  model: { label },
  orgs: [{ login: label }],
  totalRepo: 1,
})

describe('authentication-scoped analysis cache', () => {
  beforeEach(() => {
    installFakeIndexedDB()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('isolates an anonymous analysis when a PAT is added', async () => {
    await saveAnalysis(payload('anonymous'), '')

    expect((await loadAnalysis(''))?.model.label).toBe('anonymous')
    expect(await loadAnalysis('token-a')).toBeNull()

    await saveAnalysis(payload('pat-a'), 'token-a')
    expect((await loadAnalysis('token-a'))?.model.label).toBe('pat-a')
    expect((await loadAnalysis(''))?.model.label).toBe('anonymous')
  })

  it('isolates analyses across PAT-to-PAT transitions', async () => {
    await saveAnalysis(payload('pat-a'), 'token-a')
    await saveAnalysis(payload('pat-b'), 'token-b')

    expect((await loadAnalysis('token-a'))?.model.label).toBe('pat-a')
    expect((await loadAnalysis('token-b'))?.model.label).toBe('pat-b')
  })

  it('does not restore PAT data after the token is deleted', async () => {
    await saveAnalysis(payload('private'), 'token-a')

    expect((await loadAnalysis('token-a'))?.model.label).toBe('private')
    expect(await loadAnalysis('')).toBeNull()
  })

  it('can clear one partition without deleting the others', async () => {
    await saveAnalysis(payload('anonymous'), '')
    await saveAnalysis(payload('pat-a'), 'token-a')
    await saveAnalysis(payload('pat-b'), 'token-b')

    expect(await clearAnalysis('token-a')).toBe(true)
    expect(await loadAnalysis('token-a')).toBeNull()
    expect((await loadAnalysis(''))?.model.label).toBe('anonymous')
    expect((await loadAnalysis('token-b'))?.model.label).toBe('pat-b')
  })

  it('clears every authentication partition for Settings Clear All', async () => {
    await saveAnalysis(payload('anonymous'), '')
    await saveAnalysis(payload('private'), 'token-a')

    expect(await clearAnalysis()).toBe(true)
    expect(await loadAnalysis('')).toBeNull()
    expect(await loadAnalysis('token-a')).toBeNull()
  })

  it('never persists the raw PAT in an IndexedDB key', async () => {
    vi.unstubAllGlobals()
    const records = installFakeIndexedDB()
    const token = 'ghp_super-secret-private-token'

    await saveAnalysis(payload('private'), token)

    const keys = [...records.keys()]
    expect(keys).toHaveLength(1)
    expect(keys[0]).toMatch(/^latest:pat:[a-f0-9]{32}$/)
    expect(keys[0]).not.toContain(token)
  })
})
