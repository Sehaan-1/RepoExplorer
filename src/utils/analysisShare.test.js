import { describe, expect, it } from 'vitest'
import {
  buildAnalysisShareUrl,
  normalizeOrganizationNames,
  readSharedAnalysisSelection,
  sameOrganizationSelection,
} from './analysisShare'

describe('analysis share URLs', () => {
  it('encodes each organization in a reproducible overview URL', () => {
    const url = new URL(buildAnalysisShareUrl(
      ['Alpha Org', 'beta'],
      { origin: 'https://repo.example', basePath: '/repo-explorer/' }
    ))

    expect(url.origin).toBe('https://repo.example')
    expect(url.pathname).toBe('/repo-explorer/overview')
    expect(url.searchParams.getAll('org')).toEqual(['Alpha Org', 'beta'])
  })

  it('reads, trims, and deduplicates shared organizations case-insensitively', () => {
    expect(readSharedAnalysisSelection(
      '?org=%20Alpha%20&org=alpha&org=beta&org='
    )).toEqual({
      hasSelection: true,
      organizations: ['Alpha', 'beta'],
    })
    expect(normalizeOrganizationNames([' Alpha ', 'ALPHA', '', 'beta']))
      .toEqual(['Alpha', 'beta'])
  })

  it('compares organization selections without depending on order or casing', () => {
    expect(sameOrganizationSelection(['alpha', 'BETA'], ['beta', 'Alpha'])).toBe(true)
    expect(sameOrganizationSelection(['alpha'], ['alpha', 'beta'])).toBe(false)
  })

  it('distinguishes a malformed shared selection from an ordinary URL', () => {
    expect(readSharedAnalysisSelection('?org=')).toEqual({
      hasSelection: true,
      organizations: [],
    })
    expect(readSharedAnalysisSelection('')).toEqual({
      hasSelection: false,
      organizations: [],
    })
  })
})
