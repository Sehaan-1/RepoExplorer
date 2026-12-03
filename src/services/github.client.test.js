import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { OrgDataClient } from './github/client'
import { cacheClear } from './github'

const rateLimit = { limit: 5000, remaining: 4999, used: 1, resetAt: '2030-01-01T00:00:00Z', cost: 1 }
const org = login => ({ login, name: login, description: null, avatarUrl: 'https://example.com/a', url: `https://github.com/${login}`, websiteUrl: null, location: null, email: null, isVerified: false, createdAt: '2020-01-01T00:00:00Z', databaseId: 1, publicRepositories: { totalCount: 1 }, repositories: { totalCount: 1 } })
const repo = name => ({ id: 'node1', databaseId: 1, name, nameWithOwner: `alpha/${name}`, description: null, url: `https://github.com/alpha/${name}`, homepageUrl: null, isPrivate: false, isFork: false, isArchived: false, stargazerCount: 5, forkCount: 1, watchers: { totalCount: 3 }, issues: { totalCount: 2 }, pullRequests: { totalCount: 1 }, primaryLanguage: { name: 'TypeScript' }, licenseInfo: null, createdAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z', pushedAt: null, visibility: 'PUBLIC', defaultBranchRef: { name: 'main' } })
const response = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } })

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()))
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('OrgDataClient', () => {
  it('uses GraphQL for PATs and returns cached organizations immediately after switching', async () => {
    const fetch = vi.fn(async (_url, options) => {
      const { variables, query } = JSON.parse(options.body)
      expect(query).toContain('query OrgMetadata')
      expect(new Headers(options.headers).get('authorization')).toBe('Bearer token-a')
      return response({ data: { organization: org(variables.login), rateLimit } })
    })
    vi.stubGlobal('fetch', fetch)
    const client = new OrgDataClient('token-a')
    expect((await client.fetchOrg('alpha')).login).toBe('alpha')
    expect((await client.fetchOrg('beta')).login).toBe('beta')
    expect((await client.fetchOrg('ALPHA')).login).toBe('alpha')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('uses anonymous REST without an authorization header', async () => {
    const fetch = vi.fn(async (_url, options) => {
      expect(options.headers.Authorization).toBeUndefined()
      return response({ login: 'alpha', public_repos: 1 })
    })
    vi.stubGlobal('fetch', fetch)
    const client = new OrgDataClient()
    expect((await client.fetchOrg('alpha')).login).toBe('alpha')
    expect((await client.fetchOrg('ALPHA')).login).toBe('alpha')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][0]).toContain('/orgs/alpha')
  })

  it('does not share cached private data across token scopes or anonymous users', async () => {
    const fetch = vi.fn(async (url, options) => {
      if (String(url).endsWith('/graphql')) {
        const token = (new Headers(options.headers).get('authorization')).replace('Bearer ', '')
        return response({ data: { organization: org(token), rateLimit } })
      }
      return response({ login: 'public', public_repos: 0 })
    })
    vi.stubGlobal('fetch', fetch)
    expect((await new OrgDataClient('a').fetchOrg('alpha')).login).toBe('a')
    expect((await new OrgDataClient('b').fetchOrg('alpha')).login).toBe('b')
    expect((await new OrgDataClient('').fetchOrg('alpha')).login).toBe('public')
    expect((await new OrgDataClient('a').fetchOrg('alpha')).login).toBe('a')
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('preserves GraphQL cursor pagination and cached pagination metadata', async () => {
    const fetch = vi.fn(async (_url, options) => {
      const { variables } = JSON.parse(options.body)
      const first = !variables.after
      return response({ data: { organization: { repositories: { totalCount: 2, nodes: [repo(first ? 'one' : 'two')], pageInfo: { hasNextPage: first, endCursor: first ? 'next' : null } } }, rateLimit } })
    })
    vi.stubGlobal('fetch', fetch)
    const client = new OrgDataClient('a')
    const first = await client.fetchRepos('alpha')
    expect(first.map(r => r.name)).toEqual(['one', 'two'])
    expect(first[0]).toMatchObject({ language: 'TypeScript', watchers_count: 3, open_issues_count: 3 })
    expect(first.pagination).toMatchObject({ pagesFetched: 2, truncated: false })
    const again = await client.fetchRepos('ALPHA')
    expect(again.pagination).toEqual(first.pagination)
    expect(Object.keys(again)).not.toContain('pagination')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('returns stale data without waiting for revalidation, then uses the refreshed value', async () => {
    let release
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ data: { organization: org('old'), rateLimit } }))
      .mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
    vi.stubGlobal('fetch', fetch)
    const client = new OrgDataClient('a')
    await client.fetchOrg('alpha')
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 3600001)
    expect((await client.fetchOrg('alpha')).login).toBe('old')
    expect(fetch).toHaveBeenCalledTimes(2)
    release(response({ data: { organization: org('new'), rateLimit } }))
    await vi.waitFor(async () => expect((await client.fetchOrg('alpha')).login).toBe('new'))
  })

  it('reports GraphQL HTTP-200 rate limit errors as explicit RATE_LIMIT states', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response({ errors: [{ message: 'API rate limit exceeded' }] })))
    await expect(new OrgDataClient('a').fetchOrg('alpha')).rejects.toMatchObject({ name: 'OrgDataError', code: 'RATE_LIMIT', message: 'RATE_LIMIT' })
  })

  it('clears GraphQL cache with the shared clear operation', async () => {
    const fetch = vi.fn(async () => response({ data: { organization: org('alpha'), rateLimit } }))
    vi.stubGlobal('fetch', fetch)
    const client = new OrgDataClient('a')
    await client.fetchOrg('alpha')
    expect(await cacheClear()).toBe(true)
    await client.fetchOrg('alpha')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('combines GraphQL issues and PRs in the existing timeline shape', async () => {
    const author = { login: 'alice', avatarUrl: 'https://example.com/a', url: 'https://github.com/alice' }
    const common = { databaseId: 10, number: 10, title: 'test', url: 'https://github.com/alpha/r/issues/10', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-02T00:00:00Z', closedAt: null, author, comments: { totalCount: 1 } }
    const fetch = vi.fn(async (_url, options) => {
      const { query } = JSON.parse(options.body)
      const pageInfo = { hasNextPage: false, endCursor: null }
      if (query.includes('query RepoIssues')) return response({ data: { repository: { issues: { totalCount: 1, pageInfo, nodes: [{ ...common, state: 'OPEN', labels: { nodes: [{ name: 'bug' }] } }] } }, rateLimit } })
      return response({ data: { repository: { pullRequests: { totalCount: 1, pageInfo, nodes: [{ ...common, number: 11, state: 'MERGED', mergedAt: '2024-01-03T00:00:00Z', merged: true, isDraft: false, additions: 1, deletions: 2, changedFiles: 1, baseRefName: 'main', headRefName: 'fix', baseRepository: { nameWithOwner: 'alpha/r' }, reviewDecision: null }] } }, rateLimit } })
    })
    vi.stubGlobal('fetch', fetch)
    const client = new OrgDataClient('a')
    const issues = await client.fetchIssues('alpha', 'r')
    expect(issues).toHaveLength(2)
    expect(issues.find(i => i.number === 10)).toMatchObject({ state: 'open', labels: [{ name: 'bug' }], user: { login: 'alice' } })
    expect(issues.find(i => i.number === 11)).toMatchObject({ state: 'closed', pull_request: { merged_at: '2024-01-03T00:00:00Z' } })
    expect(issues.pagination.truncated).toBe(false)
    const pulls = await client.fetchPulls('alpha', 'r')
    expect(pulls[0]).toMatchObject({ merged_at: '2024-01-03T00:00:00Z', base: { repo: { full_name: 'alpha/r' } } })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('distinguishes permission failures from secondary rate limits', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ message: 'Resource not accessible' }, 403))
      .mockResolvedValueOnce(response({ message: 'Try again later' }, 403, { 'retry-after': '60' })))
    const client = new OrgDataClient('a')
    await expect(client.fetchOrg('alpha')).rejects.toMatchObject({ code: 'HTTP_403' })
    await expect(client.fetchOrg('alpha')).rejects.toMatchObject({ code: 'RATE_LIMIT', retryAfterMs: 60000 })
  })

  it('does not repopulate the cache from a request that finishes after Clear All', async () => {
    let release
    const fetch = vi.fn().mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
      .mockResolvedValueOnce(response({ data: { organization: org('new'), rateLimit } }))
    vi.stubGlobal('fetch', fetch)
    const client = new OrgDataClient('a')
    const first = client.fetchOrg('alpha')
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    await cacheClear()
    release(response({ data: { organization: org('old'), rateLimit } }))
    expect((await first).login).toBe('old')
    expect((await client.fetchOrg('alpha')).login).toBe('new')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('returns stale anonymous REST data while refreshing in the background', async () => {
    let release
    const fetch = vi.fn().mockResolvedValueOnce(response({ login: 'old', public_repos: 1 }))
      .mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
    vi.stubGlobal('fetch', fetch)
    const client = new OrgDataClient()
    await client.fetchOrg('alpha')
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3600001)
    expect((await client.fetchOrg('alpha')).login).toBe('old')
    release(response({ login: 'new', public_repos: 1 }))
    await vi.waitFor(async () => expect((await client.fetchOrg('alpha')).login).toBe('new'))
    expect(fetch).toHaveBeenCalledTimes(2)
  })


  it('recognizes exhausted GraphQL rate limits even when only the remaining header is present', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response({ message: 'Forbidden' }, 403, { 'x-ratelimit-remaining': '0' })))
    await expect(new OrgDataClient('a').fetchOrg('alpha')).rejects.toMatchObject({ code: 'RATE_LIMIT' })
  })

  it('keeps stale data and emits a scoped error when background revalidation fails', async () => {
    const errors = vi.fn()
    window.addEventListener('org-data-error', errors)
    try {
      const fetch = vi.fn().mockResolvedValueOnce(response({ data: { organization: org('old'), rateLimit } }))
        .mockResolvedValueOnce(response({ errors: [{ message: 'API rate limit exceeded' }] }))
      vi.stubGlobal('fetch', fetch)
      const client = new OrgDataClient('a')
      await client.fetchOrg('alpha')
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3600001)
      expect((await client.fetchOrg('alpha')).login).toBe('old')
      await vi.waitFor(() => expect(errors).toHaveBeenCalled())
      expect(errors.mock.calls[0][0].detail.error.code).toBe('RATE_LIMIT')
      expect(errors.mock.calls[0][0].detail.authScope).toMatch(/^pat:[a-f0-9]{32}$/)
    } finally { window.removeEventListener('org-data-error', errors) }
  })

})
