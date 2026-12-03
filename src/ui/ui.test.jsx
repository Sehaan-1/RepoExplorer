import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from '../context/ThemeContext'
import ComponentsPage from '../pages/ComponentsPage'
import {
  SurfaceCard,
  MetricTile,
  RiskBadge,
  FilterBar,
  ChartFrame,
  DataTable,
  ThemeToggle,
} from './index'

describe('src/ui/ Design-Token Component Library', () => {
  it('SurfaceCard renders children and supports custom element tag', () => {
    render(<SurfaceCard as="section" aria-label="Test surface">Card content</SurfaceCard>)
    expect(screen.getByRole('region', { name: 'Test surface' })).toHaveTextContent('Card content')
  })

  it('MetricTile renders label, value, and optional sublabel', () => {
    render(<MetricTile label="Bus Factor" value="3" sublabel="Healthy" tone="healthy" />)
    expect(screen.getByText('Bus Factor')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('Healthy')).toBeInTheDocument()
  })

  it('RiskBadge renders all risk variants with accessible status role', () => {
    render(
      <div>
        <RiskBadge risk="critical" />
        <RiskBadge risk="high" />
        <RiskBadge risk="healthy" />
        <RiskBadge risk="unknown" />
      </div>
    )
    expect(screen.getByRole('status', { name: 'Risk level: critical' })).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Risk level: high' })).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Risk level: healthy' })).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Risk level: unknown' })).toBeInTheDocument()
  })

  it('FilterBar supports search, select, and pill interactions', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    const onSelect = vi.fn()
    const onPill = vi.fn()

    render(
      <FilterBar
        searchValue=""
        onSearchChange={onSearch}
        searchLabel="Search repos"
        selects={[{ label: 'Language', value: 'All', onChange: onSelect, options: ['All', 'TypeScript'] }]}
        pills={['All', 'critical']}
        activePill="All"
        onPillChange={onPill}
      />
    )

    await user.type(screen.getByRole('searchbox', { name: 'Search repos' }), 'a')
    expect(onSearch).toHaveBeenCalledWith('a')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'TypeScript')
    expect(onSelect).toHaveBeenCalledWith('TypeScript')

    await user.click(screen.getByRole('button', { name: 'critical' }))
    expect(onPill).toHaveBeenCalledWith('critical')
  })

  it('ChartFrame renders title, subtitle, actions, and children', () => {
    render(
      <ChartFrame title="Commit Velocity" subtitle="Last 30 days" actions={<button type="button">Export</button>}>
        <div>Chart body</div>
      </ChartFrame>
    )
    expect(screen.getByRole('region', { name: 'Commit Velocity' })).toBeInTheDocument()
    expect(screen.getByText('Last 30 days')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument()
    expect(screen.getByText('Chart body')).toBeInTheDocument()
  })

  it('DataTable renders empty state and sortable columns with aria-sort', async () => {
    const user = userEvent.setup()
    const onSort = vi.fn()
    const columns = [
      { key: 'name', label: 'Name', sortable: true },
      { key: 'stars', label: 'Stars', sortable: true },
    ]

    const { rerender } = render(
      <DataTable columns={columns} rows={[]} sortKey="stars" sortDir="desc" onSort={onSort} emptyText="Nothing here" />
    )
    expect(screen.getByText('Nothing here')).toBeInTheDocument()

    rerender(
      <DataTable
        columns={columns}
        rows={[{ id: '1', name: 'alpha', stars: 10 }]}
        sortKey="stars"
        sortDir="desc"
        onSort={onSort}
      />
    )
    const starsBtn = screen.getByRole('button', { name: /Stars/i })
    expect(starsBtn.closest('th')).toHaveAttribute('aria-sort', 'descending')
    await user.click(starsBtn)
    expect(onSort).toHaveBeenCalledWith('stars')
  })

  it('ThemeToggle switches between dark and light themes', async () => {
    const user = userEvent.setup()
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    )
    const btn = screen.getByRole('button', { name: /Switch to light theme/i })
    await user.click(btn)
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })
})

describe('Design-Token Component Library (/components)', () => {
  it('renders all primitives and supports keyboard/ARIA filtering, sorting, and theme toggling', async () => {
    const user = userEvent.setup()
    render(
      <ThemeProvider>
        <MemoryRouter>
          <ComponentsPage />
        </MemoryRouter>
      </ThemeProvider>
    )

    expect(screen.getByRole('heading', { name: /Design-Token Component Library/i })).toBeInTheDocument()
    expect(screen.getByText('Total Repositories')).toBeInTheDocument()
    expect(screen.getAllByRole('status', { name: /Risk level:/i }).length).toBeGreaterThanOrEqual(4)

    const searchInput = screen.getByRole('searchbox', { name: /Filter sample repositories/i })
    await user.type(searchInput, 'legacy')
    const table = screen.getByRole('table')
    expect(within(table).getByText('legacy-crawler')).toBeInTheDocument()
    expect(within(table).queryByText('repo-explorer')).not.toBeInTheDocument()

    await user.clear(searchInput)
    const highPill = screen.getByRole('button', { name: 'high' })
    await user.click(highPill)
    expect(highPill).toHaveAttribute('aria-pressed', 'true')
    expect(within(table).getByText('graphql-gateway')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'All' }))
    const starsHeaderBtn = within(table).getByRole('button', { name: /Stars/i })
    await user.click(starsHeaderBtn)
    expect(starsHeaderBtn.closest('th')).toHaveAttribute('aria-sort', 'ascending')
  })
})
