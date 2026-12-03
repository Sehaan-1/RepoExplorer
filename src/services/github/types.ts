/**
 * Typed domain models for GitHub data.
 *
 * These are the only shapes the rest of the application consumes. GraphQL and
 * REST transports both map their responses into these types so callers never
 * see transport-specific payloads (and never an implicit `any`).
 */

export const GITHUB_PAGE_SIZE = 100

export const GITHUB_PAGE_LIMITS = Object.freeze({
  repositories: Object.freeze({ anonymous: 5, authenticated: 100 }),
  contributors: Object.freeze({ anonymous: 1, authenticated: 10 }),
  issues: Object.freeze({ anonymous: 1, authenticated: 10 }),
  pulls: Object.freeze({ anonymous: 1, authenticated: 10 }),
})

export type GitHubResource = keyof typeof GITHUB_PAGE_LIMITS

export type PaginationLimitReason = 'PAGE_LIMIT' | null

export interface PaginationMeta {
  truncated: boolean
  pagesFetched: number
  pageLimit: number
  pageSize: number
  maxEntries: number
  limitReason: PaginationLimitReason
}

/** Arrays keep pagination metadata non-enumerable, like the legacy client. */
export type Paginated<T> = T[] & { readonly pagination: PaginationMeta }

export interface RateLimitSnapshot {
  /** Maximum requests/points available in the current window. */
  limit: number
  /** Requests/points remaining in the current window. */
  remaining: number
  /** Requests/points used in the current window. */
  used: number
  /** UTC epoch seconds when the window resets. */
  reset: number
  /** GraphQL point cost of the operation, when known. */
  cost?: number
  /** Authentication partition this quota belongs to. */
  authScope: string
  /** Which GitHub API produced the snapshot. */
  source: 'graphql' | 'rest'
}

export type OrgDataErrorCode =
  | 'RATE_LIMIT'
  | 'NOT_FOUND'
  | 'HTTP_401'
  | 'HTTP_403'
  | 'HTTP_404'
  | 'HTTP_ERROR'
  | 'GRAPHQL_ERROR'
  | 'NETWORK_ERROR'
  | 'UNKNOWN_ERROR'

/**
 * Explicit, typed error state for the data layer.
 *
 * `message` intentionally matches the legacy error codes (`RATE_LIMIT`,
 * `NOT_FOUND`, `HTTP_403`, ...) so existing UI and coverage code keeps working.
 */
export class OrgDataError extends Error {
  readonly code: OrgDataErrorCode
  readonly status: number | null
  readonly rateLimit: RateLimitSnapshot | null
  readonly retryAfterMs: number | null
  override readonly cause: unknown

  constructor(
    code: OrgDataErrorCode,
    options: {
      status?: number | null
      rateLimit?: RateLimitSnapshot | null
      retryAfterMs?: number | null
      cause?: unknown
    } = {}
  ) {
    super(code)
    this.name = 'OrgDataError'
    this.code = code
    this.status = options.status ?? null
    this.rateLimit = options.rateLimit ?? null
    this.retryAfterMs = options.retryAfterMs ?? null
    this.cause = options.cause
  }

  get isRateLimited(): boolean {
    return this.code === 'RATE_LIMIT'
  }
}

export interface GitHubUser {
  login: string
  id: number | null
  avatar_url: string
  html_url: string
  name?: string | null
}

export interface GitHubOrganization {
  login: string
  id: number | null
  name: string | null
  description: string | null
  avatar_url: string
  html_url: string
  url: string
  blog: string | null
  location: string | null
  email: string | null
  public_repos: number
  total_private_repos?: number
  owned_private_repos?: number
  type: string
  created_at: string | null
}

export interface GitHubLicense {
  key: string
  name: string
  spdx_id: string | null
  url: string | null
}

export interface GitHubRepository {
  id: number | string
  name: string
  full_name: string
  description: string | null
  html_url: string
  url: string
  homepage: string | null
  private: boolean
  fork: boolean
  archived: boolean
  visibility: string
  default_branch: string | null
  language: string | null
  license: GitHubLicense | null
  stargazers_count: number
  forks_count: number
  watchers_count: number
  open_issues_count: number
  created_at: string
  updated_at: string
  pushed_at: string | null
  topics: string[]
}

export interface GitHubContributor {
  login: string
  id: number | null
  avatar_url: string
  html_url: string
  contributions: number
  type: string
}

export interface GitHubIssueLabel {
  name: string
}

export interface GitHubIssuePullRequestLink {
  url: string
  html_url: string
  merged_at: string | null
}

export interface GitHubIssue {
  id: number
  number: number
  title: string
  state: 'open' | 'closed'
  html_url: string
  url: string
  created_at: string
  updated_at: string
  closed_at: string | null
  user: GitHubUser | null
  labels: GitHubIssueLabel[]
  comments: number
  pull_request?: GitHubIssuePullRequestLink
  repository_url?: string
}

export interface GitHubPullRequest {
  id: number
  number: number
  title: string
  state: 'open' | 'closed'
  html_url: string
  url: string
  created_at: string
  updated_at: string
  closed_at: string | null
  merged_at: string | null
  user: GitHubUser | null
  base: {
    ref: string
    repo: { full_name: string } | null
  }
  head: {
    ref: string
  }
  draft: boolean
  additions: number
  deletions: number
  changed_files: number
  comments: number
  review_decision: string | null
}

export interface GitHubRateLimitResponse {
  limit: number
  remaining: number
  used: number
  reset: number
}

export type RepositoryList = Paginated<GitHubRepository>
export type ContributorList = Paginated<GitHubContributor>
export type IssueList = Paginated<GitHubIssue>
export type PullRequestList = Paginated<GitHubPullRequest>

export function createPaginationMeta(
  init: Partial<PaginationMeta> = {}
): PaginationMeta {
  return {
    truncated: init.truncated ?? false,
    pagesFetched: init.pagesFetched ?? 0,
    pageLimit: init.pageLimit ?? 0,
    pageSize: init.pageSize ?? GITHUB_PAGE_SIZE,
    maxEntries: init.maxEntries ?? 0,
    limitReason: init.limitReason ?? null,
  }
}

/** Attach pagination metadata without changing array equality semantics. */
export function withPagination<T>(
  items: T[],
  pagination: PaginationMeta
): Paginated<T> {
  Object.defineProperty(items, 'pagination', {
    value: pagination,
    enumerable: false,
    configurable: true,
  })
  return items as Paginated<T>
}

export function pageLimitFor(resource: GitHubResource, pat: string): number {
  const limits = GITHUB_PAGE_LIMITS[resource]
  return pat ? limits.authenticated : limits.anonymous
}
