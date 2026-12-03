import { authScope } from '../authScope'
import * as rest from './rest.js'
import { staleWhileRevalidate } from './cache'
import { GitHubGraphqlClient, GraphqlRequestError, isGraphqlRateLimited } from './graphqlClient'
import type { GraphqlRateLimit, GraphqlResponse } from './graphqlClient'
import type { OrgRepositoriesQuery, RepoIssuesQuery, RepoPullRequestsQuery } from './graphql/generated/sdk'
import {
  GITHUB_PAGE_SIZE, GITHUB_PAGE_LIMITS, OrgDataError, withPagination,
} from './types'
import type {
  GitHubOrganization, GitHubRepository, GitHubContributor, GitHubIssue,
  GitHubPullRequest, GitHubRateLimitResponse, Paginated, PaginationMeta,
  RateLimitSnapshot,
} from './types'

// The REST contributors endpoint computes exact repository-wide commit totals;
// GraphQL's bounded commit history cannot faithfully replace it.
interface StoredList<T> { items: T[]; pagination: PaginationMeta }
type ReposConnection = NonNullable<OrgRepositoriesQuery['organization']>['repositories']
type IssuesConnection = NonNullable<RepoIssuesQuery['repository']>['issues']
type PullsConnection = NonNullable<RepoPullRequestsQuery['repository']>['pullRequests']
type RepoNode = NonNullable<NonNullable<ReposConnection['nodes']>[number]>
type IssueNode = NonNullable<NonNullable<IssuesConnection['nodes']>[number]>
type PullNode = NonNullable<NonNullable<PullsConnection['nodes']>[number]>
type Connection<T> = { nodes: Array<T | null> | null; pageInfo: { hasNextPage: boolean; endCursor: string | null } }

function snapshot(rate: GraphqlRateLimit | null, token: string): RateLimitSnapshot | null {
  if (!rate) return null
  return { limit: rate.limit, remaining: rate.remaining, used: rate.used, reset: Math.floor(Date.parse(rate.resetAt) / 1000), cost: rate.cost, authScope: authScope(token), source: 'graphql' }
}
function publish(rate: GraphqlRateLimit | null, token: string): void {
  const detail = snapshot(rate, token)
  if (detail && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('rate-limit-update', { detail }))
}
function reportError(error: unknown, token: string): OrgDataError {
  if (error instanceof OrgDataError) return error
  if (error instanceof GraphqlRequestError) {
    const rateLimit = snapshot(error.rateLimit, token)
    publish(error.rateLimit, token)
    const code = isGraphqlRateLimited(error) ? 'RATE_LIMIT' : (error.status === 404 || /could not resolve to (an? )?(organization|repository)/i.test(error.message)) ? 'NOT_FOUND' : error.status === 403 ? 'HTTP_403' : error.status === 401 ? 'HTTP_401' : error.status === 0 ? 'NETWORK_ERROR' : 'GRAPHQL_ERROR'
    return new OrgDataError(code, { status: error.status, rateLimit, retryAfterMs: error.retryAfterMs, cause: error })
  }
  const message = error instanceof Error ? error.message : ''
  const code = message === 'RATE_LIMIT' || message === 'NOT_FOUND' || message === 'HTTP_403' || message === 'HTTP_401' ? message : message.startsWith('HTTP_') ? 'HTTP_ERROR' : 'NETWORK_ERROR'
  return new OrgDataError(code, { cause: error })
}
function mapRepo(n: RepoNode): GitHubRepository {
  return { id: n.databaseId ?? n.id, name: n.name, full_name: n.nameWithOwner, description: n.description, html_url: n.url, url: n.url, homepage: n.homepageUrl, private: n.isPrivate, fork: n.isFork, archived: n.isArchived, visibility: n.visibility.toLowerCase(), default_branch: n.defaultBranchRef?.name ?? null, language: n.primaryLanguage?.name ?? null, license: n.licenseInfo ? { key: n.licenseInfo.key, name: n.licenseInfo.name, spdx_id: n.licenseInfo.spdxId, url: n.licenseInfo.url } : null, stargazers_count: n.stargazerCount, forks_count: n.forkCount, watchers_count: n.watchers.totalCount, open_issues_count: n.issues.totalCount + n.pullRequests.totalCount, created_at: n.createdAt, updated_at: n.updatedAt, pushed_at: n.pushedAt, topics: [] }
}
function author(a: IssueNode['author']) {
  return a ? { login: a.login, id: null, avatar_url: a.avatarUrl, html_url: a.url } : null
}
function mapIssue(n: IssueNode, owner: string, repo: string): GitHubIssue {
  return { id: n.databaseId ?? n.number, number: n.number, title: n.title, state: n.state === 'OPEN' ? 'open' : 'closed', html_url: n.url, url: n.url, created_at: n.createdAt, updated_at: n.updatedAt, closed_at: n.closedAt, user: author(n.author), labels: (n.labels?.nodes ?? []).filter((v): v is NonNullable<typeof v> => v !== null), comments: n.comments.totalCount, repository_url: `https://api.github.com/repos/${owner}/${repo}` }
}
function mapPull(n: PullNode): GitHubPullRequest {
  return { id: n.databaseId ?? n.number, number: n.number, title: n.title, state: n.state === 'OPEN' ? 'open' : 'closed', html_url: n.url, url: n.url, created_at: n.createdAt, updated_at: n.updatedAt, closed_at: n.closedAt, merged_at: n.mergedAt, user: author(n.author), base: { ref: n.baseRefName, repo: n.baseRepository ? { full_name: n.baseRepository.nameWithOwner } : null }, head: { ref: n.headRefName }, draft: n.isDraft, additions: n.additions, deletions: n.deletions, changed_files: n.changedFiles, comments: n.comments.totalCount, review_decision: n.reviewDecision }
}

/** Single typed entry point for authenticated GraphQL and public REST data. */
export class OrgDataClient {
  private readonly graphql: GitHubGraphqlClient
  constructor(private readonly token = '') { this.graphql = new GitHubGraphqlClient(token) }

  private async guarded<T>(fn: () => Promise<T>): Promise<T> {
    try { return await fn() } catch (error) { throw reportError(error, this.token) }
  }
  private cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    return staleWhileRevalidate({ key, pat: this.token, revalidate: async () => {
      try { return await this.guarded(load) } catch (error) {
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('org-data-error', { detail: { authScope: authScope(this.token), error } }))
        throw error
      }
    } })
  }
  private async pages<T, U>(limit: number, request: (after: string | null) => Promise<Connection<T>>, map: (node: T) => U): Promise<StoredList<U>> {
    const items: U[] = []
    let after: string | null = null
    let hasNext = false
    let pagesFetched = 0
    do {
      const result = await request(after)
      pagesFetched++
      for (const n of result.nodes ?? []) if (n !== null) items.push(map(n))
      hasNext = result.pageInfo.hasNextPage
      after = result.pageInfo.endCursor
      if (hasNext && !after) throw new OrgDataError('GRAPHQL_ERROR')
    } while (hasNext && pagesFetched < limit)
    return { items, pagination: { truncated: hasNext, pagesFetched, pageLimit: limit, pageSize: GITHUB_PAGE_SIZE, maxEntries: limit * GITHUB_PAGE_SIZE, limitReason: hasNext ? 'PAGE_LIMIT' : null } }
  }
  private unwrap<T>(result: GraphqlResponse<T & { rateLimit: GraphqlRateLimit | null }>): T {
    publish(result.data.rateLimit ?? result.rateLimit, this.token)
    return result.data
  }
  async fetchOrg(org: string): Promise<GitHubOrganization> {
    if (!this.token) return this.guarded(async () => await rest.fetchOrg(org, '') as GitHubOrganization)
    return this.cached(`https://api.github.com/graphql/org/${encodeURIComponent(org)}`, async () => {
      const data = this.unwrap(await this.graphql.orgMetadata({ login: org }))
      const n = data.organization
      if (!n) throw new OrgDataError('NOT_FOUND')
      return { login: n.login, id: n.databaseId, name: n.name, description: n.description, avatar_url: n.avatarUrl, html_url: n.url, url: n.url, blog: n.websiteUrl, location: n.location, email: n.email, public_repos: n.publicRepositories.totalCount, type: 'Organization', created_at: n.createdAt }
    })
  }
  async fetchRepos(org: string, publicRepoCount = 0): Promise<Paginated<GitHubRepository>> {
    if (!this.token) return this.guarded(async () => await rest.fetchRepos(org, publicRepoCount, '') as Paginated<GitHubRepository>)
    const list = await this.cached(`https://api.github.com/graphql/org/${encodeURIComponent(org)}/repos`, () => this.pages(GITHUB_PAGE_LIMITS.repositories.authenticated, async after => {
      const data = this.unwrap(await this.graphql.orgRepositories({ login: org, first: GITHUB_PAGE_SIZE, after }))
      if (!data.organization) throw new OrgDataError('NOT_FOUND')
      return data.organization.repositories
    }, mapRepo))
    return withPagination(list.items, list.pagination)
  }
  async fetchContributors(org: string, repo: string): Promise<Paginated<GitHubContributor>> {
    return this.guarded(async () => await rest.fetchContributors(org, repo, this.token) as Paginated<GitHubContributor>)
  }
  private async graphqlPulls(org: string, repo: string): Promise<StoredList<GitHubPullRequest>> {
    return this.cached(`https://api.github.com/graphql/repos/${encodeURIComponent(org)}/${encodeURIComponent(repo)}/pulls`, () => this.pages(GITHUB_PAGE_LIMITS.pulls.authenticated, async after => {
      const data = this.unwrap(await this.graphql.repoPullRequests({ owner: org, name: repo, first: GITHUB_PAGE_SIZE, after }))
      if (!data.repository) throw new OrgDataError('NOT_FOUND')
      return data.repository.pullRequests
    }, mapPull))
  }
  async fetchPulls(org: string, repo: string): Promise<Paginated<GitHubPullRequest>> {
    if (!this.token) return this.guarded(async () => await rest.fetchPulls(org, repo, '') as Paginated<GitHubPullRequest>)
    const list = await this.graphqlPulls(org, repo)
    return withPagination(list.items, list.pagination)
  }
  async fetchIssues(org: string, repo: string): Promise<Paginated<GitHubIssue>> {
    if (!this.token) return this.guarded(async () => await rest.fetchIssues(org, repo, '') as Paginated<GitHubIssue>)
    const list = await this.cached(`https://api.github.com/graphql/repos/${encodeURIComponent(org)}/${encodeURIComponent(repo)}/issues`, async () => {
      const [issues, pulls] = await Promise.all([
        this.pages(GITHUB_PAGE_LIMITS.issues.authenticated, async after => {
          const data = this.unwrap(await this.graphql.repoIssues({ owner: org, name: repo, first: GITHUB_PAGE_SIZE, after }))
          if (!data.repository) throw new OrgDataError('NOT_FOUND')
          return data.repository.issues
        }, n => mapIssue(n, org, repo)),
        this.graphqlPulls(org, repo),
      ])
      const prIssues: GitHubIssue[] = pulls.items.map(p => ({ id: p.id, number: p.number, title: p.title, state: p.state, html_url: p.html_url, url: p.url, created_at: p.created_at, updated_at: p.updated_at, closed_at: p.closed_at, user: p.user, labels: [], comments: p.comments, repository_url: `https://api.github.com/repos/${org}/${repo}`, pull_request: { url: p.url, html_url: p.html_url, merged_at: p.merged_at } }))
      const all = [...issues.items, ...prIssues].sort((a, b) => b.created_at.localeCompare(a.created_at))
      const truncated = issues.pagination.truncated || pulls.pagination.truncated || all.length > issues.pagination.maxEntries
      return { items: all.slice(0, issues.pagination.maxEntries), pagination: { ...issues.pagination, truncated, limitReason: truncated ? 'PAGE_LIMIT' as const : null } }
    })
    return withPagination(list.items, list.pagination)
  }
  async fetchRateLimit(): Promise<GitHubRateLimitResponse | null> {
    if (!this.token) return this.guarded(async () => await rest.fetchRateLimit('') as GitHubRateLimitResponse | null)
    return this.guarded(async () => {
      const data = this.unwrap(await this.graphql.viewerRateLimit())
      const rate = data.rateLimit
      return rate ? { limit: rate.limit, remaining: rate.remaining, used: rate.used, reset: Math.floor(Date.parse(rate.resetAt) / 1000) } : null
    }).catch(error => {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('org-data-error', { detail: { authScope: authScope(this.token), error } }))
      return null
    })
  }
}
