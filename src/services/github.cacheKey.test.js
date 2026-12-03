import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  GITHUB_PAGE_LIMITS,
  GITHUB_PAGE_SIZE,
  normalizeCacheKey,
  fetchOrg,
  fetchRepos,
  fetchContributors,
  fetchIssues,
  fetchPulls,
} from './github/rest'

function installFakeIndexedDB() {
  const tables = new Map()
  const db = {
    createObjectStore() {},
    close() {},
    transaction(storeName) {
      let table = tables.get(storeName)
      if (!table) {
        table = new Map()
        tables.set(storeName, table)
      }
      const tx = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore() {
          return {
            get(k) {
              const req = { result: table.has(k) ? table.get(k) : undefined }
              queueMicrotask(() => req.onsuccess && req.onsuccess())
              return req
            },
            put(record) {
              table.set(record.k, record)
              const req = {}
              queueMicrotask(() => req.onsuccess && req.onsuccess())
              return req
            },
            clear() {
              table.clear()
              const req = {}
              queueMicrotask(() => req.onsuccess && req.onsuccess())
              return req
            },
          }
        },
      }
      queueMicrotask(() => tx.oncomplete && tx.oncomplete())
      return tx
    },
  }
  vi.stubGlobal('indexedDB', {
    open() {
      const req = {}
      queueMicrotask(() => {
        if (req.onupgradeneeded) req.onupgradeneeded({ target: { result: db } })
        if (req.onsuccess) req.onsuccess({ target: { result: db } })
      })
      return req
    },
  })
  return tables
}

function installFetchStub(handler) {
  const calls = []
  vi.stubGlobal('fetch', async (url, options = {}) => {
    const key = String(url)
    calls.push({ url: key, options })
    const { status = 200, body = null } = handler(key, options)
    return {
      status,
      ok: status >= 200 && status < 300,
      headers: { get: () => '5000' },
      json: async () => {
        // Faithful to real fetch: an empty body has no JSON to parse.
        if (body === null) throw new SyntaxError('Unexpected end of JSON input')
        return JSON.parse(JSON.stringify(body))
      },
    }
  })
  return calls
}

function installCountingFetch(data) {
  return installFetchStub(() => ({ status: 200, body: data }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('normalizeCacheKey', () => {
  it('maps org URLs that differ only in case to the same key', () => {
    expect(normalizeCacheKey('https://api.github.com/orgs/Example-Org')).toBe(
      normalizeCacheKey('https://api.github.com/orgs/example-org')
    )
  })

  it('maps repos/contributors URLs that differ only in case to the same key', () => {
    expect(
      normalizeCacheKey('https://api.github.com/orgs/Example-Org/repos?per_page=100&page=1&sort=updated')
    ).toBe(
      normalizeCacheKey('https://api.github.com/orgs/example-org/repos?per_page=100&page=1&sort=updated')
    )
    expect(
      normalizeCacheKey('https://api.github.com/repos/Example-Org/Repo-A/contributors?per_page=100&page=1')
    ).toBe(
      normalizeCacheKey('https://api.github.com/repos/example-org/repo-a/contributors?per_page=100&page=1')
    )
  })

  it('trims trailing slashes', () => {
    expect(normalizeCacheKey('https://api.github.com/orgs/Example-Org/')).toBe(
      normalizeCacheKey('https://api.github.com/orgs/example-org')
    )
  })

  it('sorts query parameters deterministically', () => {
    expect(
      normalizeCacheKey('https://api.github.com/orgs/example-org/repos?page=1&per_page=100')
    ).toBe(
      normalizeCacheKey('https://api.github.com/orgs/example-org/repos?per_page=100&page=1')
    )
  })

  it('preserves query value casing', () => {
    expect(
      normalizeCacheKey('https://api.github.com/search/issues?q=author%3AAlice&per_page=100')
    ).not.toBe(
      normalizeCacheKey('https://api.github.com/search/issues?q=author%3Aalice&per_page=100')
    )
  })

  it('returns non-URL input unchanged', () => {
    expect(normalizeCacheKey('not a url')).toBe('not a url')
  })
})

describe('case-insensitive caching', () => {
  it('re-searching an org with different case costs zero extra fetches', async () => {
    installFakeIndexedDB()
    const calls = installCountingFetch({ login: 'Example-Org', public_repos: 1 })

    const first = await fetchOrg('Example-Org', 'pat')
    expect(calls).toHaveLength(1)

    const second = await fetchOrg('example-org', 'pat')
    expect(calls).toHaveLength(1)
    expect(second).toEqual(first)
  })

  it('repeating the identical search costs zero extra fetches', async () => {
    installFakeIndexedDB()
    const calls = installCountingFetch({ login: 'Example-Org', public_repos: 1 })

    await fetchOrg('Example-Org', 'pat')
    await fetchOrg('Example-Org', 'pat')
    expect(calls).toHaveLength(1)
  })

  it('repo page URLs share cache entries across case variants', async () => {
    installFakeIndexedDB()
    const calls = installCountingFetch([{ name: 'repo-a' }])

    await fetchRepos('Example-Org', 1, 'pat')
    expect(calls).toHaveLength(1)

    await fetchRepos('example-org', 1, 'pat')
    expect(calls).toHaveLength(1)
  })

  it('keeps same-named repositories in different organizations in separate cache entries', async () => {
    installFakeIndexedDB()
    const calls = installFetchStub(url => ({
      status: 200,
      body: [{
        login: url.toLowerCase().includes('/repos/alpha/api/') ? 'alice' : 'bob',
      }],
    }))

    expect(await fetchContributors('Alpha', 'api', 'pat')).toEqual([{ login: 'alice' }])
    expect(await fetchContributors('Beta', 'api', 'pat')).toEqual([{ login: 'bob' }])

    expect(await fetchContributors('alpha', 'API', 'pat')).toEqual([{ login: 'alice' }])
    expect(await fetchContributors('beta', 'API', 'pat')).toEqual([{ login: 'bob' }])
    expect(calls).toHaveLength(2)
  })
})

describe('authentication-scoped API caching', () => {
  function installCredentialAwareFetch() {
    return installFetchStub((_url, options) => {
      const authorization = options.headers?.Authorization || ''
      return {
        status: 200,
        body: {
          login: authorization ? authorization.replace('token ', '') : 'anonymous',
          public_repos: 1,
        },
      }
    })
  }

  it('does not reuse an anonymous response after adding a PAT', async () => {
    installFakeIndexedDB()
    const calls = installCredentialAwareFetch()

    expect((await fetchOrg('Example-Org', '')).login).toBe('anonymous')
    expect((await fetchOrg('Example-Org', 'token-a')).login).toBe('token-a')

    expect((await fetchOrg('example-org', '')).login).toBe('anonymous')
    expect((await fetchOrg('example-org', 'token-a')).login).toBe('token-a')
    expect(calls).toHaveLength(2)
  })

  it('does not reuse PAT A data after switching to PAT B', async () => {
    installFakeIndexedDB()
    const calls = installCredentialAwareFetch()

    expect((await fetchOrg('Example-Org', 'token-a')).login).toBe('token-a')
    expect((await fetchOrg('Example-Org', 'token-b')).login).toBe('token-b')
    expect(calls).toHaveLength(2)
    expect(calls.map(call => call.options.headers.Authorization)).toEqual([
      'token token-a',
      'token token-b',
    ])
  })

  it('does not expose PAT data after the token is deleted', async () => {
    installFakeIndexedDB()
    const calls = installCredentialAwareFetch()

    expect((await fetchOrg('Example-Org', 'token-a')).login).toBe('token-a')
    expect((await fetchOrg('Example-Org', '')).login).toBe('anonymous')
    expect(calls).toHaveLength(2)
    expect(calls[1].options.headers.Authorization).toBeUndefined()
  })

  it('never writes the raw PAT into an IndexedDB key', async () => {
    const tables = installFakeIndexedDB()
    installCredentialAwareFetch()
    const token = 'ghp_super-secret-private-token'

    await fetchOrg('Example-Org', token)

    // Wait for the non-blocking cache write.
    await vi.waitFor(() => expect(tables.get('cache').size).toBe(1))
    const keys = [...tables.get('cache').keys()]
    expect(keys[0]).toMatch(/^pat:[a-f0-9]{32}\|https:\/\/api\.github\.com\/orgs\/example-org$/)
    expect(keys[0]).not.toContain(token)
  })
})

describe('pagination coverage', () => {
  it('fetches repositories for a private-only organization with public_repos = 0', async () => {
    installFakeIndexedDB()
    const calls = installFetchStub((_url, options) => ({
      status: 200,
      body: [
        { name: 'private-a', private: true },
        { name: 'private-b', private: true },
      ],
      options,
    }))

    const repos = await fetchRepos('Private-Only-Org', 0, 'private-pat')

    expect(repos.map(repo => repo.name)).toEqual(['private-a', 'private-b'])
    expect(calls).toHaveLength(1)
    expect(calls[0].options.headers.Authorization).toBe('token private-pat')
    expect(calls[0].url).toContain('type=all')
    expect(repos.pagination).toMatchObject({
      truncated: false,
      pagesFetched: 1,
      pageLimit: GITHUB_PAGE_LIMITS.repositories.authenticated,
      maxEntries: GITHUB_PAGE_LIMITS.repositories.authenticated * GITHUB_PAGE_SIZE,
      limitReason: null,
    })
  })

  it('requests the next page at an exact repository page boundary', async () => {
    installFakeIndexedDB()
    const fullPage = Array.from({ length: GITHUB_PAGE_SIZE }, (_, index) => ({ name: `repo-${index}` }))
    const calls = installFetchStub(url => {
      const page = Number(new URL(url).searchParams.get('page'))
      return { status: 200, body: page === 1 ? fullPage : [] }
    })

    const repos = await fetchRepos('Boundary-Org', 0, 'pat')

    expect(repos).toHaveLength(GITHUB_PAGE_SIZE)
    expect(calls).toHaveLength(2)
    expect(calls[1].url).toContain('page=2')
    expect(repos.pagination).toMatchObject({
      truncated: false,
      pagesFetched: 2,
      pageLimit: GITHUB_PAGE_LIMITS.repositories.authenticated,
      limitReason: null,
    })
  })

  it.each([
    ['contributors', () => fetchContributors('Example-Org', 'large-repo', 'pat')],
    ['issues', () => fetchIssues('Example-Org', 'large-repo', 'pat')],
    ['pull requests', () => fetchPulls('Example-Org', 'large-repo', 'pat')],
  ])('explicitly reports the authenticated 1,000-entry %s cap', async (_label, load) => {
    installFakeIndexedDB()
    const fullPage = Array.from({ length: GITHUB_PAGE_SIZE }, (_, index) => ({ id: index }))
    const calls = installCountingFetch(fullPage)

    const items = await load()

    expect(items).toHaveLength(1000)
    expect(calls).toHaveLength(10)
    expect(items.pagination).toEqual({
      truncated: true,
      pagesFetched: 10,
      pageLimit: 10,
      pageSize: 100,
      maxEntries: 1000,
      limitReason: 'PAGE_LIMIT',
    })
  })

  it('proves exhaustion by fetching past an exact contributor page boundary', async () => {
    installFakeIndexedDB()
    const fullPage = Array.from({ length: GITHUB_PAGE_SIZE }, (_, index) => ({ id: index }))
    const calls = installFetchStub(url => {
      const page = Number(new URL(url).searchParams.get('page'))
      return { status: 200, body: page === 1 ? fullPage : [] }
    })

    const contributors = await fetchContributors('Example-Org', 'boundary-repo', 'pat')

    expect(contributors).toHaveLength(GITHUB_PAGE_SIZE)
    expect(calls).toHaveLength(2)
    expect(contributors.pagination).toMatchObject({
      truncated: false,
      pagesFetched: 2,
      pageLimit: GITHUB_PAGE_LIMITS.contributors.authenticated,
      limitReason: null,
    })
  })

  it('marks a full final page as truncated when the anonymous page cap is reached', async () => {
    installFakeIndexedDB()
    const page = Array.from({ length: 100 }, (_, index) => ({ login: `dev-${index}` }))
    const calls = installCountingFetch(page)

    const contributors = await fetchContributors('Example-Org', 'large-repo', '')

    expect(contributors).toHaveLength(100)
    expect(contributors.pagination).toEqual({
      truncated: true,
      pagesFetched: 1,
      pageLimit: 1,
      pageSize: 100,
      maxEntries: 100,
      limitReason: 'PAGE_LIMIT',
    })
    expect(calls).toHaveLength(1)
  })

  it('keeps anonymous truncation separate when authentication changes pagination depth', async () => {
    const tables = installFakeIndexedDB()
    const fullPage = Array.from({ length: GITHUB_PAGE_SIZE }, (_, index) => ({
      login: `dev-${index}`,
    }))
    const calls = installCountingFetch(fullPage)

    const anonymous = await fetchContributors('Example-Org', 'large-repo', '')
    expect(anonymous).toHaveLength(100)
    expect(anonymous.pagination).toMatchObject({
      truncated: true,
      pagesFetched: 1,
      pageLimit: GITHUB_PAGE_LIMITS.contributors.anonymous,
      maxEntries: 100,
    })

    const authenticated = await fetchContributors('Example-Org', 'large-repo', 'token-a')
    expect(authenticated).toHaveLength(1000)
    expect(authenticated.pagination).toMatchObject({
      truncated: true,
      pagesFetched: 10,
      pageLimit: GITHUB_PAGE_LIMITS.contributors.authenticated,
      maxEntries: 1000,
    })

    await vi.waitFor(() => expect(tables.get('cache').size).toBe(11))

    const anonymousAgain = await fetchContributors('example-org', 'LARGE-REPO', '')
    const authenticatedAgain = await fetchContributors('example-org', 'LARGE-REPO', 'token-a')

    expect(anonymousAgain.pagination).toEqual(anonymous.pagination)
    expect(authenticatedAgain.pagination).toEqual(authenticated.pagination)
    expect(calls).toHaveLength(11)
    expect(calls[0].options.headers.Authorization).toBeUndefined()
    expect(calls.slice(1).every(call =>
      call.options.headers.Authorization === 'token token-a'
    )).toBe(true)
  })

  it('marks a short page as fully exhausted', async () => {
    installFakeIndexedDB()
    installCountingFetch([{ login: 'dev-1' }])

    const contributors = await fetchContributors('Example-Org', 'small-repo', '')

    expect(contributors.pagination).toEqual({
      truncated: false,
      pagesFetched: 1,
      pageLimit: 1,
      pageSize: 100,
      maxEntries: 100,
      limitReason: null,
    })
  })
})

describe('empty-repository responses', () => {
  for (const status of [204, 409]) {
    it(`caches contributors ${status} (empty repo) so repeats cost nothing`, async () => {
      installFakeIndexedDB()
      const calls = installFetchStub(() => ({ status, body: null }))

      const first = await fetchContributors('Example-Org', 'empty-repo', 'pat')
      expect(first).toEqual([])
      expect(calls).toHaveLength(1)

      const second = await fetchContributors('Example-Org', 'empty-repo', 'pat')
      expect(second).toEqual([])
      expect(calls).toHaveLength(1)
    })
  }

  it('still throws RATE_LIMIT (403) and NOT_FOUND (404)', async () => {
    installFakeIndexedDB()
    installFetchStub(url =>
      url.includes('/orgs/missing-org')
        ? { status: 404, body: null }
        : { status: 403, body: null }
    )

    await expect(fetchOrg('missing-org', 'pat')).rejects.toThrow('NOT_FOUND')
    await expect(fetchContributors('Example-Org', 'repo-a', 'pat')).rejects.toThrow('RATE_LIMIT')
  })

  it('throws RATE_LIMIT on HTTP 429', async () => {
    installFakeIndexedDB()
    vi.stubGlobal('fetch', async () => ({
      status: 429,
      ok: false,
      headers: { get: () => null },
      json: async () => ({ message: 'Too Many Requests' })
    }))

    await expect(fetchOrg('test-org', 'pat')).rejects.toThrow('RATE_LIMIT')
  })

  it('throws RATE_LIMIT on HTTP 403 with remaining 0 or secondary rate limit message', async () => {
    installFakeIndexedDB()
    vi.stubGlobal('fetch', async () => ({
      status: 403,
      ok: false,
      headers: {
        get: (h) => (h === 'x-ratelimit-remaining' ? '0' : null)
      },
      json: async () => ({ message: 'API rate limit exceeded' })
    }))

    await expect(fetchOrg('test-org', 'pat')).rejects.toThrow('RATE_LIMIT')
  })

  it('throws HTTP_403 on HTTP 403 when not rate-limited (e.g. authorization error)', async () => {
    installFakeIndexedDB()
    vi.stubGlobal('fetch', async () => ({
      status: 403,
      ok: false,
      headers: {
        get: (h) => (h === 'x-ratelimit-remaining' ? '4999' : null)
      },
      json: async () => ({ message: 'Resource not accessible by integration' })
    }))

    await expect(fetchOrg('test-org', 'pat')).rejects.toThrow('HTTP_403')
  })
})
