import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProvider, useApp } from './AppContext'

const cacheMocks = vi.hoisted(() => ({
  loadAnalysis: vi.fn(),
  saveAnalysis: vi.fn().mockResolvedValue(true),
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

function modelRecord(label) {
  return {
    model: { label, allRepos: [], totalRepos: [] },
    orgs: [{ login: label }],
    totalRepo: 1,
    lastOrgNames: [label],
  }
}

function AuthHarness({ nextToken }) {
  const { pat, model, hydrating, savePat } = useApp()

  return (
    <div>
      <div data-testid="pat">{pat || 'anonymous'}</div>
      <div data-testid="hydration">{hydrating ? 'hydrating' : 'ready'}</div>
      {model && <div data-testid="model">{model.label}</div>}
      <button onClick={() => savePat(nextToken)}>Change authentication</button>
    </div>
  )
}

function InFlightHarness() {
  const { pat, model, loading, explore, savePat } = useApp()

  return (
    <div>
      <div data-testid="pat">{pat || 'anonymous'}</div>
      <div data-testid="loading">{loading ? 'loading' : 'idle'}</div>
      {model && <div data-testid="model">loaded</div>}
      <button onClick={() => explore(['private-org'])}>Explore private org</button>
      <button onClick={() => savePat('')}>Delete PAT</button>
    </div>
  )
}

describe('AppProvider authentication transitions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    cacheMocks.saveAnalysis.mockResolvedValue(true)
    githubMocks.fetchRateLimit.mockResolvedValue(null)
  })

  it.each([
    {
      name: 'anonymous-to-PAT',
      initialToken: '',
      initialLabel: 'anonymous-analysis',
      nextToken: 'token-a',
      nextLabel: 'pat-a-analysis',
    },
    {
      name: 'PAT-to-PAT',
      initialToken: 'token-a',
      initialLabel: 'pat-a-analysis',
      nextToken: 'token-b',
      nextLabel: 'pat-b-analysis',
    },
    {
      name: 'PAT deletion',
      initialToken: 'token-a',
      initialLabel: 'private-analysis',
      nextToken: '',
      nextLabel: null,
    },
  ])('removes the previous in-memory model during $name', async ({
    initialToken, initialLabel, nextToken, nextLabel,
  }) => {
    if (initialToken) localStorage.setItem('re_pat', initialToken)

    const nextLoad = deferred()
    cacheMocks.loadAnalysis.mockImplementation(token => {
      if (token === nextToken && token !== initialToken) return nextLoad.promise
      return Promise.resolve(modelRecord(initialLabel))
    })

    render(
      <AppProvider>
        <AuthHarness nextToken={nextToken} />
      </AppProvider>
    )

    expect(await screen.findByText(initialLabel)).toBeInTheDocument()
    expect(screen.getByTestId('hydration')).toHaveTextContent('ready')

    await userEvent.click(screen.getByRole('button', { name: 'Change authentication' }))

    expect(screen.queryByText(initialLabel)).not.toBeInTheDocument()
    expect(screen.queryByTestId('model')).not.toBeInTheDocument()
    expect(screen.getByTestId('hydration')).toHaveTextContent('hydrating')
    expect(screen.getByTestId('pat')).toHaveTextContent(nextToken || 'anonymous')
    expect(cacheMocks.loadAnalysis).toHaveBeenLastCalledWith(nextToken)

    await act(async () => {
      nextLoad.resolve(nextLabel ? modelRecord(nextLabel) : null)
      await nextLoad.promise
    })

    await waitFor(() => expect(screen.getByTestId('hydration')).toHaveTextContent('ready'))
    if (nextLabel) {
      expect(screen.getByTestId('model')).toHaveTextContent(nextLabel)
    } else {
      expect(screen.queryByTestId('model')).not.toBeInTheDocument()
    }
  })

  it('ignores an old PAT request that finishes after deletion', async () => {
    localStorage.setItem('re_pat', 'token-a')
    cacheMocks.loadAnalysis.mockResolvedValue(null)
    const oldRequest = deferred()
    githubMocks.fetchOrg.mockReturnValue(oldRequest.promise)

    render(
      <AppProvider>
        <InFlightHarness />
      </AppProvider>
    )

    await waitFor(() => expect(cacheMocks.loadAnalysis).toHaveBeenCalledWith('token-a'))
    await userEvent.click(screen.getByRole('button', { name: 'Explore private org' }))
    expect(screen.getByTestId('loading')).toHaveTextContent('loading')

    await userEvent.click(screen.getByRole('button', { name: 'Delete PAT' }))
    expect(screen.getByTestId('pat')).toHaveTextContent('anonymous')
    expect(screen.getByTestId('loading')).toHaveTextContent('idle')

    await act(async () => {
      oldRequest.resolve({ login: 'private-org', public_repos: 1 })
      await oldRequest.promise
    })

    expect(screen.queryByTestId('model')).not.toBeInTheDocument()
    expect(githubMocks.fetchRepos).not.toHaveBeenCalled()
    expect(cacheMocks.saveAnalysis).not.toHaveBeenCalled()
  })
})
