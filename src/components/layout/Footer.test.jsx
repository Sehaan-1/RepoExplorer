import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Footer from './Footer'

vi.mock('../../assets/repo-explorer-logo.svg?react', () => ({
  default: (props) => <svg data-testid="repo-explorer-logo" {...props} />,
}))

describe('Footer', () => {
  it('renders RepoExplorer branding and repository links without AOSSIE or OrgExplorer references', () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>
    )

    expect(screen.getByAltText('RepoExplorer')).toBeInTheDocument()
    expect(screen.getByText(/RepoExplorer is an open-source/i)).toBeInTheDocument()

    const docLink = screen.getByRole('link', { name: 'Documentation' })
    expect(docLink).toHaveAttribute('href', 'https://github.com/Sehaan-1/RepoExplorer#readme')

    const repoLink = screen.getByRole('link', { name: 'Repository' })
    expect(repoLink).toHaveAttribute('href', 'https://github.com/Sehaan-1/RepoExplorer')

    const issuesLink = screen.getByRole('link', { name: 'Issues' })
    expect(issuesLink).toHaveAttribute('href', 'https://github.com/Sehaan-1/RepoExplorer/issues')

    const statusLink = screen.getByRole('link', { name: 'API Status' })
    expect(statusLink).toHaveAttribute('href', '/settings')

    expect(document.body.textContent).not.toMatch(/AOSSIE|OrgExplorer/i)
  })
})
