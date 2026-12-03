import { authScope } from '../authScope'
import { cacheGeneration, invalidateCacheWrites } from './cache'

const DB_NAME = 'repoexplorer_cache'
const STORE = 'cache'
const TTL_MS = 3_600_000 // 1 hour
const STALE_TTL_MS = 24 * TTL_MS
const refreshing = new Map()

// Normalize case-insensitive paths and query order without changing requests or query values.
export function normalizeCacheKey(url) {
  try {
    const u = new URL(url)
    u.pathname = (u.pathname.replace(/\/+$/, '') || '/').toLowerCase()
    u.searchParams.sort()
    return u.toString()
  } catch {
    return url
  }
}

// Partition URL keys by authentication fingerprint to prevent cross-credential reuse.
function scopedCacheKey(url, scope) {
  return `${scope}|${normalizeCacheKey(url)}`
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = e => e.target.result.createObjectStore(STORE, { keyPath: 'k' })
    req.onsuccess = e => resolve(e.target.result)
    req.onerror = () => reject(req.error)
  })
}

async function cacheRead(key, pat = '') {
  try {
    const db = await openDB()
    const cacheKey = scopedCacheKey(key, authScope(pat))
    return new Promise(res => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).get(cacheKey)
      req.onsuccess = () => {
        const r = req.result
        const age = r ? Date.now() - r.ts : Infinity
        res(!r || age > STALE_TTL_MS ? null : { value: r.v, stale: age > TTL_MS })
      }
      req.onerror = () => res(null)
      tx.oncomplete = () => db.close()
      tx.onerror = () => db.close()
    })
  } catch { return null }
}

export async function cacheGet(key, pat = '') {
  const entry = await cacheRead(key, pat)
  return entry && !entry.stale ? entry.value : null
}

export async function cacheSet(key, value, pat = '') {
  try {
    const db = await openDB()
    const cacheKey = scopedCacheKey(key, authScope(pat))
    return new Promise(res => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put({ k: cacheKey, v: value, ts: Date.now() })
      tx.oncomplete = () => { db.close(); res(true) }
      tx.onerror = () => { db.close(); res(false) }
    })
  } catch { return false }
}

export async function cacheClear() {
  invalidateCacheWrites()
  refreshing.clear()
  try {
    const db = await openDB()
    return new Promise(res => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).clear()
      tx.oncomplete = () => { db.close(); res(true) }
      tx.onerror = () => { db.close(); res(false) }
    })
  } catch { return false }
}

async function fetchWithCache(url, pat) {
  const scope = authScope(pat)

  const cached = await cacheRead(url, pat)
  if (cached) {
    if (cached.stale) {
      const key = scopedCacheKey(url, scope)
      if (!refreshing.has(key)) {
        const refresh = fetchNetwork(url, pat, scope).catch(error => {
          window.dispatchEvent(new CustomEvent('org-data-error', { detail: { authScope: scope, error } }))
        }).finally(() => { if (refreshing.get(key) === refresh) refreshing.delete(key) })
        refreshing.set(key, refresh)
      }
    }
    return cached.value
  }
  return fetchNetwork(url, pat, scope)
}

async function fetchNetwork(url, pat, scope) {
  const generation = cacheGeneration()
  const headers = { Accept: 'application/vnd.github.v3+json' }
  if (pat) headers.Authorization = `token ${pat}`

  const res = await fetch(url, { headers })

  window.dispatchEvent(
    new CustomEvent('rate-limit-update', {
      detail: {
        authScope: scope,
        limit: Number(res.headers.get('x-ratelimit-limit')),
        remaining: Number(res.headers.get('x-ratelimit-remaining')),
        used: Number(res.headers.get('x-ratelimit-used')),
        reset: Number(res.headers.get('x-ratelimit-reset'))
      }
    })
  )

  if (res.status === 429) throw new Error('RATE_LIMIT')
  if (res.status === 403) {
    const remaining = res.headers?.get ? res.headers.get('x-ratelimit-remaining') : null
    const retryAfter = res.headers?.get ? res.headers.get('retry-after') : null

    if (remaining === '0' || retryAfter) {
      throw new Error('RATE_LIMIT')
    }

    try {
      const cloned = typeof res.clone === 'function' ? res.clone() : res
      const body = await cloned.json()
      const msg = typeof body?.message === 'string' ? body.message.toLowerCase() : ''
      if (msg.includes('rate limit') || msg.includes('secondary rate') || msg.includes('abuse detection')) {
        throw new Error('RATE_LIMIT')
      }
    } catch (e) {
      if (e.message === 'RATE_LIMIT') throw e
    }

    throw new Error('HTTP_403')
  }
  if (res.status === 404) throw new Error('NOT_FOUND')

  if (res.status === 204 || res.status === 409) {
    // Cache GitHub's empty-repository responses as empty lists.
    const empty = []
    if (generation === cacheGeneration()) await cacheSet(url, empty, pat)
    return empty
  }

  if (!res.ok) throw new Error(`HTTP_${res.status}`)

  const data = await res.json()
  if (generation === cacheGeneration()) await cacheSet(url, data, pat)
  return data
}

export const fetchOrg = (org, pat) =>
  fetchWithCache(`https://api.github.com/orgs/${org}`, pat)

export const GITHUB_PAGE_SIZE = 100

// Explicit caps ensure fulfilled-but-truncated endpoints remain partial.
export const GITHUB_PAGE_LIMITS = Object.freeze({
  repositories: Object.freeze({ anonymous: 5, authenticated: 100 }),
  contributors: Object.freeze({ anonymous: 1, authenticated: 10 }),
  issues: Object.freeze({ anonymous: 1, authenticated: 10 }),
  pulls: Object.freeze({ anonymous: 1, authenticated: 10 }),
})

// Attach metadata so callers can distinguish exhaustion from truncation.
async function fetchPages(makeUrl, pat, pageLimit) {
  const all = []
  let pagesFetched = 0
  let exhausted = false

  for (let page = 1; page <= pageLimit; page++) {
    const data = await fetchWithCache(makeUrl(page), pat)
    pagesFetched = page
    all.push(...data)

    if (data.length < GITHUB_PAGE_SIZE) {
      exhausted = true
      break
    }
  }

  Object.defineProperty(all, 'pagination', {
    value: {
      truncated: !exhausted,
      pagesFetched,
      pageLimit,
      pageSize: GITHUB_PAGE_SIZE,
      maxEntries: pageLimit * GITHUB_PAGE_SIZE,
      limitReason: exhausted ? null : 'PAGE_LIMIT',
    },
    enumerable: false,
  })

  return all
}

export function fetchRepos(org, _publicRepoCount, pat) {
  // `public_repos` excludes private repositories visible to a PAT.
  const pageLimit = pat
    ? GITHUB_PAGE_LIMITS.repositories.authenticated
    : GITHUB_PAGE_LIMITS.repositories.anonymous

  return fetchPages(
    page => `https://api.github.com/orgs/${org}/repos?type=all&per_page=${GITHUB_PAGE_SIZE}&page=${page}&sort=updated`,
    pat,
    pageLimit
  )
}

export function fetchContributors(org, repo, pat) {
  const pageLimit = pat
    ? GITHUB_PAGE_LIMITS.contributors.authenticated
    : GITHUB_PAGE_LIMITS.contributors.anonymous
  return fetchPages(
    page => `https://api.github.com/repos/${org}/${repo}/contributors?per_page=${GITHUB_PAGE_SIZE}&page=${page}`,
    pat,
    pageLimit
  )
}

export function fetchIssues(org, repo, pat) {
  const pageLimit = pat
    ? GITHUB_PAGE_LIMITS.issues.authenticated
    : GITHUB_PAGE_LIMITS.issues.anonymous
  return fetchPages(
    page => `https://api.github.com/repos/${org}/${repo}/issues?state=all&per_page=${GITHUB_PAGE_SIZE}&page=${page}`,
    pat,
    pageLimit
  )
}

export function fetchPulls(org, repo, pat) {
  const pageLimit = pat
    ? GITHUB_PAGE_LIMITS.pulls.authenticated
    : GITHUB_PAGE_LIMITS.pulls.anonymous
  return fetchPages(
    page => `https://api.github.com/repos/${org}/${repo}/pulls?state=all&per_page=${GITHUB_PAGE_SIZE}&page=${page}`,
    pat,
    pageLimit
  )
}

export async function fetchRateLimit(pat) {
  try {
    const headers = { Accept: 'application/vnd.github.v3+json' }
    if (pat) headers.Authorization = `token ${pat}`
    const res = await fetch('https://api.github.com/rate_limit', { headers })
    const data = await res.json()
    return data.rate
  } catch { return null }
}
