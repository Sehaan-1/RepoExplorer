import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import RequireAnalysis from './RequireAnalysis'

const app = vi.hoisted(() => ({ state: {} }))

vi.mock('../context/AppContext', () => ({ useApp: () => app.state }))

function appState(overrides = {}) {
  return {
    model: null,
    loading: false,
    hydrating: false,
    orgs: [],
    lastOrgNames: [],
    explore: vi.fn(),
    loadMsg: '',
    error: '',
    pat: '',
    ...overrides,
  }
}

function renderGuarded(initialEntry = '/overview') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/" element={<div>org picker</div>} />
        <Route
          path="/overview"
          element={<RequireAnalysis><div>analysis dashboard</div></RequireAnalysis>}
        />
      </Routes>
    </MemoryRouter>
  )
}

describe('RequireAnalysis', () => {
  beforeEach(() => {
    app.state = appState()
  })

  it('redirects to the org picker when there is no analysis to show', () => {
    renderGuarded()

    expect(screen.getByText('org picker')).toBeInTheDocument()
    expect(screen.queryByText('analysis dashboard')).not.toBeInTheDocument()
  })

  it('renders the page once an analysis is loaded', () => {
    app.state = appState({ model: { totalRepos: [] } })

    renderGuarded()

    expect(screen.getByText('analysis dashboard')).toBeInTheDocument()
  })

  it('waits while the cached analysis is being restored', () => {
    app.state = appState({ hydrating: true })

    renderGuarded('/overview?org=shared-org')

    expect(screen.queryByText('org picker')).not.toBeInTheDocument()
    expect(screen.queryByText('analysis dashboard')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Load shared analysis?' }))
      .not.toBeInTheDocument()
  })

  it('keeps the page mounted while a regular explore refetches', () => {
    app.state = appState({ loading: true })

    renderGuarded()

    expect(screen.getByText('analysis dashboard')).toBeInTheDocument()
    expect(screen.queryByText('org picker')).not.toBeInTheDocument()
  })

  it('prompts a recipient with no local analysis to load the shared selection', async () => {
    app.state = appState()
    const user = userEvent.setup()

    renderGuarded('/overview?org=alpha&org=beta')

    expect(screen.getByRole('heading', { name: 'Load shared analysis?' }))
      .toBeInTheDocument()
    expect(screen.getByText(/alpha, beta/)).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(
      /private organizations require your own github pat/i
    )
    expect(screen.getByRole('note')).toHaveTextContent(
      /add an authorized pat in settings/i
    )
    expect(screen.queryByText('analysis dashboard')).not.toBeInTheDocument()
    expect(screen.queryByText('org picker')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Load shared analysis' }))

    expect(app.state.explore).toHaveBeenCalledWith(['alpha', 'beta'])
  })

  it('does not display an unrelated cached analysis for a shared URL', async () => {
    app.state = appState({
      model: { totalRepos: [{ orgLogin: 'my-org' }] },
      orgs: [{ login: 'my-org' }],
      lastOrgNames: ['my-org'],
      pat: 'configured',
    })
    const user = userEvent.setup()

    renderGuarded('/overview?org=shared-org')

    expect(screen.getByText(/currently cached analysis is for a different organization selection/i))
      .toBeInTheDocument()
    expect(screen.queryByText('analysis dashboard')).not.toBeInTheDocument()
    expect(screen.getByRole('note')).not.toHaveTextContent(
      /add an authorized pat in settings/i
    )

    await user.click(screen.getByRole('button', { name: 'Load shared analysis' }))

    expect(app.state.explore).toHaveBeenCalledWith(['shared-org'])
  })

  it('requires explicit loading even when a matching analysis is cached', async () => {
    app.state = appState({
      model: { totalRepos: [] },
      orgs: [{ login: 'Alpha' }, { login: 'beta' }],
      lastOrgNames: ['Alpha', 'beta'],
    })
    const user = userEvent.setup()

    renderGuarded('/overview?org=BETA&org=alpha')

    expect(screen.getByRole('heading', { name: 'Load shared analysis?' }))
      .toBeInTheDocument()
    expect(screen.getByText(/instead of relying on browser cache/i)).toBeInTheDocument()
    expect(screen.queryByText('analysis dashboard')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Load shared analysis' }))

    expect(app.state.explore).toHaveBeenCalledWith(['BETA', 'alpha'])
    expect(screen.getByText('analysis dashboard')).toBeInTheDocument()
  })

  it('shows progress after the requested shared selection is confirmed', async () => {
    app.state = appState({
      loading: true,
      lastOrgNames: ['shared-org'],
      loadMsg: 'Fetching organization metadata...',
    })
    const user = userEvent.setup()

    renderGuarded('/overview?org=shared-org')
    await user.click(screen.getByRole('button', { name: 'Load shared analysis' }))

    expect(screen.getByRole('status')).toHaveTextContent('Fetching organization metadata...')
    expect(screen.getByRole('button', { name: 'Loading shared analysis...' })).toBeDisabled()
    expect(screen.queryByText('analysis dashboard')).not.toBeInTheDocument()
  })

  it('does not fall through to cached data when the shared selection is malformed', () => {
    app.state = appState({
      model: { totalRepos: [] },
      orgs: [{ login: 'my-org' }],
      lastOrgNames: ['my-org'],
    })

    renderGuarded('/overview?org=')

    expect(screen.getByRole('heading', { name: 'Shared analysis link is incomplete' }))
      .toBeInTheDocument()
    expect(screen.queryByText('analysis dashboard')).not.toBeInTheDocument()
  })
})
