import { describe, expect, it } from 'vitest'
import {
  buildResourceCoverage,
  hasCoverageProblems,
  isCoverageComplete,
  restoreAnalysisCoverage,
} from './coverage'

describe('resource coverage', () => {
  it('requires every target to succeed without truncation', () => {
    const complete = buildResourceCoverage('repositories', { total: 2, succeeded: 2 })
    const failed = buildResourceCoverage('repositories', {
      total: 2,
      succeeded: 1,
      failures: [{ target: 'org-b', code: 'HTTP_403', message: 'denied' }],
    })
    const truncated = buildResourceCoverage('repositories', {
      total: 2,
      succeeded: 2,
      truncations: [{ target: 'org-b', pageLimit: 10 }],
    })

    expect(complete).toMatchObject({ status: 'complete', completed: 2, failed: 0, truncated: 0 })
    expect(failed).toMatchObject({ status: 'partial', completed: 1, failed: 1 })
    expect(truncated).toMatchObject({ status: 'partial', succeeded: 2, completed: 1, truncated: 1 })
  })

  it('treats legacy populated caches with no coverage as unknown, not complete', () => {
    const restored = restoreAnalysisCoverage(null, {
      hasModel: true,
      hasIssues: true,
      hasPulls: false,
    })

    expect(restored.repositories.status).toBe('unknown')
    expect(restored.contributors.status).toBe('unknown')
    expect(restored.issues.status).toBe('unknown')
    expect(restored.pulls.status).toBe('idle')
    expect(isCoverageComplete(restored, ['repositories', 'contributors'])).toBe(false)
    expect(hasCoverageProblems(restored, ['repositories', 'contributors'])).toBe(true)
  })
})
