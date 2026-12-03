import { GraphQLClient } from 'graphql-request'
import { print } from 'graphql'
import {
  OrgMetadataDocument,
  OrgRepositoriesDocument,
  RepoIssuesDocument,
  RepoPullRequestsDocument,
  ViewerRateLimitDocument,
  type OrgMetadataQuery,
  type OrgMetadataQueryVariables,
  type OrgRepositoriesQuery,
  type OrgRepositoriesQueryVariables,
  type RepoIssuesQuery,
  type RepoIssuesQueryVariables,
  type RepoPullRequestsQuery,
  type RepoPullRequestsQueryVariables,
  type ViewerRateLimitQuery,
  type ViewerRateLimitQueryVariables,
} from './graphql/generated/sdk'
import type { TypedDocumentNode } from '@graphql-typed-document-node/core'

export const GITHUB_GRAPHQL_ENDPOINT = 'https://api.github.com/graphql'

export interface GraphqlRateLimit {
  limit: number
  remaining: number
  used: number
  resetAt: string
  cost: number
}

/** A GraphQL response plus the HTTP metadata needed for rate-limit reporting. */
export interface GraphqlResponse<T> {
  data: T
  rateLimit: GraphqlRateLimit | null
  headers: Headers
  status: number
}

export class GraphqlRequestError extends Error {
  readonly status: number
  readonly rateLimit: GraphqlRateLimit | null
  readonly retryAfterMs: number | null
  readonly errors: readonly unknown[]
  readonly rateLimited: boolean

  constructor(
    message: string,
    options: {
      status: number
      rateLimit?: GraphqlRateLimit | null
      retryAfterMs?: number | null
      errors?: readonly unknown[]
      rateLimited?: boolean
      cause?: unknown
    }
  ) {
    super(message)
    this.name = 'GraphqlRequestError'
    this.status = options.status
    this.rateLimit = options.rateLimit ?? null
    this.retryAfterMs = options.retryAfterMs ?? null
    this.errors = options.errors ?? []
    this.rateLimited = options.rateLimited ?? false
    if (options.cause !== undefined) this.cause = options.cause
  }
}

export function rateLimitFromHeaders(headers: Headers): GraphqlRateLimit | null {
  if (!headers.has('x-ratelimit-limit') || !headers.has('x-ratelimit-remaining') || !headers.has('x-ratelimit-reset')) return null
  const limit = Number(headers.get('x-ratelimit-limit'))
  const remaining = Number(headers.get('x-ratelimit-remaining'))
  const usedHeader = headers.get('x-ratelimit-used')
  const used = usedHeader === null ? NaN : Number(usedHeader)
  const reset = Number(headers.get('x-ratelimit-reset'))
  if (!Number.isFinite(limit) || !Number.isFinite(remaining) || !Number.isFinite(reset)) {
    return null
  }
  return {
    limit,
    remaining,
    used: Number.isFinite(used) ? used : Math.max(0, limit - remaining),
    resetAt: new Date(reset * 1000).toISOString(),
    cost: 0,
  }
}

function retryAfterFromHeaders(headers: Headers): number | null {
  const raw = headers.get('retry-after')
  if (!raw) return null
  const seconds = Number(raw)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const date = Date.parse(raw)
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null
}

function isRateLimitedStatus(status: number, headers: Headers, message: string): boolean {
  if (status === 429) return true
  if (status !== 403) return false
  if (headers.get('x-ratelimit-remaining') === '0') return true
  if (headers.get('retry-after')) return true
  const normalized = message.toLowerCase()
  return (
    normalized.includes('rate limit') ||
    normalized.includes('secondary rate') ||
    normalized.includes('abuse detection')
  )
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Typed transport over `graphql-request`.
 *
 * Every operation is a codegen-generated `TypedDocumentNode`, so the request
 * variables and response data are fully checked. HTTP metadata is captured via
 * response middleware so callers can surface rate-limit state without parsing
 * untyped payloads.
 */
export class GitHubGraphqlClient {
  constructor(private readonly token: string) {}

  private async request<TData, TVariables extends object>(
    document: TypedDocumentNode<TData, TVariables>,
    variables: TVariables,
    signal?: AbortSignal
  ): Promise<GraphqlResponse<TData>> {
    let headers = new Headers()
    let status = 0

    const client = new GraphQLClient(GITHUB_GRAPHQL_ENDPOINT, {
      signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      responseMiddleware: response => {
        if (response instanceof Error) return
        headers = response.headers
        status = response.status
      },
    })

    try {
      const result = await client.rawRequest<TData, TVariables>(print(document), variables)
      const data = result.data
      headers = result.headers
      status = result.status
      return {
        data,
        rateLimit: rateLimitFromHeaders(headers),
        headers,
        status: status || 200,
      }
    } catch (error) {
      const response = (error as {
        response?: {
          status?: number
          headers?: Headers
          errors?: readonly { message?: string }[]
        }
      })?.response
      const responseHeaders =
        response?.headers instanceof Headers ? response.headers : headers
      const responseStatus =
        typeof response?.status === 'number' ? response.status : status
      const errors = response?.errors ?? []
      const detail =
        errors
          .map(entry => (typeof entry?.message === 'string' ? entry.message : ''))
          .filter(Boolean)
          .join('; ') || errorMessage(error)

      if (responseStatus === 0 || responseStatus === undefined) {
        throw new GraphqlRequestError(detail, {
          status: 0,
          errors,
          cause: error,
        })
      }

      if (isRateLimitedStatus(responseStatus, responseHeaders, detail)) {
        throw new GraphqlRequestError(detail, {
          status: responseStatus,
          rateLimit: rateLimitFromHeaders(responseHeaders),
          retryAfterMs: retryAfterFromHeaders(responseHeaders),
          rateLimited: true,
          errors,
          cause: error,
        })
      }

      throw new GraphqlRequestError(detail, {
        status: responseStatus,
        rateLimit: rateLimitFromHeaders(responseHeaders),
        errors,
        cause: error,
      })
    }
  }

  orgMetadata(
    variables: OrgMetadataQueryVariables,
    signal?: AbortSignal
  ): Promise<GraphqlResponse<OrgMetadataQuery>> {
    return this.request<OrgMetadataQuery, OrgMetadataQueryVariables>(
      OrgMetadataDocument,
      variables,
      signal
    )
  }

  orgRepositories(
    variables: OrgRepositoriesQueryVariables,
    signal?: AbortSignal
  ): Promise<GraphqlResponse<OrgRepositoriesQuery>> {
    return this.request<OrgRepositoriesQuery, OrgRepositoriesQueryVariables>(
      OrgRepositoriesDocument,
      variables,
      signal
    )
  }

  repoIssues(
    variables: RepoIssuesQueryVariables,
    signal?: AbortSignal
  ): Promise<GraphqlResponse<RepoIssuesQuery>> {
    return this.request<RepoIssuesQuery, RepoIssuesQueryVariables>(
      RepoIssuesDocument,
      variables,
      signal
    )
  }

  repoPullRequests(
    variables: RepoPullRequestsQueryVariables,
    signal?: AbortSignal
  ): Promise<GraphqlResponse<RepoPullRequestsQuery>> {
    return this.request<RepoPullRequestsQuery, RepoPullRequestsQueryVariables>(
      RepoPullRequestsDocument,
      variables,
      signal
    )
  }

  viewerRateLimit(
    variables: ViewerRateLimitQueryVariables = {},
    signal?: AbortSignal
  ): Promise<GraphqlResponse<ViewerRateLimitQuery>> {
    return this.request<ViewerRateLimitQuery, ViewerRateLimitQueryVariables>(
      ViewerRateLimitDocument,
      variables,
      signal
    )
  }
}

export function isGraphqlRateLimited(error: unknown): boolean {
  return (
    error instanceof GraphqlRequestError &&
    (error.rateLimited || error.status === 429 || error.rateLimit?.remaining === 0 || error.retryAfterMs !== null || /rate limit|secondary rate|abuse detection/i.test(error.message))
  )
}
