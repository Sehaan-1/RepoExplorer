import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import PATModal from './PATModal'

const { savePat } = vi.hoisted(() => ({ savePat: vi.fn() }))

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    pat: '',
    savePat,
  }),
}))

describe('PATModal security guidance', () => {
  beforeEach(() => {
    savePat.mockReset()
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('discloses direct GitHub transmission, browser risks, and private-data cleanup', () => {
    const { unmount } = render(<PATModal open onClose={vi.fn()} />)

    expect(screen.getByText(/sent directly to GitHub's API — not to a RepoExplorer backend/i)).toBeInTheDocument()

    const guidance = screen.getByRole('note')
    expect(guidance).toHaveTextContent(/fine-grained, expiring, read-only token/i)
    expect(guidance).toHaveTextContent(/only the organizations and repositories you need/i)
    expect(guidance).toHaveTextContent(/same-origin scripts/i)
    expect(guidance).toHaveTextContent(/extensions with access, shared-device users, or a compromised browser or device/i)
    expect(guidance).toHaveTextContent(/Settings → Data Cache → Clear All/i)
    expect(guidance).not.toHaveTextContent(/never sent anywhere/i)

    expect(screen.getByPlaceholderText(/^github_pat_/i)).toBeInTheDocument()

    unmount()
  })
})
