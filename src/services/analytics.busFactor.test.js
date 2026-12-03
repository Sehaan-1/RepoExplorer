import { describe, expect, it } from 'vitest'
import {
  computeBusFactor,
  computeHealthScore,
  computeActivityClassification,
} from './analytics'

describe('Bus Factor & Risk Scoring Engine', () => {
  it('returns unknown risk for empty contributors or zero total contributions', () => {
    expect(computeBusFactor([])).toEqual({ factor: 0, risk: 'unknown' })
    expect(computeBusFactor([{ login: 'a', contributions: 0 }])).toEqual({ factor: 0, risk: 'unknown' })
  })

  it('returns critical risk when a single contributor holds >50% of contributions', () => {
    const result = computeBusFactor([
      { login: 'alice', contributions: 80 },
      { login: 'bob', contributions: 20 },
    ])
    expect(result).toEqual({ factor: 1, risk: 'critical' })
  })

  it('returns high risk when 2 contributors hold >50% of contributions', () => {
    const result = computeBusFactor([
      { login: 'alice', contributions: 35 },
      { login: 'bob', contributions: 30 },
      { login: 'carol', contributions: 20 },
      { login: 'dave', contributions: 15 },
    ])
    expect(result).toEqual({ factor: 2, risk: 'high' })
  })

  it('returns healthy risk when 3+ contributors are needed to exceed 50%', () => {
    const result = computeBusFactor([
      { login: 'alice', contributions: 25 },
      { login: 'bob', contributions: 20 },
      { login: 'carol', contributions: 20 },
      { login: 'dave', contributions: 20 },
      { login: 'eve', contributions: 15 },
    ])
    expect(result).toEqual({ factor: 3, risk: 'healthy' })
  })

  it('computes health score only when contributor count is known', () => {
    const repo = { pushed_at: new Date().toISOString(), open_issues_count: 0 }
    expect(computeHealthScore(repo, null)).toBeNull()
    expect(computeHealthScore(repo, undefined)).toBeNull()
    expect(computeHealthScore(repo, 10)).toBe(100)
  })

  it('classifies repository activity by pushed_at recency', () => {
    const now = Date.now()
    expect(computeActivityClassification({ pushed_at: new Date(now - 5 * 86_400_000).toISOString() })).toBe('Thriving')
    expect(computeActivityClassification({ pushed_at: new Date(now - 45 * 86_400_000).toISOString() })).toBe('Active')
    expect(computeActivityClassification({ pushed_at: new Date(now - 120 * 86_400_000).toISOString() })).toBe('Dormant')
    expect(computeActivityClassification({ pushed_at: new Date(now - 240 * 86_400_000).toISOString() })).toBe('Hibernating')
  })
})
