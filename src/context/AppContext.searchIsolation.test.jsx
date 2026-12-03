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

function deferred() {
  let resolve
  const promise = new Promise(res => { resolve = res })
  return { promise, resolve }
}

function SearchHarness() {
  const {
    explore,
    orgs,
    model,
    issuesData,
    pullsData,
    loading,
    govLoading,
    advanceAnalyticsLoading,
    isComplete,
    auditComplete,
    advanceAnalyticsComplete,
    totalRepo,
    lastOrgNames,
    hydrating,
    analysisCoverage,
  } = useApp()

  return (
    <div>
      <button onClick={() => explore(['old-org'])}>Search old</button>
      <button onClick={() => explore(['new-org'])}>Search new</button>
      <span data-testid="hydrating">{String(hydrating)}</span>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="secondary-loading">
        {String(govLoading || advanceAnalyticsLoading)}
      </span>
      <span data-testid="orgs">{orgs.map(org => org.login).join(',')}</span>
      <span data-testid="model-org">{model?.allRepos?.[0]?.orgLogin || 'none'}</span>
      <span data-testid="issues">{Object.keys(issuesData).sort().join(',')}</span>
      <span data-testid="pulls">{Object.keys(pullsData).sort().join(',')}</span>
      <span data-testid="total-repos">{totalRepo}</span>
      <span data-testid="last-orgs">{lastOrgNames.join(',')}</span>
      <span data-testid="completion">
        {String(isComplete)}/{String(auditComplete)}/{String(advanceAnalyticsComplete)}
      </span>
      <span data-testid="pull-coverage">{analysisCoverage.pulls.status}</span>
    </div>
  )
}

function repo(name, orgLogin) {
  return {
    name,
    orgLogin,
    stargazers_count: 1,
    forks_count: 0,
    open_issues_count: 0,
  }
}

describe('AppProvider search isolation', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    cacheMocks.saveAnalysis.mockResolvedValue(true)
    githubMocks.fetchRateLimit.mockResolvedValue(null)
    githubMocks.fetchContributors.mockResolvedValue([])
  })

  it('clears prior issue and pull results before persisting a new search', async () => {
    const oldRepo = repo('old-repo', 'old-org')
    cacheMocks.loadAnalysis.mockResolvedValue({
      orgs: [{ login: 'old-org', public_repos: 1 }],
      model: { allRepos: [oldRepo], totalRepos: [oldRepo], contributors: [] },
      totalRepo: 1,
      lastOrgNames: ['old-org'],
      issuesData: { 'old-org/old-repo': [{ id: 1 }] },
      pullsData: { 'old-org/old-repo': [{ id: 2 }] },
      isComplete: true,
      auditComplete: true,
      advanceAnalyticsComplete: true,
    })

    const newOrg = deferred()
    githubMocks.fetchOrg.mockReturnValue(newOrg.promise)
    githubMocks.fetchRepos.mockResolvedValue([repo('new-repo')])

    render(
      <AppProvider>
        <SearchHarness />
      </AppProvider>
    )

    await waitFor(() => expect(screen.getByTestId('model-org')).toHaveTextContent('old-org'))
    expect(screen.getByTestId('issues')).toHaveTextContent('old-org/old-repo')
    expect(screen.getByTestId('pulls')).toHaveTextContent('old-org/old-repo')

    await userEvent.click(screen.getByRole('button', { name: 'Search new' }))

    expect(screen.getByTestId('model-org')).toHaveTextContent('none')
    expect(screen.getByTestId('orgs')).toBeEmptyDOMElement()
    expect(screen.getByTestId('issues')).toBeEmptyDOMElement()
    expect(screen.getByTestId('pulls')).toBeEmptyDOMElement()
    expect(screen.getByTestId('total-repos')).toHaveTextContent('0')
    expect(screen.getByTestId('last-orgs')).toHaveTextContent('new-org')
    expect(screen.getByTestId('completion')).toHaveTextContent('false/false/false')
    expect(screen.getByTestId('pull-coverage')).toHaveTextContent('idle')
    expect(screen.getByTestId('loading')).toHaveTextContent('true')
    expect(screen.getByTestId('secondary-loading')).toHaveTextContent('false')

    await act(async () => {
      newOrg.resolve({ login: 'new-org', public_repos: 1 })
      await newOrg.promise
    })

    await waitFor(() => expect(screen.getByTestId('model-org')).toHaveTextContent('new-org'))
    await waitFor(() => expect(cacheMocks.saveAnalysis).toHaveBeenCalled())

    const [saved] = cacheMocks.saveAnalysis.mock.calls.at(-1)
    expect(saved.orgs.map(org => org.login)).toEqual(['new-org'])
    expect(saved.model.allRepos.map(item => item.orgLogin)).toEqual(['new-org'])
    expect(saved.issuesData).toEqual({})
    expect(saved.pullsData).toEqual({})
  })

  it('ignores an older search that resolves after a newer search', async () => {
    cacheMocks.loadAnalysis.mockResolvedValue(null)
    const oldRepos = deferred()

    githubMocks.fetchOrg.mockImplementation(org =>
      Promise.resolve({ login: org, public_repos: 1 })
    )
    githubMocks.fetchRepos.mockImplementation(org =>
      org === 'old-org'
        ? oldRepos.promise
        : Promise.resolve([repo('new-repo')])
    )

    render(
      <AppProvider>
        <SearchHarness />
      </AppProvider>
    )

    await waitFor(() => expect(screen.getByTestId('hydrating')).toHaveTextContent('false'))
    await userEvent.click(screen.getByRole('button', { name: 'Search old' }))
    await waitFor(() => {
      expect(githubMocks.fetchRepos).toHaveBeenCalledWith('old-org', 1, '')
    })

    await userEvent.click(screen.getByRole('button', { name: 'Search new' }))
    await waitFor(() => expect(screen.getByTestId('model-org')).toHaveTextContent('new-org'))
    expect(screen.getByTestId('loading')).toHaveTextContent('false')

    await act(async () => {
      oldRepos.resolve([repo('old-repo')])
      await oldRepos.promise
    })

    expect(githubMocks.fetchContributors).not.toHaveBeenCalledWith(
      'old-org',
      'old-repo',
      ''
    )
    expect(screen.getByTestId('model-org')).toHaveTextContent('new-org')
    expect(screen.getByTestId('orgs')).toHaveTextContent('new-org')
    expect(screen.getByTestId('last-orgs')).toHaveTextContent('new-org')
    expect(screen.getByTestId('loading')).toHaveTextContent('false')
    expect(JSON.parse(localStorage.getItem('re_recent'))).toEqual(['new-org'])

    await waitFor(() => expect(cacheMocks.saveAnalysis).toHaveBeenCalled())
    for (const [saved] of cacheMocks.saveAnalysis.mock.calls) {
      expect(saved.orgs.map(org => org.login)).toEqual(['new-org'])
      expect(saved.model.allRepos.map(item => item.orgLogin)).toEqual(['new-org'])
    }
  })
})
