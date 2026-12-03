import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import HomePage from './HomePage'

const appMocks = vi.hoisted(() => ({
  explore: vi.fn(),
  navigate: vi.fn(),
  loading: false,
  loadMsg: '',
}))

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    explore: appMocks.explore,
    loading: appMocks.loading,
    loadMsg: appMocks.loadMsg,
    error: '',
  }),
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => appMocks.navigate,
}))

function deferred() {
  let resolve
  const promise = new Promise(res => { resolve = res })
  return { promise, resolve }
}

describe('HomePage search navigation', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    appMocks.loading = false
    appMocks.loadMsg = ''
  })

  it('announces contributor progress while a search is loading', () => {
    appMocks.loading = true
    appMocks.loadMsg = 'Fetching contributors... 5 of 12 repositories complete'

    render(<HomePage />)

    expect(screen.getByRole('status')).toHaveTextContent(appMocks.loadMsg)
    expect(screen.queryByText(/quick explore/i)).not.toBeInTheDocument()
  })

  it('allows only the newest overlapping search to navigate', async () => {
    const first = deferred()
    const second = deferred()
    appMocks.explore
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    render(<HomePage />)

    await userEvent.click(screen.getByRole('button', { name: 'vercel' }))
    await userEvent.click(screen.getByRole('button', { name: 'facebook' }))

    expect(appMocks.explore).toHaveBeenNthCalledWith(1, ['vercel'])
    expect(appMocks.explore).toHaveBeenNthCalledWith(2, ['facebook'])

    await act(async () => {
      second.resolve(true)
      await second.promise
    })

    await waitFor(() => {
      expect(appMocks.navigate).toHaveBeenCalledWith('/overview', {
        state: { chips: ['facebook'] },
      })
    })

    await act(async () => {
      first.resolve(true)
      await first.promise
    })

    expect(appMocks.navigate).toHaveBeenCalledTimes(1)
  })
})
