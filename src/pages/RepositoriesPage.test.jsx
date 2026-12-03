import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import RepositoriesPage from './RepositoriesPage'

const app = vi.hoisted(() => ({ state: {} }))
vi.mock('../context/AppContext', () => ({ useApp: () => app.state }))
vi.mock('../components/AnalysisBanner', () => ({ default: () => null }))

function repo(name, overrides = {}) {
  return {
    id: name,
    name,
    orgLogin: 'example-org',
    html_url: `https://github.com/example-org/${name}`,
    stargazers_count: 0,
    forks_count: 0,
    open_issues_count: 0,
    language: 'JavaScript',
    pushed_at: '2026-01-01T00:00:00Z',
    activityClassification: 'Active',
    ...overrides,
  }
}

function repositoryRows() {
  return within(screen.getByRole('table')).getAllByRole('row').slice(1)
}

describe('RepositoriesPage contributor coverage', () => {
  beforeEach(() => {
    app.state = {
      model: {
        totalRepos: [
          repo('missing-repo', {
            contributors: null,
            contributorDataStatus: 'missing',
            healthScore: null,
          }),
          repo('partial-repo', {
            contributors: [{ login: 'alice', contributions: 1 }],
            contributorDataStatus: 'partial',
            healthScore: null,
          }),
          repo('known-zero-score', {
            contributors: [],
            contributorDataStatus: 'complete',
            healthScore: 0,
          }),
        ],
      },
      isComplete: false,
      loading: false,
      runFullExplore: vi.fn(),
      analysisCoverage: {},
      analysisStatuses: { base: 'standard' },
      pat: '',
    }
  })

  it('shows unavailable health instead of treating missing contributors as zero', async () => {
    render(<MemoryRouter><RepositoriesPage /></MemoryRouter>)

    let rows = repositoryRows()
    expect(within(rows[0]).getByText('known-zero-score')).toBeInTheDocument()
    expect(within(rows[0]).getByRole('meter')).toHaveAccessibleName(
      'Health score 0 out of 100'
    )

    const missingRow = rows.find(row => within(row).queryByText('missing-repo'))
    expect(within(missingRow).getByText('Not available')).toBeInTheDocument()
    expect(within(missingRow).getByLabelText(/contributor data was not fetched/i)).toBeInTheDocument()
    expect(within(missingRow).queryByRole('meter')).not.toBeInTheDocument()

    const partialRow = rows.find(row => within(row).queryByText('partial-repo'))
    expect(within(partialRow).getByText('Incomplete data')).toBeInTheDocument()
    expect(within(partialRow).getByLabelText(/pagination was truncated/i)).toBeInTheDocument()

    await userEvent.click(within(screen.getByRole('table')).getByText('Health'))
    rows = repositoryRows()
    expect(within(rows[0]).getByText('known-zero-score')).toBeInTheDocument()
  })
})
