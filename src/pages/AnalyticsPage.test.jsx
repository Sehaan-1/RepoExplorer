import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AnalyticsPage from './AnalyticsPage'

const app = vi.hoisted(() => ({ state: {} }))
vi.mock('../context/AppContext', () => ({ useApp: () => app.state }))
vi.mock('../components/AnalysisBanner', () => ({ default: () => null }))

vi.mock('recharts', async () => {
  const { createElement } = await import('react')
  const Container = ({ children }) => createElement('div', null, children)
  const AreaChart = ({ data }) => createElement(
    'pre',
    { 'data-testid': 'area-chart' },
    JSON.stringify(data)
  )
  const Empty = () => null

  return {
    AreaChart,
    Area: Empty,
    XAxis: Empty,
    YAxis: Empty,
    CartesianGrid: Empty,
    Tooltip: Empty,
    Legend: Empty,
    ResponsiveContainer: Container,
    PieChart: Empty,
    Pie: Empty,
    Cell: Empty,
    RadialBarChart: Empty,
    RadialBar: Empty,
    PolarAngleAxis: Empty,
  }
})

function baseState({ issuesData = {}, pullsData = {} } = {}) {
  return {
    model: { totalRepos: [], allRepos: [] },
    issuesData,
    pullsData,
    runAudit: vi.fn(),
    govLoading: false,
    runAdvanceAnalytics: vi.fn(),
    advanceAnalyticsLoading: false,
    advanceAnalyticsComplete: false,
    runFullAnalytics: vi.fn(),
    auditComplete: false,
    loading: false,
    runGovernanceAnalysis: vi.fn(),
    pat: '',
    analysisCoverage: {},
    analysisStatuses: { analytics: 'standard' },
  }
}

function optionValues(select) {
  return Array.from(select.options).map(option => option.value)
}

describe('AnalyticsPage multi-organization repository filters', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses full org/repo keys when duplicate repository names exist', async () => {
    const orgAIssues = [{ id: 'issue-a', created_at: '2026-01-05T00:00:00Z' }]
    const orgBIssues = [{ id: 'issue-b', created_at: '2026-02-05T00:00:00Z' }]
    app.state = baseState({
      issuesData: {
        'org-a/api': orgAIssues,
        'org-b/api': orgBIssues,
      },
      pullsData: {
        'org-a/api': [
          {
            id: 'pull-a',
            state: 'closed',
            created_at: '2026-01-01T00:00:00Z',
            merged_at: '2026-01-02T00:00:00Z',
          },
        ],
        'org-b/api': [
          {
            id: 'pull-b',
            state: 'closed',
            created_at: '2026-02-01T00:00:00Z',
            merged_at: null,
          },
        ],
      },
    })

    const user = userEvent.setup()
    render(<AnalyticsPage />)

    const issueSelect = screen.getByLabelText('Filter issue trends by repository')
    const pullSelect = screen.getByLabelText('Filter pull request metrics by repository')
    expect(optionValues(issueSelect)).toEqual(['All', 'org-a/api', 'org-b/api'])
    expect(optionValues(pullSelect)).toEqual(['All Repositories', 'org-a/api', 'org-b/api'])

    await user.selectOptions(issueSelect, 'org-b/api')
    expect(issueSelect).toHaveValue('org-b/api')
    await waitFor(() => {
      for (const chart of screen.getAllByTestId('area-chart')) {
        expect(chart).toHaveTextContent('2026-02')
        expect(chart).not.toHaveTextContent('2026-01')
      }
    })

    await user.selectOptions(pullSelect, 'org-b/api')
    expect(pullSelect).toHaveValue('org-b/api')
    expect(screen.getByLabelText(
      '0 merged pull requests and 1 rejected pull requests'
    )).toBeInTheDocument()
  })

  it('synchronizes organization filters and resets repository selections without cross-org leakage', async () => {
    app.state = baseState({
      issuesData: {
        'org-a/api': [{ id: 'issue-a', created_at: '2026-01-05T00:00:00Z' }],
        'org-b/api': [{ id: 'issue-b-api', created_at: '2026-02-05T00:00:00Z' }],
        'org-b/web': [{ id: 'issue-b-web', created_at: '2026-03-05T00:00:00Z' }],
      },
      pullsData: {
        'org-a/api': [{
          id: 'pull-a',
          state: 'closed',
          created_at: '2026-01-01T00:00:00Z',
          merged_at: '2026-01-02T00:00:00Z',
        }],
        'org-b/api': [{
          id: 'pull-b-api',
          state: 'closed',
          created_at: '2026-02-01T00:00:00Z',
          merged_at: null,
        }],
        'org-b/web': [{
          id: 'pull-b-web',
          state: 'closed',
          created_at: '2026-03-01T00:00:00Z',
          merged_at: '2026-03-02T00:00:00Z',
        }],
      },
    })

    const user = userEvent.setup()
    render(<AnalyticsPage />)

    const issueSelect = screen.getByLabelText('Filter issue trends by repository')
    const pullSelect = screen.getByLabelText('Filter pull request metrics by repository')
    const organizationSelects = screen.getAllByLabelText('Filter stats by organization')

    await user.selectOptions(issueSelect, 'org-a/api')
    await user.selectOptions(pullSelect, 'org-a/api')
    await user.selectOptions(organizationSelects[0], 'org-b')

    expect(organizationSelects[0]).toHaveValue('org-b')
    expect(organizationSelects[1]).toHaveValue('org-b')
    expect(issueSelect).toHaveValue('All')
    expect(pullSelect).toHaveValue('All Repositories')
    expect(optionValues(issueSelect)).toEqual(['All', 'org-b/api', 'org-b/web'])
    expect(optionValues(pullSelect)).toEqual([
      'All Repositories',
      'org-b/api',
      'org-b/web',
    ])

    await waitFor(() => {
      for (const chart of screen.getAllByTestId('area-chart')) {
        expect(chart).toHaveTextContent('2026-02')
        expect(chart).toHaveTextContent('2026-03')
        expect(chart).not.toHaveTextContent('2026-01')
      }
    })
    expect(screen.getByLabelText(
      '1 merged pull requests and 1 rejected pull requests'
    )).toBeInTheDocument()
  })

  it('builds the organization list from PR-only data', async () => {
    app.state = baseState({
      issuesData: {},
      pullsData: {
        'pr-only-org/api': [
          {
            id: 'pull-only',
            state: 'closed',
            created_at: '2026-03-01T00:00:00Z',
            merged_at: null,
          },
        ],
      },
    })

    const user = userEvent.setup()
    render(<AnalyticsPage />)

    const organizationSelects = screen.getAllByLabelText('Filter stats by organization')
    expect(organizationSelects).toHaveLength(2)
    for (const select of organizationSelects) {
      expect(optionValues(select)).toEqual(['All Organizations', 'pr-only-org'])
    }

    const issueSelect = screen.getByLabelText('Filter issue trends by repository')
    const pullSelect = screen.getByLabelText('Filter pull request metrics by repository')
    expect(optionValues(issueSelect)).toEqual(['All'])
    expect(optionValues(pullSelect)).toEqual(['All Repositories', 'pr-only-org/api'])

    await user.selectOptions(organizationSelects[1], 'pr-only-org')
    expect(organizationSelects[0]).toHaveValue('pr-only-org')
    expect(organizationSelects[1]).toHaveValue('pr-only-org')
    expect(optionValues(pullSelect)).toEqual(['All Repositories', 'pr-only-org/api'])
  })
})
