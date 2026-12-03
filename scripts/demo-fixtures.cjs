// Rich, deterministic GitHub fixtures for the demo video recorder.
//
// The default e2e fixtures only contain two repositories, which leaves most
// dashboards empty. These fixtures model a believable 12-repository org with
// varied languages, licenses, activity classes, bus-factor risk, issues, and
// pull requests so every surface in the app has something meaningful to show.
//
// Everything is generated from fixed formulas (no Math.random) so repeated
// recordings produce the same video.

const DAY = 86_400_000
const NOW = Date.now()
const daysAgo = n => new Date(NOW - n * DAY).toISOString()

const PEOPLE = [
  { login: 'alice', id: 2 },
  { login: 'bob', id: 3 },
  { login: 'carol', id: 4 },
  { login: 'dave', id: 5 },
  { login: 'erin', id: 6 },
  { login: 'frank', id: 7 },
  { login: 'grace', id: 8 },
  { login: 'heidi', id: 9 },
  { login: 'ivan', id: 10 },
  { login: 'judy', id: 11 },
  { login: 'mallory', id: 12 },
  { login: 'oscar', id: 13 },
  { login: 'peggy', id: 14 },
  { login: 'trent', id: 15 },
  { login: 'victor', id: 16 },
  { login: 'walter', id: 17 },
]

const avatar = id => `https://avatars.githubusercontent.com/u/${id}?v=4`
const person = login => {
  const p = PEOPLE.find(x => x.login === login) || PEOPLE[0]
  return { login: p.login, id: p.id, avatar_url: avatar(p.id), html_url: `https://github.com/${p.login}` }
}

const ORG = {
  login: 'acme-org',
  id: 1,
  name: 'Acme Organization',
  description: 'Tools for building resilient systems.',
  avatar_url: avatar(1),
  html_url: 'https://github.com/acme-org',
  url: 'https://api.github.com/orgs/acme-org',
  blog: 'https://acme.example.com',
  location: 'San Francisco, CA',
  email: 'opensource@acme.example.com',
  public_repos: 12,
  type: 'Organization',
  created_at: '2018-04-12T00:00:00Z',
}

const LICENSES = {
  mit: { key: 'mit', name: 'MIT License', spdx_id: 'MIT', url: 'https://api.github.com/licenses/mit' },
  apache: { key: 'apache-2.0', name: 'Apache License 2.0', spdx_id: 'Apache-2.0', url: 'https://api.github.com/licenses/apache-2.0' },
  bsd: { key: 'bsd-3-clause', name: 'BSD 3-Clause "New" or "Revised" License', spdx_id: 'BSD-3-Clause', url: 'https://api.github.com/licenses/bsd-3-clause' },
  mpl: { key: 'mpl-2.0', name: 'Mozilla Public License 2.0', spdx_id: 'MPL-2.0', url: 'https://api.github.com/licenses/mpl-2.0' },
}

// name, language, stars, forks, open issues, created days ago, pushed days ago,
// license key (or null), contributors, flags
const REPO_SPECS = [
  ['core-engine', 'TypeScript', 4820, 412, 18, 2200, 2, 'mit', ['alice:720', 'bob:310', 'carol:240', 'dave:130', 'erin:90', 'frank:60'], {}],
  ['web-dashboard', 'JavaScript', 2310, 198, 9, 1700, 5, 'apache', ['grace:540', 'alice:260', 'heidi:210', 'judy:150', 'bob:90'], {}],
  ['api-gateway', 'Go', 1740, 156, 12, 1900, 12, 'mit', ['bob:260', 'carol:240', 'dave:220', 'erin:200', 'ivan:180', 'frank:160', 'oscar:140', 'trent:120'], {}],
  ['design-system', 'TypeScript', 1290, 88, 6, 1300, 25, 'mit', ['judy:300', 'grace:260', 'mallory:180', 'peggy:140', 'alice:120'], {}],
  ['cli-tool', 'Rust', 980, 64, 4, 1050, 45, 'apache', ['carol:380', 'dave:160', 'erin:120', 'ivan:80'], {}],
  ['ml-toolkit', 'Python', 760, 92, 15, 900, 60, 'bsd', ['ivan:240', 'mallory:220', 'oscar:200', 'trent:180', 'victor:160', 'alice:100'], {}],
  ['data-pipeline', 'Python', 540, 47, 7, 800, 80, null, ['frank:200', 'bob:180', 'heidi:160', 'walter:140', 'grace:100'], {}],
  ['auth-service', 'Go', 430, 38, 11, 1500, 120, 'apache', ['bob:420', 'alice:180', 'carol:120', 'dave:60'], {}],
  ['mobile-app', 'Kotlin', 380, 29, 5, 620, 150, null, ['erin:180', 'peggy:150', 'judy:120', 'heidi:90', 'mallory:60'], {}],
  ['docs-site', 'MDX', 210, 34, 2, 500, 200, null, ['carol:90', 'grace:70', 'alice:50', 'trent:30'], {}],
  ['legacy-portal', 'JavaScript', 88, 12, 24, 3000, 400, null, ['alice:120', 'bob:80'], { archived: true }],
  ['status-page', 'Svelte', 42, 5, 0, 120, 10, 'mit', ['trent:40', 'oscar:30', 'victor:20'], {}],
]

const DESCRIPTIONS = {
  'core-engine': 'Core analytics engine for event-scale workloads',
  'web-dashboard': 'Frontend dashboard with realtime visualizations',
  'api-gateway': 'Edge gateway with auth, rate limits, and routing',
  'design-system': 'Shared Horizon UI components and design tokens',
  'cli-tool': 'Command-line toolkit for platform automation',
  'ml-toolkit': 'Training and evaluation utilities for ML pipelines',
  'data-pipeline': 'Streaming ETL jobs and warehouse connectors',
  'auth-service': 'OAuth and session management service',
  'mobile-app': 'Kotlin Multiplatform companion application',
  'docs-site': 'Product documentation and API reference',
  'legacy-portal': 'Archived customer portal (read-only)',
  'status-page': 'Public service status and incident history',
}

const TOPICS = {
  TypeScript: ['typescript', 'react', 'vite'],
  JavaScript: ['javascript', 'nodejs'],
  Go: ['go', 'grpc', 'microservices'],
  Rust: ['rust', 'cli'],
  Python: ['python', 'data'],
  Kotlin: ['kotlin', 'multiplatform'],
  MDX: ['documentation'],
  HCL: ['terraform', 'infrastructure'],
  Svelte: ['svelte', 'status'],
}

function buildRepos() {
  return REPO_SPECS.map((spec, index) => {
    const [name, language, stars, forks, openIssues, createdDays, pushedDays, licenseKey, contributors, flags] = spec
    return {
      id: 1000 + index,
      name,
      full_name: `acme-org/${name}`,
      description: DESCRIPTIONS[name],
      html_url: `https://github.com/acme-org/${name}`,
      url: `https://api.github.com/repos/acme-org/${name}`,
      homepage: `https://acme.example.com/${name}`,
      private: false,
      fork: false,
      archived: !!flags.archived,
      visibility: 'public',
      default_branch: 'main',
      language,
      license: licenseKey ? LICENSES[licenseKey] : null,
      stargazers_count: stars,
      forks_count: forks,
      watchers_count: Math.round(stars * 0.7),
      open_issues_count: openIssues,
      created_at: daysAgo(createdDays),
      updated_at: daysAgo(Math.max(1, pushedDays - 1)),
      pushed_at: daysAgo(pushedDays),
      topics: TOPICS[language] || [],
      _contributors: contributors,
    }
  })
}

function buildContributors(repo) {
  return repo._contributors.map(entry => {
    const [login, count] = entry.split(':')
    return { ...person(login), contributions: Number(count), type: 'User', site_admin: false }
  })
}

const ISSUE_TITLES = [
  'Fix race condition in worker pool',
  'Add dark mode support to settings',
  'Memory leak in cache layer',
  'Update dependencies to latest versions',
  'Improve error messages for API failures',
  'Add retry with exponential backoff',
  'Refactor authentication middleware',
  'Document deployment process',
  'Flaky test in CI pipeline',
  'Support pagination in CLI output',
  'Handle rate limit responses gracefully',
  'Add OpenTelemetry tracing',
  'Investigate slow query on dashboard',
  'Migrate to ESM modules',
  'Add integration tests for webhooks',
  'Improve accessibility of navigation',
]

const PR_TITLES = [
  'feat: add streaming response support',
  'fix: prevent duplicate webhook delivery',
  'chore: bump dependencies',
  'feat: introduce usage metrics endpoint',
  'fix: correct timezone handling in reports',
  'refactor: simplify connection pooling',
  'docs: update API reference examples',
  'feat: add CSV export for contributors',
  'fix: resolve hydration mismatch',
  'perf: cache repository metadata',
]

const LABEL_SETS = [
  [{ name: 'bug', color: 'd73a4a' }],
  [{ name: 'enhancement', color: 'a2eeef' }],
  [{ name: 'documentation', color: '0075ca' }],
  [{ name: 'good first issue', color: '7057ff' }],
  [{ name: 'bug', color: 'd73a4a' }, { name: 'priority: high', color: 'b60205' }],
  [],
]

function buildIssues(repo, repoIndex) {
  const issues = []
  const count = 8 + (repoIndex % 5)
  for (let i = 0; i < count; i++) {
    const isDeadIssue = i === 0
    const isZombiePr = i === 1 && repoIndex % 2 === 0
    const isFreshPr = i === 2 && repoIndex % 3 === 0
    const isPr = isZombiePr || isFreshPr || i % 6 === 5
    const state = isDeadIssue || isZombiePr || isFreshPr ? 'open' : (i % 3 === 0 ? 'open' : 'closed')
    const createdDays = isDeadIssue
      ? 120 + repoIndex * 7
      : isZombiePr
        ? 100 + repoIndex * 5
        : isFreshPr
          ? 20 + repoIndex
          : 5 + ((i * 37 + repoIndex * 13) % 350)
    const closedDays = state === 'closed' ? Math.max(0, createdDays - (2 + ((i * 7) % 40))) : null
    const number = repoIndex * 100 + i + 1
    const titleBase = isPr ? PR_TITLES : ISSUE_TITLES
    issues.push({
      id: repoIndex * 10000 + number,
      number,
      title: titleBase[(i + repoIndex) % titleBase.length],
      state,
      html_url: `https://github.com/acme-org/${repo.name}/${isPr ? 'pull' : 'issues'}/${number}`,
      url: `https://api.github.com/repos/acme-org/${repo.name}/issues/${number}`,
      created_at: daysAgo(createdDays),
      updated_at: daysAgo(Math.max(0, createdDays - 3)),
      closed_at: closedDays === null ? null : daysAgo(closedDays),
      user: person(PEOPLE[(i + repoIndex) % PEOPLE.length].login),
      labels: LABEL_SETS[(i + repoIndex) % LABEL_SETS.length],
      comments: (i * 3) % 12,
      repository_url: `https://api.github.com/repos/acme-org/${repo.name}`,
      ...(isPr ? { pull_request: { url: `https://api.github.com/repos/acme-org/${repo.name}/pulls/${number}`, html_url: `https://github.com/acme-org/${repo.name}/pull/${number}`, merged_at: state === 'closed' && i % 2 === 0 ? daysAgo(closedDays) : null } } : {}),
    })
  }
  return issues
}

function buildPulls(repo, repoIndex) {
  const pulls = []
  const count = 6 + (repoIndex % 4)
  for (let i = 0; i < count; i++) {
    const state = i % 4 === 0 ? 'open' : 'closed'
    const createdDays = 10 + ((i * 29 + repoIndex * 11) % 340)
    const merged = state === 'closed' && i % 3 !== 0
    const closedDays = state === 'closed' ? Math.max(0, createdDays - (1 + ((i * 3) % 10))) : null
    const number = 5000 + repoIndex * 100 + i
    pulls.push({
      id: repoIndex * 100000 + number,
      number,
      title: PR_TITLES[(i + repoIndex) % PR_TITLES.length],
      state,
      html_url: `https://github.com/acme-org/${repo.name}/pull/${number}`,
      url: `https://api.github.com/repos/acme-org/${repo.name}/pulls/${number}`,
      created_at: daysAgo(createdDays),
      updated_at: daysAgo(Math.max(0, createdDays - 1)),
      closed_at: closedDays === null ? null : daysAgo(closedDays),
      merged_at: merged && closedDays !== null ? daysAgo(closedDays) : null,
      user: person(PEOPLE[(i * 2 + repoIndex) % PEOPLE.length].login),
      base: { ref: 'main', repo: { full_name: `acme-org/${repo.name}` } },
      head: { ref: `feature/branch-${i}` },
      draft: state === 'open' && i % 5 === 0,
      additions: 40 + ((i * 83) % 900),
      deletions: 10 + ((i * 37) % 300),
      changed_files: 1 + ((i * 5) % 24),
      comments: (i * 2) % 9,
      review_decision: state === 'open' ? 'REVIEW_REQUIRED' : 'APPROVED',
    })
  }
  return pulls
}

// Deterministic avatar: colored tile with the user's initial.
function avatarSvg(id) {
  const palette = ['#0C3A78', '#2F8FD8', '#34C77B', '#E8A33C', '#8B7CF6', '#E5484D', '#56C2E6', '#EFC794']
  const numeric = Number(id) || 1
  const bg = palette[numeric % palette.length]
  const p = PEOPLE.find(x => x.id === numeric)
  const letter = (p ? p.login : 'A')[0].toUpperCase()
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">` +
    `<rect width="96" height="96" rx="18" fill="${bg}"/>` +
    `<text x="48" y="62" font-family="Arial, sans-serif" font-size="46" font-weight="700" fill="#F6F1E4" text-anchor="middle">${letter}</text>` +
    `</svg>`
}

const LOCAL_ORIGINS = ['http://127.0.0.1:5173', 'http://localhost:5173', 'http://127.0.0.1:4173', 'http://localhost:4173']

async function installDemoMocks(page, port = 5173, options = {}) {
  const latencyMs = Number(options.latencyMs) || 0
  const repos = buildRepos()
  const contributorsByRepo = Object.fromEntries(repos.map(r => [r.name, buildContributors(r)]))
  const issuesByRepo = Object.fromEntries(repos.map((r, i) => [r.name, buildIssues(r, i)]))
  const pullsByRepo = Object.fromEntries(repos.map((r, i) => [r.name, buildPulls(r, i)]))
  const publicRepos = repos.map(({ _contributors, ...repo }) => repo)

  // Contributor profiles use the search API, so index every authored item.
  const searchItems = []
  repos.forEach((repo, index) => {
    for (const issue of issuesByRepo[repo.name]) {
      searchItems.push({ ...issue, repository_url: `https://api.github.com/repos/acme-org/${repo.name}` })
    }
    for (const pull of pullsByRepo[repo.name]) {
      searchItems.push({
        ...pull,
        repository_url: `https://api.github.com/repos/acme-org/${repo.name}`,
        pull_request: {
          url: pull.url,
          html_url: pull.html_url,
          merged_at: pull.merged_at,
        },
      })
    }
  })
  const origins = [...LOCAL_ORIGINS]
  origins[2] = `http://127.0.0.1:${port}`
  origins[3] = `http://localhost:${port}`

  await page.setRequestInterception(true)
  page.on('request', req => {
    const url = req.url()
    const respond = body => req.respond({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
      headers: {
        'x-ratelimit-limit': '5000',
        'x-ratelimit-remaining': '4987',
        'x-ratelimit-used': '13',
        'x-ratelimit-resource': 'core',
        'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600),
      },
    }).catch(() => {})
    const json = body => {
      if (latencyMs > 0) setTimeout(() => respond(body), latencyMs)
      else respond(body)
    }

    if (url.startsWith('https://api.github.com')) {
      const path = url.replace('https://api.github.com', '').split('?')[0]
      if (path === '/orgs/acme-org') return json(ORG)
      if (path === '/orgs/acme-org/repos') return json(publicRepos)
      if (path === '/rate_limit') {
        return json({
          resources: { core: { limit: 5000, remaining: 4987, used: 13, reset: Math.floor(Date.now() / 1000) + 3600 } },
          rate: { limit: 5000, remaining: 4987, used: 13, reset: Math.floor(Date.now() / 1000) + 3600 },
        })
      }
      if (path === '/search/issues') {
        const query = decodeURIComponent(url.split('?')[1] || '').replace(/\+/g, ' ')
        const author = (query.match(/author:([^\s&]+)/) || [])[1]
        const mergedOnly = /is:pr\s+is:merged/.test(query)
        let items = searchItems.filter(item => !author || item.user?.login === author)
        if (mergedOnly) items = items.filter(item => item.pull_request?.merged_at)
        return json({ total_count: items.length, incomplete_results: false, items })
      }
      let m
      if ((m = path.match(/^\/repos\/acme-org\/([^/]+)\/contributors$/))) {
        return json(contributorsByRepo[m[1]] || [])
      }
      if ((m = path.match(/^\/repos\/acme-org\/([^/]+)\/issues$/))) {
        return json(issuesByRepo[m[1]] || [])
      }
      if ((m = path.match(/^\/repos\/acme-org\/([^/]+)\/pulls$/))) {
        return json(pullsByRepo[m[1]] || [])
      }
      return json([])
    }
    if (url.startsWith('https://avatars.githubusercontent.com')) {
      const m = url.match(/\/u\/(\d+)/)
      return req.respond({ status: 200, contentType: 'image/svg+xml', body: avatarSvg(m ? m[1] : 1) }).catch(() => {})
    }
    if (origins.some(origin => url.startsWith(origin)) || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('ws:')) {
      return req.continue().catch(() => {})
    }
    return req.abort().catch(() => {})
  })
}

module.exports = { installDemoMocks, ORG, REPO_SPECS, PEOPLE }
