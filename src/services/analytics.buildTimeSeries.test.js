import { describe, it, expect } from 'vitest'
import { buildTimeSeries } from './analytics'

function withTimezone(timezone, callback) {
  const previousTimezone = process.env.TZ
  process.env.TZ = timezone
  try {
    return callback()
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ
    else process.env.TZ = previousTimezone
  }
}

describe('buildTimeSeries', () => {
  it('buckets a plain issue by its created_at month', () => {
    const issues = [{ created_at: '2026-03-15T00:00:00Z' }]

    const result = buildTimeSeries(issues, 'monthly')

    expect(result).toHaveLength(1)
    expect(result[0].date).toBe('2026-03')
    expect(result[0].issues_created).toBe(1)
    expect(result[0].prs_created).toBe(0)
  })

  it('fills empty UTC months between sparse activity', () => {
    const issues = [
      { created_at: '2026-01-15T12:00:00Z' },
      { created_at: '2026-04-02T12:00:00Z' },
    ]

    const result = buildTimeSeries(issues, 'monthly')

    expect(result.map(bucket => bucket.date)).toEqual([
      '2026-01', '2026-02', '2026-03', '2026-04',
    ])
    expect(result.map(bucket => bucket.issues_created)).toEqual([1, 0, 0, 1])
    expect(result[1]).toEqual({
      date: '2026-02',
      prs_created: 0,
      prs_merged: 0,
      prs_closed: 0,
      issues_created: 0,
      issues_closed: 0,
    })
  })

  it('uses UTC for month boundaries and treats timezone-less ISO timestamps as UTC', () => {
    const issues = [
      { created_at: '2026-03-01T00:30:00+01:00' },
      { created_at: '2026-02-28T23:30:00-01:00' },
      { created_at: '2026-03-01T00:00:00' },
    ]

    const result = withTimezone(
      'America/Los_Angeles',
      () => buildTimeSeries(issues, 'monthly')
    )

    expect(result.map(bucket => bucket.date)).toEqual(['2026-02', '2026-03'])
    expect(result.map(bucket => bucket.issues_created)).toEqual([1, 2])
  })

  it('counts a pull_request item as a PR, not an issue', () => {
    const issues = [{ created_at: '2026-03-15T00:00:00Z', pull_request: {} }]

    const result = buildTimeSeries(issues, 'monthly')

    expect(result[0].prs_created).toBe(1)
    expect(result[0].issues_created).toBe(0)
  })

  it('buckets closed_at into the correct month, separate from created_at', () => {
    const issues = [{
      created_at: '2026-01-01T00:00:00Z',
      closed_at: '2026-02-01T00:00:00Z',
    }]

    const result = buildTimeSeries(issues, 'monthly')

    const jan = result.find(r => r.date === '2026-01')
    const feb = result.find(r => r.date === '2026-02')

    expect(jan.issues_created).toBe(1)
    expect(jan.issues_closed).toBe(0)
    expect(feb.issues_closed).toBe(1)
    expect(feb.issues_created).toBe(0)
  })

  it('buckets a merged PR into prs_merged using pull_request.merged_at, not closed_at', () => {
    const issues = [{
      created_at: '2026-01-01T00:00:00Z',
      closed_at: '2026-01-05T00:00:00Z',
      pull_request: { merged_at: '2026-01-05T00:00:00Z' },
    }]

    const result = buildTimeSeries(issues, 'monthly')
    const jan = result.find(r => r.date === '2026-01')

    expect(jan.prs_created).toBe(1)
    expect(jan.prs_closed).toBe(1)
    expect(jan.prs_merged).toBe(1)
  })

  it('does not count prs_merged for a closed-but-not-merged PR', () => {
    const issues = [{
      created_at: '2026-01-01T00:00:00Z',
      closed_at: '2026-01-05T00:00:00Z',
      pull_request: { merged_at: null },
    }]

    const result = buildTimeSeries(issues, 'monthly')
    const jan = result.find(r => r.date === '2026-01')

    expect(jan.prs_closed).toBe(1)
    expect(jan.prs_merged).toBe(0)
  })

  it('uses consecutive UTC ISO weeks for weekly granularity', () => {
    const issues = [
      { created_at: '2026-01-05T00:00:00Z' },
      { created_at: '2026-01-26T00:00:00Z' },
    ]

    const weekly = buildTimeSeries(issues, 'weekly')

    expect(weekly.map(bucket => bucket.date)).toEqual([
      '2026-W02', '2026-W03', '2026-W04', '2026-W05',
    ])
    expect(weekly.map(bucket => bucket.issues_created)).toEqual([1, 0, 0, 1])
  })

  it('uses UTC instants and ISO week-years at the New Year boundary', () => {
    const issues = [
      { created_at: '2021-01-04T00:30:00+01:00' },
      { created_at: '2021-01-03T23:30:00-01:00' },
    ]

    const weekly = withTimezone(
      'Asia/Kolkata',
      () => buildTimeSeries(issues, 'weekly')
    )

    expect(weekly.map(bucket => bucket.date)).toEqual(['2020-W53', '2021-W01'])
    expect(weekly.map(bucket => bucket.issues_created)).toEqual([1, 1])
  })

  it('sorts buckets chronologically', () => {
    const issues = [
      { created_at: '2026-03-01T00:00:00Z' },
      { created_at: '2026-01-01T00:00:00Z' },
      { created_at: '2026-02-01T00:00:00Z' },
    ]

    const result = buildTimeSeries(issues, 'monthly')

    expect(result.map(r => r.date)).toEqual(['2026-01', '2026-02', '2026-03'])
  })

  it('returns the last 12 consecutive months ending at the latest observed event', () => {
    const spreadIssues = Array.from({ length: 15 }, (_, i) => {
      const year = 2025 + Math.floor(i / 12)
      const month = (i % 12) + 1
      return { created_at: `${year}-${String(month).padStart(2, '0')}-01T00:00:00Z` }
    })

    const result = buildTimeSeries(spreadIssues, 'monthly')

    expect(result.map(bucket => bucket.date)).toEqual([
      '2025-04', '2025-05', '2025-06', '2025-07',
      '2025-08', '2025-09', '2025-10', '2025-11',
      '2025-12', '2026-01', '2026-02', '2026-03',
    ])
    expect(result.every(bucket => bucket.issues_created === 1)).toBe(true)
  })

  it('does not connect activity years apart and clips to the latest 12-month window', () => {
    const result = buildTimeSeries([
      { created_at: '2020-01-15T00:00:00Z' },
      { created_at: '2026-03-15T00:00:00Z' },
    ], 'monthly')

    expect(result).toHaveLength(12)
    expect(result.map(bucket => bucket.date)).toEqual([
      '2025-04', '2025-05', '2025-06', '2025-07',
      '2025-08', '2025-09', '2025-10', '2025-11',
      '2025-12', '2026-01', '2026-02', '2026-03',
    ])
    expect(result.slice(0, -1).every(bucket => bucket.issues_created === 0)).toBe(true)
    expect(result.at(-1).issues_created).toBe(1)
  })

  it('returns the last 26 buckets in chronological order for weekly granularity', () => {
    const spreadIssues = Array.from({ length: 30 }, (_, i) => {
      const date = new Date('2025-01-06T00:00:00Z')
      date.setUTCDate(date.getUTCDate() + i * 7)
      return { created_at: date.toISOString() }
    })

    const result = buildTimeSeries(spreadIssues, 'weekly')

    expect(result.map(bucket => bucket.date)).toEqual(
      Array.from({ length: 26 }, (_, i) => `2025-W${String(i + 6).padStart(2, '0')}`),
    )
  })

  it('does not connect weekly activity years apart', () => {
    const result = buildTimeSeries([
      { created_at: '2024-01-01T00:00:00Z' },
      { created_at: '2026-01-05T00:00:00Z' },
    ], 'weekly')

    expect(result).toHaveLength(26)
    expect(result[0].date).toBe('2025-W29')
    expect(result.at(-1).date).toBe('2026-W02')
    expect(result.slice(0, -1).every(bucket => bucket.issues_created === 0)).toBe(true)
    expect(result.at(-1).issues_created).toBe(1)
  })

  it('returns an empty array when given no issues', () => {
    expect(buildTimeSeries([], 'monthly')).toEqual([])
  })

  it('ignores items with missing or invalid timestamps', () => {
    const result = buildTimeSeries([
      { created_at: null },
      { created_at: 'not-a-date', closed_at: 'also-not-a-date' },
    ], 'monthly')
    expect(result).toEqual([])
  })
})
