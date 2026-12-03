import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AnalysisBanner from './AnalysisBanner'
import { buildResourceCoverage, emptyAnalysisCoverage } from '../services/coverage'

vi.mock('../context/AppContext', () => ({
  useApp: () => ({ pat: 'test-pat-token' }),
}))

function partialCoverage() {
  return {
    ...emptyAnalysisCoverage(),
    repositories: buildResourceCoverage('repositories', {
      total: 2,
      succeeded: 1,
      failures: [{
        target: 'blocked-org',
        code: 'HTTP_403',
        message: 'GitHub denied access',
      }],
    }),
    contributors: buildResourceCoverage('contributors', {
      total: 1,
      succeeded: 1,
      truncations: [{
        target: 'working-org/large-repo',
        fetched: 1000,
        pagesFetched: 10,
        pageLimit: 10,
        pageSize: 100,
        maxEntries: 1000,
        limitReason: 'PAGE_LIMIT',
      }],
    }),
  }
}

describe('AnalysisBanner coverage warning', () => {
  it('surfaces failed and truncated endpoint coverage with a retry action', () => {
    render(
      <AnalysisBanner
        description="Complete repository analysis"
        analysisStatus="partial"
        coverage={partialCoverage()}
        coverageResources={['repositories', 'contributors']}
        onRun={vi.fn()}
      />
    )

    expect(screen.getByText(/partial analysis — results may be incomplete/i)).toBeInTheDocument()
    expect(screen.getByText(/repository lists:\s*1\/2 complete/i)).toBeInTheDocument()
    expect(screen.getByText(/contributors:\s*0\/1 complete/i)).toBeInTheDocument()
    expect(screen.getByText(/blocked-org — github denied access/i)).toBeInTheDocument()
    expect(screen.getByText(/large-repo fetched 1,000 entries and reached the configured 1,000-entry limit \(10 pages\)/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry incomplete analysis/i })).toBeInTheDocument()
  })

  it('stays hidden only when status and coverage are both complete', () => {
    const coverage = {
      ...emptyAnalysisCoverage(),
      repositories: buildResourceCoverage('repositories', { total: 1, succeeded: 1 }),
    }
    const { container } = render(
      <AnalysisBanner
        description="Complete"
        analysisStatus="complete"
        coverage={coverage}
        coverageResources={['repositories']}
        onRun={vi.fn()}
      />
    )

    expect(container).toBeEmptyDOMElement()
  })
})
