const ORGANIZATION_PARAM = 'org'

// GitHub logins are case-insensitive; preserve the first spelling.
export function normalizeOrganizationNames(organizationNames = []) {
  const seen = new Set()
  const names = []

  for (const value of organizationNames) {
    const name = String(value ?? '').trim()
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue

    seen.add(key)
    names.push(name)
  }

  return names
}

export function readSharedAnalysisSelection(search = '') {
  const params = new URLSearchParams(search)
  return {
    hasSelection: params.has(ORGANIZATION_PARAM),
    organizations: normalizeOrganizationNames(params.getAll(ORGANIZATION_PARAM)),
  }
}

export function sameOrganizationSelection(left = [], right = []) {
  const normalizedLeft = normalizeOrganizationNames(left)
    .map(name => name.toLowerCase())
    .sort()
  const normalizedRight = normalizeOrganizationNames(right)
    .map(name => name.toLowerCase())
    .sort()

  return normalizedLeft.length === normalizedRight.length &&
    normalizedLeft.every((name, index) => name === normalizedRight[index])
}

// Include Vite's base path in deployed share URLs.
export function buildAnalysisShareUrl(
  organizationNames,
  {
    origin = typeof window !== 'undefined' ? window.location.origin : '',
    basePath = import.meta.env.BASE_URL || '/',
  } = {}
) {
  const organizations = normalizeOrganizationNames(organizationNames)
  const normalizedBase = `/${String(basePath).replace(/^\/+|\/+$/g, '')}`
  const pathname = normalizedBase === '/'
    ? '/overview'
    : `${normalizedBase}/overview`
  const url = new URL(pathname, `${origin || 'http://localhost'}/`)

  for (const organization of organizations) {
    url.searchParams.append(ORGANIZATION_PARAM, organization)
  }

  return url.toString()
}
