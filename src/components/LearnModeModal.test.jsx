import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import LearnMoreModal from './LearnModeModal'

describe('LearnMoreModal pagination disclosure', () => {
  it('discloses anonymous and authenticated entry limits and partial-result behavior', () => {
    render(<LearnMoreModal open onClose={vi.fn()} />)

    expect(screen.getByText(/up to 500 public repositories per organization/i)).toBeInTheDocument()
    expect(screen.getByText(/up to 10,000 public or private repositories visible to the PAT per organization/i)).toBeInTheDocument()
    expect(screen.getByText(/up to 1,000 contributors per repository/i)).toBeInTheDocument()
    expect(screen.getByText(/up to 1,000 issues and 1,000 pull requests per repository/i)).toBeInTheDocument()
    expect(screen.getByText(/labels the result partial/i)).toBeInTheDocument()
    expect(screen.getByText(/never reports the analysis as complete/i)).toBeInTheDocument()
  })
})
