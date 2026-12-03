import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SocialShareButton from './SocialShareButton'

describe('SocialShareButton', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('copies the share URL to clipboard when Web Share API is unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const onShare = vi.fn()
    render(<SocialShareButton url="https://example.com/overview" onShare={onShare} />)

    await userEvent.click(screen.getByRole('button', { name: 'Share' }))

    expect(writeText).toHaveBeenCalledWith('https://example.com/overview')
    expect(onShare).toHaveBeenCalledWith('clipboard')
    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeInTheDocument()
  })

  it('shows the private-data warning before sharing a protected analysis link', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    render(
      <SocialShareButton
        url="https://example.com/overview?org=private-org"
        privacyWarning="Private organization names are included in this URL."
      />
    )

    await user.click(screen.getByRole('button', { name: 'Share' }))

    expect(screen.getByRole('dialog', { name: 'Share this analysis?' }))
      .toHaveTextContent('Private organization names are included in this URL.')
    expect(writeText).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Continue sharing' }))

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        'https://example.com/overview?org=private-org'
      )
    })
  })
})
