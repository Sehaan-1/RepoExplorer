import { describe, expect, it } from 'vitest'
import { ANONYMOUS_SCOPE, authScope } from './authScope'

describe('authScope', () => {
  it('uses one stable scope for unauthenticated requests', () => {
    expect(authScope('')).toBe(ANONYMOUS_SCOPE)
    expect(authScope(undefined)).toBe(ANONYMOUS_SCOPE)
    expect(authScope(null)).toBe(ANONYMOUS_SCOPE)
  })

  it('returns stable SHA-256 fingerprints for PATs', () => {
    expect(authScope('token-a')).toBe('pat:8d443a89b4123b163d81830f3b2a2fef')
    expect(authScope('token-b')).toBe('pat:aa9fcf6b17baf0153519b881ad815acb')
    expect(authScope('unicode-✓-token')).toBe('pat:26a53ef5fa3c622374a749aeb4163714')
  })

  it('does not place the credential itself in a persistent cache namespace', () => {
    const token = 'ghp_super-secret-private-token'
    const scope = authScope(token)

    expect(scope).toMatch(/^pat:[a-f0-9]{32}$/)
    expect(scope).not.toContain(token)
    expect(authScope(`${token}-different`)).not.toBe(scope)
  })
})
