// Compatibility facade: every organization data request goes through the typed client.
import { OrgDataClient } from './github/client'
export { OrgDataClient } from './github/client'
export { OrgDataError, GITHUB_PAGE_SIZE, GITHUB_PAGE_LIMITS } from './github/types'
export { cacheClear, cacheGet, cacheSet, normalizeCacheKey } from './github/rest'

export const fetchOrg = (org, pat = '') => new OrgDataClient(pat).fetchOrg(org)
export const fetchRepos = (org, count, pat = '') => new OrgDataClient(pat).fetchRepos(org, count)
export const fetchContributors = (org, repo, pat = '') => new OrgDataClient(pat).fetchContributors(org, repo)
export const fetchIssues = (org, repo, pat = '') => new OrgDataClient(pat).fetchIssues(org, repo)
export const fetchPulls = (org, repo, pat = '') => new OrgDataClient(pat).fetchPulls(org, repo)
export const fetchRateLimit = (pat = '') => new OrgDataClient(pat).fetchRateLimit()
