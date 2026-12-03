import { describe, it, expect } from 'vitest'
import {
  computeHealthScore,
  computeActivityClassification,
  computeBusFactor,
} from './analytics'

function daysAgoISO(days) {
  return new Date(Date.now() - days * 86_400_000).toISOString()
}

describe('computeHealthScore', () => {
  it('returns no score when contributor diversity was not measured', () => {
    const repo = { pushed_at: new Date().toISOString(), open_issues_count: 0 }

    expect(computeHealthScore(repo, null)).toBeNull()
    expect(computeHealthScore(repo, undefined)).toBeNull()
    expect(computeHealthScore(repo, 0)).toEqual(expect.any(Number))
  })

  it('scores a freshly pushed, issue-free repo with 2 contributors at 76', () => {
    const repo = { pushed_at: new Date().toISOString(), open_issues_count: 0 }

    expect(computeHealthScore(repo, 2)).toBe(76)
  })

  it('lowers the score as open issue count grows relative to the +10 baseline', () => {
    const freshRepo = pushed => ({ pushed_at: pushed, open_issues_count: 0 })

    const noIssues = computeHealthScore({ ...freshRepo(new Date().toISOString()), open_issues_count: 0 }, 0)
    const manyIssues = computeHealthScore({ ...freshRepo(new Date().toISOString()), open_issues_count: 90 }, 0)

    expect(manyIssues).toBeLessThan(noIssues)
  })

  it('caps diversity contribution at 100 once contributor count reaches 10', () => {
    const repo = { pushed_at: new Date().toISOString(), open_issues_count: 0 }

    const at10 = computeHealthScore(repo, 10)
    const at50 = computeHealthScore(repo, 50)

    expect(at10).toBe(at50)
  })

  it('lowers activity score as days since last push increases', () => {
    const recentRepo = { pushed_at: daysAgoISO(5), open_issues_count: 0 }
    const staleRepo = { pushed_at: daysAgoISO(95), open_issues_count: 0 }

    expect(computeHealthScore(recentRepo, 5)).toBeGreaterThan(
      computeHealthScore(staleRepo, 5)
    )
  })

  it('never returns a negative score for a very old, issue-heavy repo', () => {
    const repo = { pushed_at: daysAgoISO(1000), open_issues_count: 500 }

    expect(computeHealthScore(repo, 0)).toBeGreaterThanOrEqual(0)
  })
})

describe('computeActivityClassification', () => {
  it('classifies a repo pushed within 30 days as Thriving', () => {
    expect(computeActivityClassification({ pushed_at: daysAgoISO(10) })).toBe('Thriving')
  })

  it('classifies a repo pushed within 31-90 days as Active', () => {
    expect(computeActivityClassification({ pushed_at: daysAgoISO(60) })).toBe('Active')
  })

  it('classifies a repo pushed within 91-180 days as Dormant', () => {
    expect(computeActivityClassification({ pushed_at: daysAgoISO(120) })).toBe('Dormant')
  })

  it('classifies a repo pushed more than 180 days ago as Hibernating', () => {
    expect(computeActivityClassification({ pushed_at: daysAgoISO(200) })).toBe('Hibernating')
  })

  it('treats the exact 30-day boundary as Thriving (inclusive)', () => {
    expect(computeActivityClassification({ pushed_at: daysAgoISO(30) })).toBe('Thriving')
  })
})

describe('computeBusFactor', () => {
  it('returns unknown/0 for an empty contributor list', () => {
    expect(computeBusFactor([])).toEqual({ factor: 0, risk: 'unknown' })
  })

  it('returns unknown/0 when total contributions sum to zero', () => {
    const contributors = [{ contributions: 0 }, { contributions: 0 }]
    expect(computeBusFactor(contributors)).toEqual({ factor: 0, risk: 'unknown' })
  })

  it('flags critical risk when one contributor alone exceeds 50% of contributions', () => {
    const contributors = [{ contributions: 60 }, { contributions: 40 }]
    expect(computeBusFactor(contributors)).toEqual({ factor: 1, risk: 'critical' })
  })

  it('flags high risk when it takes exactly 2 contributors to exceed 50%', () => {
    const contributors = [{ contributions: 30 }, { contributions: 30 }, { contributions: 40 }]
    expect(computeBusFactor(contributors)).toEqual({ factor: 2, risk: 'high' })
  })

  it('flags healthy risk when it takes 3+ contributors to exceed 50%', () => {
    const contributors = [
      { contributions: 20 }, { contributions: 20 }, { contributions: 20 }, { contributions: 40 },
    ]
    expect(computeBusFactor(contributors)).toEqual({ factor: 3, risk: 'healthy' })
  })

  it('respects contributor order — cumulative sum is positional, not sorted', () => {
    const contributors = [{ contributions: 10 }, { contributions: 90 }]
    expect(computeBusFactor(contributors)).toEqual({ factor: 2, risk: 'high' })
  })

  it('supports model contributor objects using totalContribs', () => {
    const contributors = [{ totalContribs: 60 }, { totalContribs: 40 }]
    expect(computeBusFactor(contributors)).toEqual({ factor: 1, risk: 'critical' })
  })
})

describe('computeHealthScore with invalid inputs', () => {

  it('returns a finite score when open_issues_count is missing but pushed_at is valid', () => {
    const score = computeHealthScore({ pushed_at: new Date().toISOString() }, 2)
    expect(Number.isFinite(score)).toBe(true)
  })

  it('returns a finite score for an empty repo object', () => {
    expect(Number.isFinite(computeHealthScore({}, 3))).toBe(true)
  })

  it('treats a missing open_issues_count the same as zero open issues', () => {
    const missing = computeHealthScore({ pushed_at: daysAgoISO(10) }, 2)
    const zero    = computeHealthScore({ pushed_at: daysAgoISO(10), open_issues_count: 0 }, 2)
    expect(missing).toBe(zero)
  })

  it('returns a finite score when open_issues_count is a non-numeric value', () => {
    const score = computeHealthScore({ pushed_at: new Date().toISOString(), open_issues_count: 'oops' }, 2)
    expect(Number.isFinite(score)).toBe(true)
  })

  it('returns a finite score when pushed_at is null', () => {
    expect(Number.isFinite(computeHealthScore({ pushed_at: null, open_issues_count: 0 }, 2))).toBe(true)
  })

  it('returns a finite score when pushed_at is an unparseable string', () => {
    expect(Number.isFinite(computeHealthScore({ pushed_at: 'not-a-date', open_issues_count: 0 }, 2))).toBe(true)
  })
})

describe('computeActivityClassification with missing or invalid pushed_at', () => {

  it('classifies a null pushed_at as Hibernating', () => {
    expect(computeActivityClassification({ pushed_at: null })).toBe('Hibernating')
  })

  it('classifies a missing pushed_at as Hibernating', () => {
    expect(computeActivityClassification({})).toBe('Hibernating')
  })

  it('classifies an unparseable pushed_at string as Hibernating', () => {
    expect(computeActivityClassification({ pushed_at: 'not-a-date' })).toBe('Hibernating')
  })
})
