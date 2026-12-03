import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SettingsPage from './SettingsPage'

const app = vi.hoisted(() => ({
  pat: '',
  savePat: vi.fn(),
  rateLimit: null,
  refreshRateLimit: vi.fn(),
}))

vi.mock('../context/AppContext', () => ({
  useApp: () => app,
}))

const { cacheClear } = vi.hoisted(() => ({ cacheClear: vi.fn() }))
vi.mock('../services/github', () => ({ cacheClear }))

const { clearAnalysis } = vi.hoisted(() => ({ clearAnalysis: vi.fn() }))
vi.mock('../services/cache', () => ({ clearAnalysis }))

describe('SettingsPage', () => {
  beforeEach(() => {
    app.pat = ''
    app.rateLimit = null
    app.savePat.mockReset()
    app.refreshRateLimit.mockReset()
    cacheClear.mockReset()
    clearAnalysis.mockReset()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('explains direct PAT transmission and browser-storage risks', async () => {
    const user = userEvent.setup()
    render(<SettingsPage />)

    expect(screen.getByRole('note')).toHaveTextContent(
      /sent directly to GitHub's API — not to a RepoExplorer backend/i
    )

    await user.hover(screen.getByRole('button', { name: /pat security information/i }))

    const details = await screen.findByRole('note', { name: /pat security details/i })
    expect(details).toHaveTextContent(/browser profile's localStorage/i)
    expect(details).toHaveTextContent(/directly to https:\/\/api\.github\.com in the Authorization header/i)
    expect(details).toHaveTextContent(/fine-grained, expiring token/i)
    expect(details).toHaveTextContent(/same-origin scripts, extensions with access, shared-device users/i)
    expect(details).not.toHaveTextContent(/never sent to any server/i)
  })

  it('warns that deleting a PAT does not clear cached private data', () => {
    render(<SettingsPage />)

    expect(screen.getByText(/TTL expiry is not secure deletion/i)).toBeInTheDocument()
    expect(screen.getByText(/deleting a PAT does not remove its cached private data/i)).toBeInTheDocument()
    expect(screen.getByText(/Clear All erases API responses and analytical models for every authentication context/i)).toBeInTheDocument()
  })

  it('validates a new PAT directly with GitHub before saving the authentication change', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<SettingsPage />)

    await user.type(
      screen.getByPlaceholderText(/^github_pat_/i),
      'github_pat_new-token'
    )
    await user.click(screen.getByRole('button', { name: /^save$/i }))

    await waitFor(() => expect(app.savePat).toHaveBeenCalledWith('github_pat_new-token'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('https://api.github.com/rate_limit', {
      headers: {
        Accept: 'application/vnd.github.v3+json',
        Authorization: 'token github_pat_new-token',
      },
    })
  })

  it('does not change authentication when GitHub rejects a PAT', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    const user = userEvent.setup()
    render(<SettingsPage />)

    await user.type(
      screen.getByPlaceholderText(/^github_pat_/i),
      'github_pat_invalid'
    )
    await user.click(screen.getByRole('button', { name: /^save$/i }))

    expect(await screen.findByText('Invalid Personal Access Token')).toBeInTheDocument()
    expect(app.savePat).not.toHaveBeenCalled()
  })

  it('does not change authentication when PAT validation cannot reach GitHub', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    const user = userEvent.setup()
    render(<SettingsPage />)

    await user.type(
      screen.getByPlaceholderText(/^github_pat_/i),
      'github_pat_unverified'
    )
    await user.click(screen.getByRole('button', { name: /^save$/i }))

    expect(await screen.findByText('Network error verifying token')).toBeInTheDocument()
    expect(app.savePat).not.toHaveBeenCalled()
  })

  it('deletes the PAT without silently purging its cached authentication partition', async () => {
    app.pat = 'github_pat_existing'
    const user = userEvent.setup()
    render(<SettingsPage />)

    await user.click(screen.getByRole('button', { name: /^delete$/i }))

    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(
      /does not delete cached API responses or analytical models/i
    ))
    expect(app.savePat).toHaveBeenCalledWith('')
    expect(cacheClear).not.toHaveBeenCalled()
    expect(clearAnalysis).not.toHaveBeenCalled()
  })

  it('clears both the raw-response cache and the persisted analysis cache on Clear All', async () => {
    cacheClear.mockResolvedValue(true)
    clearAnalysis.mockResolvedValue(true)

    render(<SettingsPage />)

    await userEvent.click(screen.getByRole('button', { name: /clear all/i }))

    expect(cacheClear).toHaveBeenCalledTimes(1)
    expect(clearAnalysis).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('button', { name: /cleared/i })).toBeInTheDocument()
  })

  it('does not report success when the analysis cache fails to clear', async () => {
    cacheClear.mockResolvedValue(true)
    clearAnalysis.mockResolvedValue(false)

    render(<SettingsPage />)

    await userEvent.click(screen.getByRole('button', { name: /clear all/i }))

    expect(screen.queryByRole('button', { name: /cleared/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /clear all/i })).toBeInTheDocument()
  })

  it('does not report success when the raw-response cache fails to clear', async () => {
    cacheClear.mockResolvedValue(false)
    clearAnalysis.mockResolvedValue(true)

    render(<SettingsPage />)

    await userEvent.click(screen.getByRole('button', { name: /clear all/i }))

    expect(cacheClear).toHaveBeenCalledTimes(1)
    expect(clearAnalysis).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /cleared/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /clear all/i })).toBeInTheDocument()
  })

  it('does not keep showing "Cleared" from a prior success once a later clear fails', async () => {
    cacheClear.mockResolvedValue(true)
    clearAnalysis.mockResolvedValue(true)

    render(<SettingsPage />)

    await userEvent.click(screen.getByRole('button', { name: /clear all/i }))
    expect(await screen.findByRole('button', { name: /cleared/i })).toBeInTheDocument()

    clearAnalysis.mockResolvedValue(false)

    await userEvent.click(screen.getByRole('button', { name: /cleared/i }))

    expect(screen.queryByRole('button', { name: /cleared/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /clear all/i })).toBeInTheDocument()
  })

  it('does not clear anything when the user cancels the confirmation', async () => {
    cacheClear.mockResolvedValue(true)
    clearAnalysis.mockResolvedValue(true)
    window.confirm.mockReturnValue(false)

    render(<SettingsPage />)

    await userEvent.click(screen.getByRole('button', { name: /clear all/i }))

    expect(cacheClear).not.toHaveBeenCalled()
    expect(clearAnalysis).not.toHaveBeenCalled()
  })
})
