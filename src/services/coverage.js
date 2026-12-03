export const COVERAGE_RESOURCES = [
  'organizations',
  'repositories',
  'contributors',
  'issues',
  'pulls',
]

export const COVERAGE_LABELS = {
  organizations: 'Organizations',
  repositories: 'Repository lists',
  contributors: 'Contributors',
  issues: 'Issues',
  pulls: 'Pull requests',
}

export function emptyResourceCoverage(resource) {
  return {
    resource,
    status: 'idle',
    scope: 'all',
    total: 0,
    succeeded: 0,
    completed: 0,
    failed: 0,
    truncated: 0,
    failures: [],
    truncations: [],
  }
}

export function emptyAnalysisCoverage() {
  return Object.fromEntries(
    COVERAGE_RESOURCES.map(resource => [resource, emptyResourceCoverage(resource)])
  )
}

// Truncated successes are usable but do not count as completed.
export function buildResourceCoverage(resource, {
  total = 0,
  succeeded = 0,
  failures = [],
  truncations = [],
  scope = 'all',
} = {}) {
  const normalizedTotal = Math.max(0, Number(total) || 0)
  const normalizedSucceeded = Math.max(0, Number(succeeded) || 0)
  const completed = Math.max(0, normalizedSucceeded - truncations.length)
  const isComplete = completed === normalizedTotal && failures.length === 0 && truncations.length === 0

  return {
    resource,
    status: isComplete ? 'complete' : 'partial',
    scope,
    total: normalizedTotal,
    succeeded: normalizedSucceeded,
    completed,
    failed: failures.length,
    truncated: truncations.length,
    failures,
    truncations,
  }
}

function unknownResourceCoverage(resource) {
  return {
    ...emptyResourceCoverage(resource),
    status: 'unknown',
  }
}

function isStoredCoverageEntry(value) {
  return value &&
    typeof value === 'object' &&
    ['idle', 'complete', 'partial', 'unknown'].includes(value.status) &&
    Number.isFinite(Number(value.total)) &&
    Number.isFinite(Number(value.completed))
}

// Legacy models without coverage are unknown, never implicitly complete.
export function restoreAnalysisCoverage(stored, {
  hasModel = false,
  hasIssues = false,
  hasPulls = false,
} = {}) {
  const restored = emptyAnalysisCoverage()
  const populated = {
    organizations: hasModel,
    repositories: hasModel,
    contributors: hasModel,
    issues: hasIssues,
    pulls: hasPulls,
  }

  for (const resource of COVERAGE_RESOURCES) {
    if (isStoredCoverageEntry(stored?.[resource])) {
      const entry = stored[resource]
      const failures = Array.isArray(entry.failures) ? entry.failures : []
      const truncations = Array.isArray(entry.truncations) ? entry.truncations : []
      const total = Math.max(0, Number(entry.total) || 0)
      const completed = Math.max(0, Number(entry.completed) || 0)
      const storedComplete = entry.status === 'complete' &&
        completed === total && failures.length === 0 && truncations.length === 0

      restored[resource] = {
        ...emptyResourceCoverage(resource),
        ...entry,
        resource,
        status: entry.status === 'complete' && !storedComplete ? 'partial' : entry.status,
        total,
        completed,
        failures,
        truncations,
        failed: failures.length,
        truncated: truncations.length,
      }
    } else if (populated[resource]) {
      restored[resource] = unknownResourceCoverage(resource)
    }
  }

  return restored
}

export function isCoverageComplete(coverage, resources) {
  return resources.every(resource => {
    const entry = coverage?.[resource]
    return entry?.status === 'complete' &&
      entry.completed === entry.total &&
      entry.failed === 0 &&
      entry.truncated === 0 &&
      (entry.failures || []).length === 0 &&
      (entry.truncations || []).length === 0
  })
}

export function hasCoverageProblems(coverage, resources) {
  return resources.some(resource => {
    const status = coverage?.[resource]?.status
    return status === 'partial' || status === 'unknown'
  })
}

export function getPaginationCoverage(items) {
  const pagination = items?.pagination
  if (!pagination || typeof pagination !== 'object') {
    return {
      truncated: false,
      pagesFetched: 0,
      pageLimit: 0,
      pageSize: 0,
      maxEntries: 0,
      limitReason: null,
    }
  }

  return {
    truncated: pagination.truncated === true,
    pagesFetched: Number(pagination.pagesFetched) || 0,
    pageLimit: Number(pagination.pageLimit) || 0,
    pageSize: Number(pagination.pageSize) || 0,
    maxEntries: Number(pagination.maxEntries) || 0,
    limitReason: pagination.limitReason || null,
  }
}

export function failureDetail(target, error) {
  const code = typeof error?.message === 'string' && error.message
    ? error.message
    : 'UNKNOWN_ERROR'

  const messages = {
    RATE_LIMIT: 'GitHub rate limit reached',
    HTTP_401: 'GitHub rejected the credentials',
    HTTP_403: 'GitHub denied access',
    NOT_FOUND: 'Resource not found or not accessible',
    SKIPPED_RATE_LIMIT: 'Skipped after the rate limit was reached',
  }

  return {
    target,
    code,
    message: messages[code] || code,
  }
}

export function truncationDetail(target, items) {
  const pagination = getPaginationCoverage(items)
  return {
    target,
    fetched: Array.isArray(items) ? items.length : 0,
    pagesFetched: pagination.pagesFetched,
    pageLimit: pagination.pageLimit,
    pageSize: pagination.pageSize,
    maxEntries: pagination.maxEntries,
    limitReason: pagination.limitReason,
  }
}
