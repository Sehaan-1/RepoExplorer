export function computeHealthScore(repo, contributorCount) {
  // Missing contributor data is unknown; a fetched empty list is zero.
  if (contributorCount === null || contributorCount === undefined) return null
  const normalizedContributorCount = Number(contributorCount)
  if (!Number.isFinite(normalizedContributorCount) || normalizedContributorCount < 0) return null

  const pushedAtMs = Date.parse(repo.pushed_at)
  const daysSince = Number.isFinite(pushedAtMs) ? (Date.now() - pushedAtMs) / 86_400_000 : Infinity
  const activity = Math.max(0, 100 - daysSince)
  const total = (Number(repo.open_issues_count) || 0) + 10
  const issueHealth = Math.max(0, 100 - ((Number(repo.open_issues_count) || 0) / total) * 100)
  const diversity = Math.min(100, normalizedContributorCount * 10)
  return Math.round(activity * 0.4 + issueHealth * 0.3 + diversity * 0.3)
}

export function computeActivityClassification(repo) {
  const pushedAtMs = Date.parse(repo.pushed_at)
  const days = Number.isFinite(pushedAtMs) ? (Date.now() - pushedAtMs) / 86_400_000 : Infinity
  if (days <= 30) return 'Thriving'
  if (days <= 90) return 'Active'
  if (days <= 180) return 'Dormant'
  return 'Hibernating'
}

export function computeBusFactor(contributors = []) {
  if (!contributors.length) return { factor: 0, risk: 'unknown' }
  const getCount = c => c.contributions ?? c.totalContribs ?? 0
  const total = contributors.reduce((s, c) => s + getCount(c), 0)
  if (!total) return { factor: 0, risk: 'unknown' }
  let cum = 0
  for (let i = 0; i < contributors.length; i++) {
    cum += getCount(contributors[i])
    if (cum / total > 0.5) {
      const f = i + 1
      return { factor: f, risk: f <= 1 ? 'critical' : f <= 2 ? 'high' : 'healthy' }
    }
  }
  return { factor: contributors.length, risk: 'healthy' }
}

export function buildAnalyticalModel(orgs, reposPerOrg, contribsPerRepo, totalReposPerOrg) {
  const allRepos = []
  const contributorMap = {}
  const totalRepos = [];

  orgs.forEach(org => {
    const repos = reposPerOrg[org.login] || []
    const total = totalReposPerOrg[org.login] || [];

    total.forEach(repo => {
      const key = `${org.login}/${repo.name}`
      const hasContributorResponse = Object.prototype.hasOwnProperty.call(contribsPerRepo, key) &&
        Array.isArray(contribsPerRepo[key])
      const contribs = hasContributorResponse ? contribsPerRepo[key] : null
      const contributorDataStatus = !hasContributorResponse
        ? 'missing'
        : contribs.pagination?.truncated === true ? 'partial' : 'complete'
      const hasCompleteContributorData = contributorDataStatus === 'complete'
      const health = computeHealthScore(
        repo,
        hasCompleteContributorData ? contribs.length : null
      )
      const activityClassification = computeActivityClassification(repo)
      const bf = hasCompleteContributorData
        ? computeBusFactor(contribs)
        : { factor: null, risk: 'unknown' }

      totalRepos.push({
        ...repo,
        orgLogin: org.login,
        contributors: contribs,
        contributorDataStatus,
        healthScore: health,
        activityClassification,
        busFactor: bf,
      })
    })

    repos.forEach(repo => {
      const key = `${org.login}/${repo.name}`
      const contribs = Array.isArray(contribsPerRepo[key]) ? contribsPerRepo[key] : []
      allRepos.push({ ...repo, orgLogin: org.login });

      // Deduplicate contributors by login across organizations.
      contribs.forEach(c => {
        if (!contributorMap[c.login]) {
          contributorMap[c.login] = {
            login: c.login,
            avatar_url: c.avatar_url,
            totalContribs: 0,
            repos: [],
            orgs: new Set(),
            lastActive: null,
          }
        }
        const entry = contributorMap[c.login]
        entry.totalContribs += c.contributions
        entry.repos.push({ name: repo.name, org: org.login, count: c.contributions })
        entry.orgs.add(org.login)
        if (!entry.lastActive || repo.pushed_at > entry.lastActive) {
          entry.lastActive = repo.pushed_at
        }
      })
    })
  })

  const contributors = Object.values(contributorMap).map(c => ({
    ...c,
    orgs: Array.from(c.orgs),
    isConnector: c.repos.length >= 3,
    isCrossOrg: c.orgs.size > 1,
    freshness: c.lastActive
      ? Math.max(0, 100 - (Date.now() - new Date(c.lastActive)) / 86_400_000)
      : 0,
  })).sort((a, b) => b.totalContribs - a.totalContribs)

  return { allRepos, contributors, totalRepos }
}

const DAY_MS = 86_400_000
const WEEK_MS = 7 * DAY_MS
const TIME_SERIES_WINDOW = { monthly: 12, weekly: 26 }
const ISO_DATE_TIME_WITHOUT_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/

function parseTimestamp(timestamp) {
  if (!timestamp) return null

  // Interpret zone-less GitHub-style timestamps as UTC.
  const trimmedTimestamp = typeof timestamp === 'string' ? timestamp.trim() : timestamp
  const value = typeof trimmedTimestamp === 'string' && ISO_DATE_TIME_WITHOUT_ZONE.test(trimmedTimestamp)
    ? `${trimmedTimestamp}Z`
    : trimmedTimestamp
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date : null
}

function periodStart(timestamp, granularity) {
  const date = parseTimestamp(timestamp)
  if (!date) return null

  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  const day = date.getUTCDate()
  if (granularity !== 'weekly') return Date.UTC(year, month, 1)

  // ISO weeks start Monday at 00:00 UTC.
  const daysSinceMonday = (date.getUTCDay() + 6) % 7
  return Date.UTC(year, month, day - daysSinceMonday)
}

function periodKey(start, granularity) {
  const date = new Date(start)
  if (granularity !== 'weekly') {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
  }

  // The Thursday determines an ISO week's year.
  const thursday = new Date(start + 3 * DAY_MS)
  const weekYear = thursday.getUTCFullYear()
  const jan4 = new Date(Date.UTC(weekYear, 0, 4))
  const firstMonday = Date.UTC(
    weekYear,
    0,
    4 - ((jan4.getUTCDay() + 6) % 7)
  )
  const week = Math.floor((start - firstMonday) / WEEK_MS) + 1
  return `${weekYear}-W${String(week).padStart(2, '0')}`
}

function shiftPeriod(start, amount, granularity) {
  if (granularity === 'weekly') return start + amount * WEEK_MS

  const date = new Date(start)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1)
}

function emptyTimeSeriesBucket(start, granularity) {
  return {
    date: periodKey(start, granularity),
    prs_created: 0,
    prs_merged: 0,
    prs_closed: 0,
    issues_created: 0,
    issues_closed: 0,
  }
}

// Build consecutive UTC buckets, capped at 12 months or 26 ISO weeks.
export function buildTimeSeries(issues = [], granularity = 'monthly') {
  const normalizedGranularity = granularity === 'weekly' ? 'weekly' : 'monthly'
  const buckets = new Map()

  const record = (timestamp, metric) => {
    const start = periodStart(timestamp, normalizedGranularity)
    if (start === null) return

    if (!buckets.has(start)) {
      buckets.set(start, emptyTimeSeriesBucket(start, normalizedGranularity))
    }
    buckets.get(start)[metric]++
  }

  issues.forEach(item => {
    const isPR = Boolean(item.pull_request)

    record(item.created_at, isPR ? 'prs_created' : 'issues_created')
    record(item.closed_at, isPR ? 'prs_closed' : 'issues_closed')
    if (isPR) record(item.pull_request?.merged_at, 'prs_merged')
  })

  const observedStarts = [...buckets.keys()].sort((a, b) => a - b)
  if (!observedStarts.length) return []

  const windowSize = TIME_SERIES_WINDOW[normalizedGranularity]
  const latestStart = observedStarts.at(-1)
  const earliestAllowedStart = shiftPeriod(
    latestStart,
    -(windowSize - 1),
    normalizedGranularity
  )
  const windowStart = Math.max(observedStarts[0], earliestAllowedStart)
  const series = []

  for (
    let start = windowStart;
    start <= latestStart && series.length < windowSize;
    start = shiftPeriod(start, 1, normalizedGranularity)
  ) {
    series.push(
      buckets.get(start) || emptyTimeSeriesBucket(start, normalizedGranularity)
    )
  }

  return series
}

function download(content, filename, type = 'text/csv') {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  a.click()
  URL.revokeObjectURL(url)
}

export function exportReposCSV(repos) {
  const header = ['Repository', 'Org', 'Stars', 'Forks', 'Open Issues', 'Health Score', 'Contributor Data', 'Activity Classification', 'Language', 'Last Active']
  const rows = repos.map(r => [
    r.name,
    r.orgLogin,
    r.stargazers_count,
    r.forks_count,
    r.open_issues_count,
    r.contributorDataStatus === 'complete' && Number.isFinite(r.healthScore)
      ? r.healthScore
      : 'N/A',
    r.contributorDataStatus || 'unknown',
    r.activityClassification,
    r.language || 'N/A',
    r.pushed_at?.slice(0, 10),
  ])
  download([header, ...rows].map(r => r.join(',')).join('\n'), 'repoexplorer-repos.csv')
}

export function exportContributorsCSV(contributors) {
  const header = ['Login', 'Total Contributions', 'Repos', 'Orgs', 'Last Active', 'Connector', 'Cross-Org']
  const rows = contributors.map(c => [c.login, c.totalContribs, c.repos.length, c.orgs.length, c.lastActive?.slice(0, 10) || '', c.isConnector, c.isCrossOrg])
  download([header, ...rows].map(r => r.join(',')).join('\n'), 'repoexplorer-contributors.csv')
}

export function exportTrendsCSV(series) {
  const header = ['Date', 'PRs Created', 'PRs Merged', 'PRs Closed', 'Issues Created', 'Issues Closed']
  const rows = series.map(s => [s.date, s.prs_created, s.prs_merged, s.prs_closed, s.issues_created, s.issues_closed])
  download([header, ...rows].map(r => r.join(',')).join('\n'), 'repoexplorer-trends.csv')
}

export function getTopRepositories(repos, limit = 10) {
  const MS_PER_DAY = 1000 * 60 * 60 * 24;

  return [...repos]
    .map(repo => {
      const pushedAtMs = Date.parse(repo.pushed_at);
      const daysSinceLastPush = Number.isFinite(pushedAtMs) ? (Date.now() - pushedAtMs) / MS_PER_DAY : Infinity;

      const activityBonus = 0.5 * Math.max(0, 365 - daysSinceLastPush);

      const score =
        (repo.stargazers_count ?? 0) +
        (repo.forks_count ?? 0) * 2 +
        (repo.watchers_count ?? 0) * 1.5 +
        activityBonus;

      return {
        ...repo,
        score,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
