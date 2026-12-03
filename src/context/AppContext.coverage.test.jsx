import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProvider, useApp } from './AppContext'

const cacheMocks = vi.hoisted(() => ({
  loadAnalysis: vi.fn(),
  saveAnalysis: vi.fn(),
}))

const githubMocks = vi.hoisted(() => ({
  fetchOrg: vi.fn(),
  fetchRepos: vi.fn(),
  fetchContributors: vi.fn(),
  fetchIssues: vi.fn(),
  fetchRateLimit: vi.fn(),
  fetchPulls: vi.fn(),
}))

vi.mock('../services/cache', () => cacheMocks)
vi.mock('../services/github', () => githubMocks)

function CoverageHarness() {
  const {
    explore,
    runFullAnalytics,
    model,
    issuesData,
    pullsData,
    isComplete,
    auditComplete,
    advanceAnalyticsComplete,
    analysisCoverage,
    analysisStatuses,
    govLoading,
    advanceAnalyticsLoading,
  } = useApp()

  return (
    <div>
      <button onClick={() => explore(['test-org'])}>Explore</button>
      <button onClick={runFullAnalytics}>Run analytics</button>
      <span data-testid="model">{model ? 'loaded' : 'none'}</span>
      <span data-testid="base-complete">{String(isComplete)}</span>
      <span data-testid="audit-complete">{String(auditComplete)}</span>
      <span data-testid="pulls-complete">{String(advanceAnalyticsComplete)}</span>
      <span data-testid="base-status">{analysisStatuses.base}</span>
      <span data-testid="analytics-status">{analysisStatuses.analytics}</span>
      <span data-testid="issues-coverage">
        {analysisCoverage.issues.completed}/{analysisCoverage.issues.total}
      </span>
      <span data-testid="pulls-coverage">
        {analysisCoverage.pulls.completed}/{analysisCoverage.pulls.total}
      </span>
      <span data-testid="issues-keys">{Object.keys(issuesData).sort().join(',')}</span>
      <span data-testid="pulls-keys">{Object.keys(pullsData).sort().join(',')}</span>
      <span data-testid="analytics-loading">
        {String(govLoading || advanceAnalyticsLoading)}
      </span>
    </div>
  )
}

const repos = [
  { name: 'repo-a', stargazers_count: 2, forks_count: 0, open_issues_count: 1 },
  { name: 'repo-b', stargazers_count: 1, forks_count: 0, open_issues_count: 0 },
]

describe('AppContext resource coverage', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('re_pat', 'test-pat-token')
    vi.clearAllMocks()

    cacheMocks.loadAnalysis.mockResolvedValue(null)
    cacheMocks.saveAnalysis.mockResolvedValue(true)
    githubMocks.fetchRateLimit.mockResolvedValue(null)
    githubMocks.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: 2 })
    githubMocks.fetchRepos.mockResolvedValue(repos)
    githubMocks.fetchContributors.mockResolvedValue([])
  })

  it('keeps successful issue and PR data but reports every failed endpoint as partial', async () => {
    githubMocks.fetchIssues.mockImplementation((_org, repo) =>
      repo === 'repo-a'
        ? Promise.resolve([{ id: 1, state: 'open', created_at: '2025-01-01' }])
        : Promise.reject(new Error('Network error: connection reset'))
    )
    githubMocks.fetchPulls.mockImplementation((_org, repo) =>
      repo === 'repo-b'
        ? Promise.resolve([{ id: 2, state: 'closed', created_at: '2025-01-01' }])
        : Promise.reject(new Error('HTTP_403'))
    )

    render(
      <AppProvider>
        <CoverageHarness />
      </AppProvider>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Explore' }))
    await waitFor(() => expect(screen.getByTestId('model')).toHaveTextContent('loaded'))
    expect(screen.getByTestId('base-complete')).toHaveTextContent('true')

    await userEvent.click(screen.getByRole('button', { name: 'Run analytics' }))
    await waitFor(() => expect(screen.getByTestId('analytics-loading')).toHaveTextContent('false'))

    expect(screen.getByTestId('issues-coverage')).toHaveTextContent('1/2')
    expect(screen.getByTestId('pulls-coverage')).toHaveTextContent('1/2')
    expect(screen.getByTestId('issues-keys')).toHaveTextContent('test-org/repo-a')
    expect(screen.getByTestId('pulls-keys')).toHaveTextContent('test-org/repo-b')
    expect(screen.getByTestId('audit-complete')).toHaveTextContent('false')
    expect(screen.getByTestId('pulls-complete')).toHaveTextContent('false')
    expect(screen.getByTestId('analytics-status')).toHaveTextContent('partial')
  })

  it('marks issue and PR analysis complete only when every required endpoint completes', async () => {
    githubMocks.fetchIssues.mockResolvedValue([])
    githubMocks.fetchPulls.mockResolvedValue([])

    render(
      <AppProvider>
        <CoverageHarness />
      </AppProvider>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Explore' }))
    await waitFor(() => expect(screen.getByTestId('base-complete')).toHaveTextContent('true'))
    await userEvent.click(screen.getByRole('button', { name: 'Run analytics' }))

    await waitFor(() => expect(screen.getByTestId('analytics-status')).toHaveTextContent('complete'))
    expect(screen.getByTestId('issues-coverage')).toHaveTextContent('2/2')
    expect(screen.getByTestId('pulls-coverage')).toHaveTextContent('2/2')
    expect(screen.getByTestId('audit-complete')).toHaveTextContent('true')
    expect(screen.getByTestId('pulls-complete')).toHaveTextContent('true')
  })

  it('does not trust complete booleans from a legacy cache with no coverage record', async () => {
    const cachedRepos = repos.map(repo => ({ ...repo, orgLogin: 'test-org' }))
    cacheMocks.loadAnalysis.mockResolvedValue({
      orgs: [{ login: 'test-org', public_repos: 2 }],
      model: { allRepos: cachedRepos, totalRepos: cachedRepos, contributors: [] },
      totalRepo: 2,
      lastOrgNames: ['test-org'],
      issuesData: { 'test-org/repo-a': [] },
      pullsData: { 'test-org/repo-a': [] },
      isComplete: true,
      auditComplete: true,
      advanceAnalyticsComplete: true,
    })

    render(
      <AppProvider>
        <CoverageHarness />
      </AppProvider>
    )

    await waitFor(() => expect(screen.getByTestId('model')).toHaveTextContent('loaded'))
    expect(screen.getByTestId('base-complete')).toHaveTextContent('false')
    expect(screen.getByTestId('audit-complete')).toHaveTextContent('false')
    expect(screen.getByTestId('pulls-complete')).toHaveTextContent('false')
    expect(screen.getByTestId('base-status')).toHaveTextContent('partial')
    expect(screen.getByTestId('analytics-status')).toHaveTextContent('partial')
  })

  it('counts repositories skipped after a rate limit instead of dropping them', async () => {
    const sixRepos = Array.from({ length: 6 }, (_, index) => ({
      name: `repo-${index + 1}`,
      stargazers_count: 6 - index,
    }))
    githubMocks.fetchOrg.mockResolvedValue({ login: 'test-org', public_repos: 6 })
    githubMocks.fetchRepos.mockResolvedValue(sixRepos)
    githubMocks.fetchIssues.mockImplementation((_org, repo) =>
      repo === 'repo-1' ? Promise.reject(new Error('RATE_LIMIT')) : Promise.resolve([])
    )
    githubMocks.fetchPulls.mockResolvedValue([])

    render(
      <AppProvider>
        <CoverageHarness />
      </AppProvider>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Explore' }))
    await waitFor(() => expect(screen.getByTestId('base-complete')).toHaveTextContent('true'))

    await act(async () => {
      screen.getByRole('button', { name: 'Run analytics' }).click()
    })
    await waitFor(() => expect(screen.getByTestId('analytics-loading')).toHaveTextContent('false'))

    expect(screen.getByTestId('issues-coverage')).toHaveTextContent('4/6')
    expect(githubMocks.fetchIssues).toHaveBeenCalledTimes(5)
    expect(screen.getByTestId('audit-complete')).toHaveTextContent('false')
    expect(screen.getByTestId('analytics-status')).toHaveTextContent('partial')
  })
})
