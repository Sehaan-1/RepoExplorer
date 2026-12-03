// Compile-time guard: public response types and representative nested fields
// must not regress to `any` when transports or code generation change.
import type { OrgDataClient } from './client'
import type { OrgMetadataQuery, OrgRepositoriesQuery, RepoIssuesQuery } from './graphql/generated/sdk'

type IsAny<T> = 0 extends (1 & T) ? true : false
type Assert<T extends false> = T
type Org = Awaited<ReturnType<OrgDataClient['fetchOrg']>>
type Repos = Awaited<ReturnType<OrgDataClient['fetchRepos']>>
type Issues = Awaited<ReturnType<OrgDataClient['fetchIssues']>>
type Contributors = Awaited<ReturnType<OrgDataClient['fetchContributors']>>
type Pulls = Awaited<ReturnType<OrgDataClient['fetchPulls']>>
export type ResponseTypeAssertions = [
  Assert<IsAny<Org>>, Assert<IsAny<Org['login']>>,
  Assert<IsAny<Repos>>, Assert<IsAny<Repos[number]>>, Assert<IsAny<Repos[number]['stargazers_count']>>,
  Assert<IsAny<Issues[number]>>, Assert<IsAny<Issues[number]['user']>>,
  Assert<IsAny<Contributors[number]>>, Assert<IsAny<Pulls[number]>>,
  Assert<IsAny<OrgMetadataQuery['organization']>>,
  Assert<IsAny<NonNullable<OrgRepositoriesQuery['organization']>['repositories']>>,
  Assert<IsAny<NonNullable<RepoIssuesQuery['repository']>['issues']>>,
]
