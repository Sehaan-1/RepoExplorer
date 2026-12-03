import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AppProvider, useApp } from './AppContext'
import * as github from '../services/github'

vi.mock('../services/cache', () => ({
  loadAnalysis: vi.fn().mockResolvedValue(null),
  saveAnalysis: vi.fn().mockResolvedValue(true),
}))

vi.mock('../services/github', () => ({
  fetchOrg: vi.fn(),
  fetchRepos: vi.fn(),
  fetchContributors: vi.fn(),
  fetchIssues: vi.fn(),
  fetchRateLimit: vi.fn(),
  fetchPulls: vi.fn(),
}))

function deferred() {
  let resolve
  const promise = new Promise(res => { resolve = res })
  return { promise, resolve }
}

function TestExplorer({ orgNames = ['test-org'] }) {
  const {
    explore,
    error,
    loading,
    loadMsg,
    model,
    isComplete,
    analysisCoverage,
    analysisStatuses,
    pat,
    savePat,
  } = useApp()
  return (
    <div>
      <button onClick={() => explore(orgNames)}>Explore</button>
      <button onClick={() => savePat('replacement-token')}>Replace PAT</button>
      <span data-testid="pat">{pat || 'anonymous'}</span>
      {loading && <span data-testid="loading">Loading...</span>}
      <span data-testid="load-message">{loadMsg}</span>
      {error && <span data-testid="error-message">{error}</span>}
      {model && <span data-testid="model-loaded">Model Loaded</span>}
      <span data-testid="model-organizations">
        {[...new Set(model?.totalRepos?.map(repo => repo.orgLogin) || [])].sort().join(',')}
      </span>
      <span data-testid="repository-details">
        {model?.totalRepos?.map(repo =>
          `${repo.orgLogin}/${repo.name}:${repo.contributorDataStatus}:${repo.healthScore ?? 'unknown'}`
        ).sort().join('|') || ''}
      </span>
      <span data-testid="contributor-links">
        {model?.contributors?.flatMap(contributor =>
          contributor.repos.map(repo => `${contributor.login}:${repo.org}/${repo.name}`)
        ).sort().join('|') || ''}
      </span>
      <span data-testid="scored-repositories">
        {model?.totalRepos?.filter(repo => repo.contributorDataStatus === 'complete').length || 0}
      </span>
      <span data-testid="unscored-repositories">
        {model?.totalRepos?.filter(repo => repo.healthScore === null).length || 0}
      </span>
      <span data-testid="complete">{String(isComplete)}</span>
      <span data-testid="status">{analysisStatuses.base}</span>
      <span data-testid="repo-coverage">
        {analysisCoverage.repositories.completed}/{analysisCoverage.repositories.total}
      </span>
      <span data-testid="contributor-coverage">
        {analysisCoverage.contributors.completed}/{analysisCoverage.contributors.total}
      </span>
      <span data-testid="contributor-failures">
        {analysisCoverage.contributors.failures.map(failure => failure.code).join(',')}
      </span>
      <span data-testid="contributor-failure-details">
        {analysisCoverage.contributors.failures.map(failure =>
          `${failure.target}:${failure.code}`
        ).join(',')}
      </span>
      <span data-testid="contributor-truncations">
        {analysisCoverage.contributors.truncations.map(truncation =>
          `${truncation.target}:${truncation.fetched}/${truncation.maxEntries}`
        ).join(',')}
      </span>
    </div>
  )
}

describe('AppContext explore integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('correctly reports rate limit error instead of "No valid organizations found" when fetchOrg hits rate limit', async () => {
    github.fetchOrg.mockRejectedValue(new Error('RATE_LIMIT'))

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    const errorEl = await screen.findByTestId('error-message')
    expect(errorEl.textContent).toBe('GitHub API rate limit reached. Add a PAT in Settings for 5,000 req/hr.')
    expect(errorEl.textContent).not.toBe('No valid organizations found. Check the names and try again.')
    expect(screen.queryByTestId('model-loaded')).not.toBeInTheDocument()
  })

  it('shows actionable refresh rate limit message when PAT is configured', async () => {
    localStorage.setItem('re_pat', 'test-pat-token')
    github.fetchOrg.mockRejectedValue(new Error('RATE_LIMIT'))

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    const errorEl = await screen.findByTestId('error-message')
    expect(errorEl.textContent).toBe('GitHub API rate limit reached. Please wait for your quota to refresh.')
    expect(screen.queryByTestId('model-loaded')).not.toBeInTheDocument()
  })

  it('reports "No valid organizations found" when organization truly does not exist (NOT_FOUND)', async () => {
    github.fetchOrg.mockRejectedValue(new Error('NOT_FOUND'))

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    const errorEl = await screen.findByTestId('error-message')
    expect(errorEl.textContent).toBe('No valid organizations found. Check the names and try again.')
    expect(screen.queryByTestId('model-loaded')).not.toBeInTheDocument()
  })

  it('propagates unexpected API failures instead of masking as "No valid organizations found"', async () => {
    github.fetchOrg.mockRejectedValue(new Error('Network error: connection reset'))

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    const errorEl = await screen.findByTestId('error-message')
    expect(errorEl.textContent).toBe('Network error: connection reset')
    expect(errorEl.textContent).not.toBe('No valid organizations found. Check the names and try again.')
    expect(screen.queryByTestId('model-loaded')).not.toBeInTheDocument()
  })

  it('reports rate limit error when fetchRepos hits rate limit', async () => {
    github.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: 1 })
    github.fetchRepos.mockRejectedValue(new Error('RATE_LIMIT'))

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    const errorEl = await screen.findByTestId('error-message')
    expect(errorEl.textContent).toBe('GitHub API rate limit reached. Add a PAT in Settings for 5,000 req/hr.')
    expect(screen.queryByTestId('model-loaded')).not.toBeInTheDocument()
  })

  it('keeps usable repository data but marks contributor rate-limit results partial', async () => {
    github.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: 1 })
    github.fetchRepos.mockResolvedValue([{ name: 'test-repo' }])
    github.fetchContributors.mockRejectedValue(new Error('RATE_LIMIT'))

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(screen.queryByTestId('error-message')).not.toBeInTheDocument()
    expect(screen.getByTestId('complete')).toHaveTextContent('false')
    expect(screen.getByTestId('status')).toHaveTextContent('partial')
    expect(screen.getByTestId('contributor-coverage')).toHaveTextContent('0/1')
  })

  it('retains successful contributor data when another request in the same batch fails', async () => {
    localStorage.setItem('re_pat', 'test-pat-token')
    const repos = [
      { name: 'repo-a', stargazers_count: 3, pushed_at: '2026-01-01T00:00:00Z' },
      { name: 'repo-b', stargazers_count: 2, pushed_at: '2026-01-01T00:00:00Z' },
      { name: 'repo-c', stargazers_count: 1, pushed_at: '2026-01-01T00:00:00Z' },
    ]
    github.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: repos.length })
    github.fetchRepos.mockResolvedValue(repos)
    github.fetchContributors.mockImplementation((_org, repo) => {
      if (repo === 'repo-b') return Promise.reject(new Error('HTTP_403'))
      if (repo === 'repo-a') {
        return Promise.resolve([{ login: 'alice', contributions: 7 }])
      }
      return Promise.resolve([])
    })

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(github.fetchContributors).toHaveBeenCalledTimes(3)
    expect(screen.getByTestId('contributor-coverage')).toHaveTextContent('2/3')
    expect(screen.getByTestId('contributor-failure-details')).toHaveTextContent(
      'test-org/repo-b:HTTP_403'
    )
    expect(screen.getByTestId('repository-details')).toHaveTextContent(
      'test-org/repo-a:complete:'
    )
    expect(screen.getByTestId('repository-details')).toHaveTextContent(
      'test-org/repo-b:missing:unknown'
    )
    expect(screen.getByTestId('repository-details')).toHaveTextContent(
      'test-org/repo-c:complete:'
    )
    expect(screen.getByTestId('contributor-links')).toHaveTextContent(
      'alice:test-org/repo-a'
    )
    expect(screen.getByTestId('complete')).toHaveTextContent('false')
    expect(screen.getByTestId('status')).toHaveTextContent('partial')
  })

  it('leaves repositories outside the anonymous contributor sample explicitly unscored', async () => {
    const repos = Array.from({ length: 12 }, (_, index) => ({
      name: `repo-${index + 1}`,
      stargazers_count: 12 - index,
      pushed_at: new Date().toISOString(),
      open_issues_count: 0,
    }))
    github.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: repos.length })
    github.fetchRepos.mockResolvedValue(repos)
    github.fetchContributors.mockResolvedValue([])

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(github.fetchContributors).toHaveBeenCalledTimes(10)
    expect(screen.getByTestId('contributor-coverage')).toHaveTextContent('10/10')
    expect(screen.getByTestId('scored-repositories')).toHaveTextContent('10')
    expect(screen.getByTestId('unscored-repositories')).toHaveTextContent('2')
  })

  it('bounds authenticated contributor concurrency and reports batch progress', async () => {
    localStorage.setItem('re_pat', 'test-pat-token')
    const repos = Array.from({ length: 12 }, (_, index) => ({
      name: `repo-${index + 1}`,
      stargazers_count: 12 - index,
    }))
    const pending = []
    let active = 0
    let maxActive = 0

    github.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: repos.length })
    github.fetchRepos.mockResolvedValue(repos)
    github.fetchContributors.mockImplementation(() => {
      const request = deferred()
      active += 1
      maxActive = Math.max(maxActive, active)
      pending.push({
        ...request,
        finish: () => {
          active -= 1
          request.resolve([])
        },
      })
      return request.promise
    })

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    await waitFor(() => expect(github.fetchContributors).toHaveBeenCalledTimes(5))
    expect(maxActive).toBe(5)
    expect(screen.getByTestId('load-message')).toHaveTextContent(
      'Fetching contributors... 0 of 12 repositories complete'
    )

    await act(async () => {
      const batch = pending.slice(0, 5)
      batch.forEach(request => request.finish())
      await Promise.all(batch.map(request => request.promise))
    })

    await waitFor(() => expect(github.fetchContributors).toHaveBeenCalledTimes(10))
    expect(maxActive).toBe(5)
    expect(screen.getByTestId('load-message')).toHaveTextContent(
      'Fetching contributors... 5 of 12 repositories complete'
    )

    await act(async () => {
      const batch = pending.slice(5, 10)
      batch.forEach(request => request.finish())
      await Promise.all(batch.map(request => request.promise))
    })

    await waitFor(() => expect(github.fetchContributors).toHaveBeenCalledTimes(12))
    expect(maxActive).toBe(5)
    expect(screen.getByTestId('load-message')).toHaveTextContent(
      'Fetching contributors... 10 of 12 repositories complete'
    )

    await act(async () => {
      const batch = pending.slice(10, 12)
      batch.forEach(request => request.finish())
      await Promise.all(batch.map(request => request.promise))
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(screen.getByTestId('contributor-coverage')).toHaveTextContent('12/12')
    expect(screen.getByTestId('complete')).toHaveTextContent('true')
    expect(maxActive).toBeLessThanOrEqual(5)
  })

  it('stops contributor scheduling at a rate limit and marks untouched repositories partial', async () => {
    localStorage.setItem('re_pat', 'test-pat-token')
    const repos = Array.from({ length: 12 }, (_, index) => ({
      name: `repo-${index + 1}`,
      stargazers_count: 12 - index,
    }))

    github.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: repos.length })
    github.fetchRepos.mockResolvedValue(repos)
    github.fetchContributors.mockImplementation((_org, repo) =>
      repo === 'repo-1'
        ? Promise.reject(new Error('RATE_LIMIT'))
        : Promise.resolve([])
    )

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(github.fetchContributors).toHaveBeenCalledTimes(5)
    expect(screen.getByTestId('contributor-coverage')).toHaveTextContent('4/12')
    expect(screen.getByTestId('complete')).toHaveTextContent('false')
    expect(screen.getByTestId('status')).toHaveTextContent('partial')

    const failureCodes = screen.getByTestId('contributor-failures').textContent.split(',')
    expect(failureCodes.filter(code => code === 'RATE_LIMIT')).toHaveLength(1)
    expect(failureCodes.filter(code => code === 'SKIPPED_RATE_LIMIT')).toHaveLength(7)
  })

  it('successfully loads analytical model for a valid organization search', async () => {
    github.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: 1 })
    github.fetchRepos.mockResolvedValue([{ name: 'test-repo', stargazers_count: 5, forks_count: 2, open_issues_count: 1 }])
    github.fetchContributors.mockResolvedValue([{ login: 'dev1', contributions: 10 }])

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(screen.queryByTestId('error-message')).not.toBeInTheDocument()
  })

  it('ignores a stale contributor batch when an overlapping search completes first', async () => {
    const oldContributors = deferred()
    github.fetchOrg.mockImplementation(org =>
      Promise.resolve({ login: org, public_repos: 1 })
    )
    github.fetchRepos.mockImplementation(org =>
      Promise.resolve([{ name: `${org}-repo`, stargazers_count: 1 }])
    )
    github.fetchContributors.mockImplementation(org =>
      org === 'old-org' ? oldContributors.promise : Promise.resolve([])
    )

    const view = render(
      <AppProvider>
        <TestExplorer orgNames={['old-org']} />
      </AppProvider>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Explore' }))
    await waitFor(() => {
      expect(github.fetchContributors).toHaveBeenCalledWith('old-org', 'old-org-repo', '')
    })

    view.rerender(
      <AppProvider>
        <TestExplorer orgNames={['new-org']} />
      </AppProvider>
    )
    await userEvent.click(screen.getByRole('button', { name: 'Explore' }))

    await waitFor(() => {
      expect(screen.getByTestId('model-organizations')).toHaveTextContent('new-org')
    })
    expect(github.fetchContributors).toHaveBeenCalledWith('new-org', 'new-org-repo', '')

    await act(async () => {
      oldContributors.resolve([{ login: 'stale-user', contributions: 99 }])
      await oldContributors.promise
    })

    expect(screen.getByTestId('model-organizations')).toHaveTextContent('new-org')
    expect(screen.getByTestId('repository-details')).not.toHaveTextContent('old-org')
    expect(screen.getByTestId('contributor-links')).not.toHaveTextContent('stale-user')
    expect(JSON.parse(localStorage.getItem('re_recent'))).toEqual(['new-org'])
  })

  it('discards an in-flight contributor batch when authentication changes', async () => {
    localStorage.setItem('re_pat', 'old-token')
    const oldContributors = deferred()
    github.fetchRateLimit.mockResolvedValue(null)
    github.fetchOrg.mockResolvedValue({ login: 'private-org', public_repos: 1 })
    github.fetchRepos.mockResolvedValue([{
      name: 'private-repo',
      private: true,
      stargazers_count: 1,
    }])
    github.fetchContributors.mockReturnValue(oldContributors.promise)

    render(
      <AppProvider>
        <TestExplorer orgNames={['private-org']} />
      </AppProvider>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Explore' }))
    await waitFor(() => {
      expect(github.fetchContributors).toHaveBeenCalledWith(
        'private-org',
        'private-repo',
        'old-token'
      )
    })

    await userEvent.click(screen.getByRole('button', { name: 'Replace PAT' }))
    expect(screen.getByTestId('pat')).toHaveTextContent('replacement-token')
    expect(screen.queryByTestId('model-loaded')).not.toBeInTheDocument()

    await act(async () => {
      oldContributors.resolve([{ login: 'private-user', contributions: 50 }])
      await oldContributors.promise
    })

    expect(screen.queryByTestId('model-loaded')).not.toBeInTheDocument()
    expect(screen.getByTestId('contributor-links')).toBeEmptyDOMElement()
    expect(localStorage.getItem('re_recent')).toBeNull()
  })

  it('tracks a failed organization repository list and does not call the PAT analysis complete', async () => {
    localStorage.setItem('re_pat', 'test-pat-token')
    github.fetchOrg.mockImplementation(name => Promise.resolve({ login: name, public_repos: 1 }))
    github.fetchRepos.mockImplementation(org =>
      org === 'working-org'
        ? Promise.resolve([{ name: 'repo-a', stargazers_count: 1 }])
        : Promise.reject(new Error('HTTP_403'))
    )
    github.fetchContributors.mockResolvedValue([])

    render(
      <AppProvider>
        <TestExplorer orgNames={['working-org', 'blocked-org']} />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(screen.getByTestId('repo-coverage')).toHaveTextContent('1/2')
    expect(screen.getByTestId('complete')).toHaveTextContent('false')
    expect(screen.getByTestId('status')).toHaveTextContent('partial')
  })

  it('keeps same-named repositories isolated across organizations', async () => {
    localStorage.setItem('re_pat', 'test-pat-token')
    github.fetchOrg.mockImplementation(org =>
      Promise.resolve({ login: org, public_repos: 1 })
    )
    github.fetchRepos.mockImplementation(() =>
      Promise.resolve([{ name: 'api', stargazers_count: 1 }])
    )
    github.fetchContributors.mockImplementation(org => Promise.resolve([{
      login: org === 'alpha' ? 'alice' : 'bob',
      contributions: org === 'alpha' ? 7 : 5,
    }]))

    render(
      <AppProvider>
        <TestExplorer orgNames={['alpha', 'beta']} />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(github.fetchContributors).toHaveBeenCalledWith('alpha', 'api', 'test-pat-token')
    expect(github.fetchContributors).toHaveBeenCalledWith('beta', 'api', 'test-pat-token')
    expect(screen.getByTestId('model-organizations')).toHaveTextContent('alpha,beta')
    expect(screen.getByTestId('repository-details')).toHaveTextContent('alpha/api:complete:')
    expect(screen.getByTestId('repository-details')).toHaveTextContent('beta/api:complete:')
    expect(screen.getByTestId('contributor-links')).toHaveTextContent('alice:alpha/api')
    expect(screen.getByTestId('contributor-links')).toHaveTextContent('bob:beta/api')
    expect(screen.getByTestId('contributor-coverage')).toHaveTextContent('2/2')
    expect(screen.getByTestId('complete')).toHaveTextContent('true')
  })

  it('marks an authenticated base analysis complete only when every endpoint completes', async () => {
    localStorage.setItem('re_pat', 'test-pat-token')
    github.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: 1 })
    github.fetchRepos.mockResolvedValue([{ name: 'test-repo', stargazers_count: 5 }])
    github.fetchContributors.mockResolvedValue([{ login: 'dev1', contributions: 10 }])

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(screen.getByTestId('repo-coverage')).toHaveTextContent('1/1')
    expect(screen.getByTestId('contributor-coverage')).toHaveTextContent('1/1')
    expect(screen.getByTestId('complete')).toHaveTextContent('true')
    expect(screen.getByTestId('status')).toHaveTextContent('complete')
  })

  it('analyzes a private-only organization whose public repository count is zero', async () => {
    localStorage.setItem('re_pat', 'test-pat-token')
    github.fetchOrg.mockResolvedValue({ login: 'private-org', public_repos: 0 })
    github.fetchRepos.mockResolvedValue([{
      name: 'private-repo',
      private: true,
      stargazers_count: 0,
    }])
    github.fetchContributors.mockResolvedValue([])

    render(
      <AppProvider>
        <TestExplorer orgNames={['private-org']} />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(github.fetchRepos).toHaveBeenCalledWith('private-org', 0, 'test-pat-token')
    expect(screen.getByTestId('repo-coverage')).toHaveTextContent('1/1')
    expect(screen.getByTestId('complete')).toHaveTextContent('true')
  })

  it('propagates fulfilled-but-truncated contributor pagination into model coverage', async () => {
    localStorage.setItem('re_pat', 'test-pat-token')
    github.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: 1 })
    github.fetchRepos.mockResolvedValue([{
      name: 'large-repo',
      stargazers_count: 5,
      pushed_at: '2026-01-01T00:00:00Z',
    }])
    const contributors = [{ login: 'alice', contributions: 100 }]
    Object.defineProperty(contributors, 'pagination', {
      value: {
        truncated: true,
        pagesFetched: 10,
        pageLimit: 10,
        pageSize: 100,
        maxEntries: 1000,
        limitReason: 'PAGE_LIMIT',
      },
    })
    github.fetchContributors.mockResolvedValue(contributors)

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(screen.getByTestId('contributor-coverage')).toHaveTextContent('0/1')
    expect(screen.getByTestId('contributor-truncations')).toHaveTextContent(
      'test-org/large-repo:1/1000'
    )
    expect(screen.getByTestId('repository-details')).toHaveTextContent(
      'test-org/large-repo:partial:unknown'
    )
    expect(screen.getByTestId('contributor-links')).toHaveTextContent(
      'alice:test-org/large-repo'
    )
    expect(screen.getByTestId('complete')).toHaveTextContent('false')
    expect(screen.getByTestId('status')).toHaveTextContent('partial')
  })

  it('treats a page-capped repository response as partial even when the request fulfilled', async () => {
    localStorage.setItem('re_pat', 'test-pat-token')
    github.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: 1000 })
    const repos = [{ name: 'test-repo', stargazers_count: 5 }]
    Object.defineProperty(repos, 'pagination', {
      value: { truncated: true, pagesFetched: 10, pageLimit: 10 },
    })
    github.fetchRepos.mockResolvedValue(repos)
    github.fetchContributors.mockResolvedValue([])

    render(
      <AppProvider>
        <TestExplorer />
      </AppProvider>
    )

    await act(async () => {
      screen.getByText('Explore').click()
    })

    expect(await screen.findByTestId('model-loaded')).toBeInTheDocument()
    expect(screen.getByTestId('repo-coverage')).toHaveTextContent('0/1')
    expect(screen.getByTestId('complete')).toHaveTextContent('false')
    expect(screen.getByTestId('status')).toHaveTextContent('partial')
  })
})
