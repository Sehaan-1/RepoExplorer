import { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { fetchOrg, fetchRepos, fetchContributors, fetchIssues, fetchRateLimit, fetchPulls } from '../services/github'
import { buildAnalyticalModel, getTopRepositories } from '../services/analytics'
import { saveAnalysis, loadAnalysis } from '../services/cache'
import { authScope } from '../services/authScope'
import {
  buildResourceCoverage,
  emptyAnalysisCoverage,
  failureDetail,
  getPaginationCoverage,
  hasCoverageProblems,
  isCoverageComplete,
  restoreAnalysisCoverage,
  truncationDetail,
} from '../services/coverage'

const Ctx = createContext(null)

const BASE_COVERAGE_RESOURCES = ['organizations', 'repositories', 'contributors']
const GOVERNANCE_COVERAGE_RESOURCES = [...BASE_COVERAGE_RESOURCES, 'issues']
const ANALYTICS_COVERAGE_RESOURCES = [...GOVERNANCE_COVERAGE_RESOURCES, 'pulls']

// Bound fan-out to reduce GitHub secondary-rate-limit risk.
const REPOSITORY_RESOURCE_CONCURRENCY = 5

function getStoredRateLimit(pat) {
  const stored = localStorage.getItem('re_rate_limit')

  if (!stored) return null

  try {
    const data = JSON.parse(stored)

    // Ignore quota records from another or unknown authentication scope.
    if (data.authScope !== authScope(pat) || Date.now() > data.reset * 1000) {
      localStorage.removeItem('re_rate_limit')
      return null
    }

    return data
  } catch {
    localStorage.removeItem('re_rate_limit')
    return null
  }
}

function scopedRateLimit(rateLimit, scope) {
  return rateLimit ? { ...rateLimit, authScope: scope } : null
}

function userFacingError(error, hasPat) {
  if (error?.message === 'RATE_LIMIT') {
    return hasPat
      ? 'GitHub API rate limit reached. Please wait for your quota to refresh.'
      : 'GitHub API rate limit reached. Add a PAT in Settings for 5,000 req/hr.'
  }
  return error?.message || 'GitHub data could not be loaded.'
}

export function AppProvider({ children }) {
  const [pat, setPat] = useState(() => localStorage.getItem('re_pat') || '')
  const [orgs, setOrgs] = useState([])
  const [model, setModel] = useState(null)
  const [issuesData, setIssuesData] = useState({})
  const [pullsData, setPullsData] = useState({})
  const [rateLimit, setRateLimit] = useState(() => getStoredRateLimit(pat))
  const [loading, setLoading] = useState(false)
  const [loadMsg, setLoadMsg] = useState('')
  const [govLoading, setGovLoading] = useState(false)
  const [error, setError] = useState('')
  const [totalRepo, setTotalRepo] = useState(0)
  const [advanceAnalyticsLoading, setAdvanceAnalyticsLoading] = useState(false);
  const [advanceAnalyticsComplete, setAdvanceAnalyticsComplete] = useState(false)
  const [isComplete, setIsComplete] = useState(false)
  const [auditComplete, setAuditComplete] = useState(false)
  const [analysisCoverage, setAnalysisCoverage] = useState(emptyAnalysisCoverage)
  const [lastOrgNames, setLastOrgNames] = useState([])
  // Force hydration even when rapid token changes end on the original value.
  const [authRevision, setAuthRevision] = useState(0)
  // Keep guarded routes mounted until cache hydration finishes.
  const [hydrating, setHydrating] = useState(true)
  // Do not refresh a restored record's TTL until its data changes.
  const restoredFromCache = useRef(false)

  // Synchronous refs reject stale async results before React rerenders.
  const patRef = useRef(pat)
  const authScopeRef = useRef(authScope(pat))
  const authEpochRef = useRef(0)
  const baseCompleteRef = useRef(false)
  const patRequestId = useRef(0)
  const hydrationRequestId = useRef(0)
  // Request ids isolate overlapping searches within one authentication epoch.
  const analysisRequestIdRef = useRef(0)

  const resetAnalysisState = useCallback(() => {
    analysisRequestIdRef.current += 1
    restoredFromCache.current = false
    baseCompleteRef.current = false
    setOrgs([])
    setModel(null)
    setIssuesData({})
    setPullsData({})
    setLoading(false)
    setLoadMsg('')
    setGovLoading(false)
    setError('')
    setTotalRepo(0)
    setAdvanceAnalyticsLoading(false)
    setAdvanceAnalyticsComplete(false)
    setIsComplete(false)
    setAuditComplete(false)
    setAnalysisCoverage(emptyAnalysisCoverage())
    setLastOrgNames([])
  }, [])

  // Restore only the current authentication partition.
  useEffect(() => {
    let cancelled = false
    const token = pat
    const scope = authScope(token)
    const epoch = authEpochRef.current
    const requestId = ++hydrationRequestId.current

    patRef.current = token
    authScopeRef.current = scope
    resetAnalysisState()
    setHydrating(true)

    loadAnalysis(token)
      .then(cached => {
        if (
          cancelled || !cached || requestId !== hydrationRequestId.current ||
          epoch !== authEpochRef.current || scope !== authScopeRef.current
        ) return

        restoredFromCache.current = true

        const cachedIssues = cached.issuesData || {}
        const cachedPulls = cached.pullsData || {}
        const coverage = restoreAnalysisCoverage(cached.analysisCoverage, {
          hasModel: !!cached.model,
          hasIssues: Object.keys(cachedIssues).length > 0,
          hasPulls: Object.keys(cachedPulls).length > 0,
        })
        const baseComplete = !!token && isCoverageComplete(coverage, BASE_COVERAGE_RESOURCES)

        baseCompleteRef.current = baseComplete
        setOrgs(cached.orgs || [])
        setModel(cached.model)
        setTotalRepo(cached.totalRepo || 0)
        setIsComplete(baseComplete)
        setLastOrgNames(cached.lastOrgNames || [])
        setIssuesData(cachedIssues)
        setPullsData(cachedPulls)
        setAnalysisCoverage(coverage)
        setAuditComplete(baseComplete && isCoverageComplete(coverage, ['issues']))
        setAdvanceAnalyticsComplete(baseComplete && isCoverageComplete(coverage, ['pulls']))
      })
      .finally(() => {
        if (
          !cancelled && requestId === hydrationRequestId.current &&
          epoch === authEpochRef.current && scope === authScopeRef.current
        ) setHydrating(false)
      })

    return () => { cancelled = true }
  }, [pat, authRevision, resetAnalysisState])

  // Persist expensive base, audit, and analytics results.
  useEffect(() => {
    const scope = authScope(pat)
    if (hydrating || !model || scope !== authScopeRef.current) return

    // Do not renew an unchanged restored record.
    if (restoredFromCache.current) {
      restoredFromCache.current = false
      return
    }

    saveAnalysis({
      orgs, model, totalRepo, isComplete, lastOrgNames,
      issuesData, pullsData, auditComplete, advanceAnalyticsComplete,
      analysisCoverage,
    }, pat)
  }, [
    pat, hydrating, orgs, model, totalRepo, isComplete, lastOrgNames,
    issuesData, pullsData, auditComplete, advanceAnalyticsComplete,
    analysisCoverage,
  ])

  useEffect(() => {
    const handler = e => {
      // Ignore quota updates from stale credentials.
      if (!e.detail || e.detail.authScope !== authScopeRef.current) return
      const next = scopedRateLimit(e.detail, authScopeRef.current)
      setRateLimit(next)
      localStorage.setItem('re_rate_limit', JSON.stringify(next))
    }

    window.addEventListener('rate-limit-update', handler)

    return () => {
      window.removeEventListener('rate-limit-update', handler)
    }
  }, [])

  useEffect(() => {
    if (!rateLimit?.reset) return

    const timeout = setTimeout(() => {
      if (rateLimit.authScope !== authScopeRef.current) return
      localStorage.removeItem('re_rate_limit')
      setRateLimit(null)
    }, Math.max(0, rateLimit.reset * 1000 - Date.now()))

    return () => clearTimeout(timeout)
  }, [rateLimit])

  const refreshRateLimit = useCallback(async () => {
    const requestId = patRequestId.current
    const token = patRef.current
    const scope = authScopeRef.current
    const rl = await fetchRateLimit(token)

    if (requestId !== patRequestId.current || scope !== authScopeRef.current) return null

    if (rl) {
      const next = scopedRateLimit(rl, scope)
      setRateLimit(next)
      localStorage.setItem('re_rate_limit', JSON.stringify(next))
      return true
    }
    return false
  }, [])

  const savePat = useCallback(async token => {
    const nextToken = typeof token === 'string' ? token.trim() : ''
    const previousToken = patRef.current
    const changed = nextToken !== previousToken
    const nextScope = authScope(nextToken)
    const requestId = ++patRequestId.current

    if (changed) {
      // Invalidate old requests and data before changing credentials.
      authEpochRef.current += 1
      hydrationRequestId.current += 1
      patRef.current = nextToken
      authScopeRef.current = nextScope
      resetAnalysisState()
      setHydrating(true)
      setRateLimit(null)
      localStorage.removeItem('re_rate_limit')
      setPat(nextToken)
      setAuthRevision(revision => revision + 1)
    }

    if (nextToken) {
      localStorage.setItem('re_pat', nextToken)

      const rl = await fetchRateLimit(nextToken)

      // Ignore validation superseded by a newer credential change.
      if (
        requestId !== patRequestId.current ||
        nextToken !== patRef.current || nextScope !== authScopeRef.current
      ) return

      if (rl) {
        const next = scopedRateLimit(rl, nextScope)
        setRateLimit(next)
        localStorage.setItem('re_rate_limit', JSON.stringify(next))
      }
    } else {
      localStorage.removeItem('re_pat')
      localStorage.removeItem('re_rate_limit')
      setRateLimit(null)
    }
  }, [resetAnalysisState])

  const isCurrentAnalysis = useCallback(
    (requestId, epoch, scope) =>
      requestId === analysisRequestIdRef.current &&
      epoch === authEpochRef.current &&
      scope === authScopeRef.current,
    []
  )

  // Fetch bounded batches while recording failures, truncations, and skipped targets.
  const fetchRepositoryResource = useCallback(async ({
    resource,
    repos,
    fetcher,
    requestPat,
    requestEpoch,
    requestScope,
    requestId,
    onProgress,
  }) => {
    if (!isCurrentAnalysis(requestId, requestEpoch, requestScope)) return null

    const data = {}
    const failures = []
    const truncations = []
    let succeeded = 0

    const currentCoverage = () => buildResourceCoverage(resource, {
      total: repos.length,
      succeeded,
      // Keep progress snapshots immutable.
      failures: [...failures],
      truncations: [...truncations],
      scope: requestPat ? 'all' : 'sample',
    })
    const reportProgress = (processed, rateLimited = false) => {
      if (typeof onProgress !== 'function') return
      onProgress({
        processed,
        total: repos.length,
        rateLimited,
        coverage: currentCoverage(),
      })
    }

    reportProgress(0)

    for (let i = 0; i < repos.length; i += REPOSITORY_RESOURCE_CONCURRENCY) {
      const batch = repos.slice(i, i + REPOSITORY_RESOURCE_CONCURRENCY)
      const results = await Promise.allSettled(
        batch.map(repo => fetcher(repo.orgLogin, repo.name, requestPat))
      )

      if (!isCurrentAnalysis(requestId, requestEpoch, requestScope)) return null

      let hitRateLimit = false
      results.forEach((result, index) => {
        const repo = batch[index]
        const key = `${repo.orgLogin}/${repo.name}`

        if (result.status === 'fulfilled') {
          data[key] = result.value
          succeeded += 1
          if (getPaginationCoverage(result.value).truncated) {
            truncations.push(truncationDetail(key, result.value))
          }
        } else {
          failures.push(failureDetail(key, result.reason))
          if (result.reason?.message === 'RATE_LIMIT') hitRateLimit = true
        }
      })

      if (hitRateLimit) {
        // Keep unscheduled targets in coverage after a rate limit.
        for (const repo of repos.slice(i + batch.length)) {
          const key = `${repo.orgLogin}/${repo.name}`
          failures.push(failureDetail(key, new Error('SKIPPED_RATE_LIMIT')))
        }
      }

      reportProgress(i + batch.length, hitRateLimit)
      if (hitRateLimit) break
    }

    return {
      data,
      coverage: currentCoverage(),
    }
  }, [isCurrentAnalysis])

  const explore = useCallback(async orgNames => {
    const requestPat = patRef.current
    const requestScope = authScopeRef.current
    const requestEpoch = authEpochRef.current

    // GitHub organization names are case-insensitive.
    const seen = new Set()
    const names = []
    for (const n of orgNames) {
      const trimmed = String(n).trim()
      const key = trimmed.toLowerCase()
      if (trimmed && !seen.has(key)) {
        seen.add(key)
        names.push(trimmed)
      }
    }
    if (!names.length) return false

    // A new search invalidates older search, audit, and analytics results.
    const requestId = ++analysisRequestIdRef.current
    hydrationRequestId.current += 1
    restoredFromCache.current = false
    setHydrating(false)
    baseCompleteRef.current = false
    setLoading(true)
    setGovLoading(false)
    setAdvanceAnalyticsLoading(false)
    setError('')
    setModel(null)
    setOrgs([])
    setIssuesData({})
    setPullsData({})
    setTotalRepo(0)
    setLastOrgNames(names)
    setIsComplete(false)
    setAuditComplete(false)
    setAdvanceAnalyticsComplete(false)

    let coverage = emptyAnalysisCoverage()
    setAnalysisCoverage(coverage)

    try {
      setLoadMsg('Fetching organization metadata...')
      const orgResults = await Promise.allSettled(names.map(name => fetchOrg(name, requestPat)))
      if (!isCurrentAnalysis(requestId, requestEpoch, requestScope)) return false

      const validOrgs = []
      const orgFailures = []
      orgResults.forEach((result, index) => {
        if (result.status === 'fulfilled') validOrgs.push(result.value)
        else orgFailures.push(failureDetail(names[index], result.reason))
      })

      coverage = {
        ...coverage,
        organizations: buildResourceCoverage('organizations', {
          total: names.length,
          succeeded: validOrgs.length,
          failures: orgFailures,
          scope: 'all',
        }),
      }
      setAnalysisCoverage(coverage)

      if (!validOrgs.length) {
        const firstUnexpected = orgResults.find(
          result => result.status === 'rejected' && result.reason?.message !== 'NOT_FOUND'
        )
        if (firstUnexpected) throw firstUnexpected.reason
        throw new Error('No valid organizations found. Check the names and try again.')
      }
      setOrgs(validOrgs)

      setLoadMsg('Fetching repositories...')
      const repoResults = await Promise.allSettled(
        validOrgs.map(org => fetchRepos(org.login, org.public_repos, requestPat))
      )
      if (!isCurrentAnalysis(requestId, requestEpoch, requestScope)) return false

      const reposPerOrg = {}
      const repoFailures = []
      const repoTruncations = []
      let repoSucceeded = 0

      repoResults.forEach((result, index) => {
        const org = validOrgs[index]
        if (result.status === 'fulfilled') {
          reposPerOrg[org.login] = result.value
          repoSucceeded += 1
          if (getPaginationCoverage(result.value).truncated) {
            repoTruncations.push(truncationDetail(org.login, result.value))
          }
        } else {
          repoFailures.push(failureDetail(org.login, result.reason))
        }
      })

      coverage = {
        ...coverage,
        repositories: buildResourceCoverage('repositories', {
          total: validOrgs.length,
          succeeded: repoSucceeded,
          failures: repoFailures,
          truncations: repoTruncations,
          scope: requestPat ? 'all' : 'sample',
        }),
      }
      setAnalysisCoverage(coverage)

      // Keep partial models only when at least one repository list succeeded.
      if (repoSucceeded === 0) {
        const firstFailure = repoResults.find(result => result.status === 'rejected')
        throw firstFailure?.reason || new Error('No repository data could be loaded.')
      }

      const total = Object.values(reposPerOrg)
        .reduce((sum, repos) => sum + repos.length, 0)
      setTotalRepo(total)

      const totalReposPerOrg = Object.fromEntries(
        Object.entries(reposPerOrg).map(([org, repos]) => [org, [...repos]])
      )

      const contributorTargets = []
      for (const org of validOrgs) {
        const loadedRepos = reposPerOrg[org.login] || []
        const selectedRepos = requestPat
          ? loadedRepos
          : getTopRepositories(loadedRepos, 10)
        reposPerOrg[org.login] = selectedRepos
        contributorTargets.push(
          ...selectedRepos.map(repo => ({ ...repo, orgLogin: org.login }))
        )
      }

      const contributorResult = await fetchRepositoryResource({
        resource: 'contributors',
        repos: contributorTargets,
        fetcher: fetchContributors,
        requestPat,
        requestEpoch,
        requestScope,
        requestId,
        onProgress: progress => {
          const noun = progress.total === 1 ? 'repository' : 'repositories'
          setLoadMsg(progress.rateLimited
            ? `Contributor requests stopped at the GitHub rate limit after ${progress.processed} of ${progress.total} ${noun}. Building a partial analysis...`
            : `Fetching contributors... ${progress.processed} of ${progress.total} ${noun} complete`)
          setAnalysisCoverage(current => ({
            ...current,
            contributors: progress.coverage,
          }))
        },
      })
      if (
        !contributorResult ||
        !isCurrentAnalysis(requestId, requestEpoch, requestScope)
      ) return false

      coverage = {
        ...coverage,
        contributors: contributorResult.coverage,
      }
      setAnalysisCoverage(coverage)

      setLoadMsg('Building analytical data model...')
      const builtModel = buildAnalyticalModel(
        validOrgs,
        reposPerOrg,
        contributorResult.data,
        totalReposPerOrg
      )
      const baseComplete = !!requestPat && isCoverageComplete(coverage, BASE_COVERAGE_RESOURCES)

      baseCompleteRef.current = baseComplete
      setModel(builtModel)
      setIsComplete(baseComplete)

      // Store canonical GitHub login casing without duplicates.
      const prev = JSON.parse(localStorage.getItem('re_recent') || '[]')
      const entry = validOrgs.map(org => org.login).join(', ')
      const entryKey = entry.toLowerCase()
      const next = [entry, ...prev.filter(item => String(item).toLowerCase() !== entryKey)].slice(0, 6)
      localStorage.setItem('re_recent', JSON.stringify(next))
      return builtModel
    } catch (err) {
      if (!isCurrentAnalysis(requestId, requestEpoch, requestScope)) return false
      setError(userFacingError(err, !!requestPat))
      return false
    } finally {
      if (isCurrentAnalysis(requestId, requestEpoch, requestScope)) {
        setLoading(false)
        setLoadMsg('')
      }
    }
  }, [fetchRepositoryResource, isCurrentAnalysis])

  const runFullExplore = useCallback(() => {
    if (!lastOrgNames.length) return Promise.resolve(false)
    return explore(lastOrgNames)
  }, [explore, lastOrgNames])

  const selectAnalysisRepos = useCallback((allRepos, authenticated = !!patRef.current) => {
    const byOrg = {}
    for (const repo of allRepos) {
      (byOrg[repo.orgLogin] ??= []).push(repo)
    }
    return Object.values(byOrg).flatMap(orgRepos =>
      authenticated ? orgRepos : getTopRepositories(orgRepos, 10)
    )
  }, [])

  const collectIssues = useCallback((allRepos, auth) => {
    const repos = selectAnalysisRepos(allRepos, !!auth.requestPat)
    return fetchRepositoryResource({
      resource: 'issues',
      repos,
      fetcher: fetchIssues,
      ...auth,
    })
  }, [fetchRepositoryResource, selectAnalysisRepos])

  const collectPulls = useCallback((allRepos, auth) => {
    const repos = selectAnalysisRepos(allRepos, !!auth.requestPat)
    return fetchRepositoryResource({
      resource: 'pulls',
      repos,
      fetcher: fetchPulls,
      ...auth,
    })
  }, [fetchRepositoryResource, selectAnalysisRepos])

  // Keep usable partial audit results while marking coverage incomplete.
  const runAudit = useCallback(async () => {
    if (!model || govLoading) return
    const auth = {
      requestPat: patRef.current,
      requestScope: authScopeRef.current,
      requestEpoch: authEpochRef.current,
      requestId: analysisRequestIdRef.current,
    }

    setGovLoading(true)
    setAuditComplete(false)
    const result = await collectIssues(model.allRepos, auth)
    if (
      !result ||
      !isCurrentAnalysis(auth.requestId, auth.requestEpoch, auth.requestScope)
    ) return

    setIssuesData(result.data)
    setAnalysisCoverage(current => ({ ...current, issues: result.coverage }))
    setAuditComplete(
      !!auth.requestPat && baseCompleteRef.current && result.coverage.status === 'complete'
    )
    setGovLoading(false)
  }, [model, govLoading, collectIssues, isCurrentAnalysis])

  // Retry an incomplete base before collecting governance data.
  const runGovernanceAnalysis = useCallback(async () => {
    if (govLoading) return
    let auth = {
      requestPat: patRef.current,
      requestScope: authScopeRef.current,
      requestEpoch: authEpochRef.current,
      requestId: analysisRequestIdRef.current,
    }

    let currentModel = model
    if (!baseCompleteRef.current) {
      setGovLoading(true)
      const freshModel = await runFullExplore()
      if (!freshModel) return

      // Continue under the request id created by the retry.
      auth = {
        requestPat: patRef.current,
        requestScope: authScopeRef.current,
        requestEpoch: authEpochRef.current,
        requestId: analysisRequestIdRef.current,
      }
      if (!isCurrentAnalysis(auth.requestId, auth.requestEpoch, auth.requestScope)) return
      setGovLoading(false)
      currentModel = freshModel
    }

    if (
      !currentModel ||
      !isCurrentAnalysis(auth.requestId, auth.requestEpoch, auth.requestScope)
    ) return

    setGovLoading(true)
    setAuditComplete(false)
    const result = await collectIssues(currentModel.allRepos, auth)
    if (
      !result ||
      !isCurrentAnalysis(auth.requestId, auth.requestEpoch, auth.requestScope)
    ) return

    setIssuesData(result.data)
    setAnalysisCoverage(current => ({ ...current, issues: result.coverage }))
    setAuditComplete(
      !!auth.requestPat && baseCompleteRef.current && result.coverage.status === 'complete'
    )
    setGovLoading(false)
  }, [model, runFullExplore, collectIssues, govLoading, isCurrentAnalysis])

  const runAdvanceAnalytics = useCallback(async () => {
    if (advanceAnalyticsLoading) return
    let auth = {
      requestPat: patRef.current,
      requestScope: authScopeRef.current,
      requestEpoch: authEpochRef.current,
      requestId: analysisRequestIdRef.current,
    }

    let currentModel = model
    if (!baseCompleteRef.current) {
      setAdvanceAnalyticsLoading(true)
      const freshModel = await runFullExplore()
      if (!freshModel) return

      auth = {
        requestPat: patRef.current,
        requestScope: authScopeRef.current,
        requestEpoch: authEpochRef.current,
        requestId: analysisRequestIdRef.current,
      }
      if (!isCurrentAnalysis(auth.requestId, auth.requestEpoch, auth.requestScope)) return
      setAdvanceAnalyticsLoading(false)
      currentModel = freshModel
    }

    if (
      !currentModel ||
      !isCurrentAnalysis(auth.requestId, auth.requestEpoch, auth.requestScope)
    ) return

    setAdvanceAnalyticsLoading(true)
    setAdvanceAnalyticsComplete(false)
    const result = await collectPulls(currentModel.totalRepos, auth)
    if (
      !result ||
      !isCurrentAnalysis(auth.requestId, auth.requestEpoch, auth.requestScope)
    ) return

    setPullsData(result.data)
    setAnalysisCoverage(current => ({ ...current, pulls: result.coverage }))
    setAdvanceAnalyticsComplete(
      !!auth.requestPat && baseCompleteRef.current && result.coverage.status === 'complete'
    )
    setAdvanceAnalyticsLoading(false)
  }, [model, runFullExplore, collectPulls, advanceAnalyticsLoading, isCurrentAnalysis])

  // Track issue and pull coverage independently during combined analytics.
  const runFullAnalytics = useCallback(async () => {
    if (govLoading || advanceAnalyticsLoading) return
    let auth = {
      requestPat: patRef.current,
      requestScope: authScopeRef.current,
      requestEpoch: authEpochRef.current,
      requestId: analysisRequestIdRef.current,
    }

    let currentModel = model
    if (!baseCompleteRef.current) {
      setGovLoading(true)
      setAdvanceAnalyticsLoading(true)
      const freshModel = await runFullExplore()
      if (!freshModel) return

      auth = {
        requestPat: patRef.current,
        requestScope: authScopeRef.current,
        requestEpoch: authEpochRef.current,
        requestId: analysisRequestIdRef.current,
      }
      if (!isCurrentAnalysis(auth.requestId, auth.requestEpoch, auth.requestScope)) return
      setGovLoading(false)
      setAdvanceAnalyticsLoading(false)
      currentModel = freshModel
    }

    if (
      !currentModel ||
      !isCurrentAnalysis(auth.requestId, auth.requestEpoch, auth.requestScope)
    ) return

    setGovLoading(true)
    setAdvanceAnalyticsLoading(true)
    setAuditComplete(false)
    setAdvanceAnalyticsComplete(false)

    const [issuesResult, pullsResult] = await Promise.all([
      collectIssues(currentModel.allRepos, auth),
      collectPulls(currentModel.totalRepos, auth),
    ])

    if (
      !issuesResult || !pullsResult ||
      !isCurrentAnalysis(auth.requestId, auth.requestEpoch, auth.requestScope)
    ) return

    setIssuesData(issuesResult.data)
    setPullsData(pullsResult.data)
    setAnalysisCoverage(current => ({
      ...current,
      issues: issuesResult.coverage,
      pulls: pullsResult.coverage,
    }))

    const baseComplete = !!auth.requestPat && baseCompleteRef.current
    setAuditComplete(baseComplete && issuesResult.coverage.status === 'complete')
    setAdvanceAnalyticsComplete(baseComplete && pullsResult.coverage.status === 'complete')
    setGovLoading(false)
    setAdvanceAnalyticsLoading(false)
  }, [
    model, runFullExplore, collectIssues, collectPulls,
    govLoading, advanceAnalyticsLoading, isCurrentAnalysis,
  ])

  const STALE_DAYS = 90

  const staleRepoStats = useMemo(() => {
    const now = Date.now()

    return Object.entries(issuesData || {}).map(([key, issues]) => {
      const [org, repo] = key.split('/')

      const normalIssues = issues.filter(i => !i.pull_request)

      const openIssues = normalIssues.filter(i => i.state === 'open')

      const staleIssues = openIssues.filter(i => {
        const updated = new Date(i.updated_at).getTime()
        const diffDays = (now - updated) / (1000 * 60 * 60 * 24)
        return diffDays >= STALE_DAYS
      })

      const ratio =
        openIssues.length === 0
          ? 0
          : Math.round((staleIssues.length / openIssues.length) * 100)

      return {
        id: key,
        org,
        repo,
        ratio,
        staleCount: staleIssues.length,
        openCount: openIssues.length
      }
    }).sort((a, b) => b.ratio - a.ratio)
  }, [issuesData])

  const analysisStatuses = useMemo(() => ({
    base: isComplete
      ? 'complete'
      : hasCoverageProblems(analysisCoverage, BASE_COVERAGE_RESOURCES) ? 'partial' : 'standard',
    governance: auditComplete
      ? 'complete'
      : hasCoverageProblems(analysisCoverage, GOVERNANCE_COVERAGE_RESOURCES) ? 'partial' : 'standard',
    analytics: auditComplete && advanceAnalyticsComplete
      ? 'complete'
      : hasCoverageProblems(analysisCoverage, ANALYTICS_COVERAGE_RESOURCES) ? 'partial' : 'standard',
  }), [analysisCoverage, isComplete, auditComplete, advanceAnalyticsComplete])

  return (
    <Ctx.Provider value={{
      pat, savePat, orgs, model, issuesData, pullsData,
      rateLimit, loading, loadMsg, govLoading, error, totalRepo,
      runAdvanceAnalytics, refreshRateLimit, advanceAnalyticsLoading, advanceAnalyticsComplete,
      runFullAnalytics,
      isComplete, auditComplete, lastOrgNames, hydrating,
      analysisCoverage, analysisStatuses,
      explore, runFullExplore, runAudit, runGovernanceAnalysis, setError, staleRepoStats
    }}>
      {children}
    </Ctx.Provider>
  )
}

export const useApp = () => useContext(Ctx)
