import { useMemo, useState } from 'react'
import {
  SurfaceCard,
  MetricTile,
  RiskBadge,
  FilterBar,
  ChartFrame,
  DataTable,
  ThemeToggle,
} from '../ui'

const SAMPLE_ROWS = [
  { id: '1', name: 'repo-explorer', language: 'TypeScript', stars: 420, risk: 'healthy', busFactor: 4 },
  { id: '2', name: 'graphql-gateway', language: 'JavaScript', stars: 195, risk: 'high', busFactor: 2 },
  { id: '3', name: 'legacy-crawler', language: 'Python', stars: 88, risk: 'critical', busFactor: 1 },
  { id: '4', name: 'docs-site', language: 'Markdown', stars: 34, risk: 'unknown', busFactor: null },
]

export default function ComponentsPage() {
  const [search, setSearch] = useState('')
  const [language, setLanguage] = useState('All')
  const [activeRisk, setActiveRisk] = useState('All')
  const [sortKey, setSortKey] = useState('stars')
  const [sortDir, setSortDir] = useState('desc')

  const handleSort = key => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortKey(key)
      setSortDir('desc')
    }
  }

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = SAMPLE_ROWS.filter(row => {
      if (language !== 'All' && row.language !== language) return false
      if (activeRisk !== 'All' && row.risk !== activeRisk) return false
      if (q && !row.name.toLowerCase().includes(q)) return false
      return true
    })

    return [...base].sort((a, b) => {
      const av = a[sortKey] ?? -1
      const bv = b[sortKey] ?? -1
      const cmp = typeof av === 'string' ? av.localeCompare(bv) : av - bv
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [search, language, activeRisk, sortKey, sortDir])

  const columns = [
    { key: 'name', label: 'Repository', sortable: true },
    { key: 'language', label: 'Language', sortable: true },
    { key: 'stars', label: 'Stars', sortable: true },
    {
      key: 'risk',
      label: 'Bus Factor Risk',
      sortable: true,
      render: row => <RiskBadge risk={row.risk} />,
    },
  ]

  return (
    <div style={{ padding: '32px 24px', maxWidth: 1100, margin: '0 auto' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 16,
          flexWrap: 'wrap',
          marginBottom: 24,
        }}
      >
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)' }}>
            Design-Token Component Library
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
            Reusable UI primitives in <code>src/ui/</code> styled strictly via semantic CSS design tokens.
          </p>
        </div>
        <ThemeToggle />
      </div>

      <section aria-label="Metric tiles" style={{ marginBottom: 24 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 12,
          }}
        >
          <MetricTile label="Total Repositories" value="512" sublabel="All loaded orgs" tone="accent" />
          <MetricTile label="Healthy Repos" value="384" sublabel="Bus factor >= 3" tone="healthy" />
          <MetricTile label="High Risk" value="92" sublabel="Bus factor = 2" tone="high" />
          <MetricTile label="Critical Risk" value="36" sublabel="Bus factor = 1" tone="critical" />
        </div>
      </section>

      <section aria-label="Risk badges and surface cards" style={{ marginBottom: 24 }}>
        <SurfaceCard>
          <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 12 }}>
            RiskBadge Variants &amp; SurfaceCard
          </h2>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <RiskBadge risk="healthy" />
            <RiskBadge risk="high" />
            <RiskBadge risk="critical" />
            <RiskBadge risk="unknown" />
          </div>
        </SurfaceCard>
      </section>

      <section aria-label="Interactive filter bar and data table" style={{ marginBottom: 24 }}>
        <ChartFrame
          title="Interactive FilterBar &amp; DataTable"
          subtitle="Keyboard-accessible search, selects, category pills, and sortable table headers."
        >
          <FilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter sample repositories..."
            searchLabel="Filter sample repositories"
            selects={[
              {
                label: 'Filter by language',
                value: language,
                onChange: setLanguage,
                options: ['All', 'TypeScript', 'JavaScript', 'Python', 'Markdown'],
              },
            ]}
            pills={['All', 'healthy', 'high', 'critical', 'unknown']}
            activePill={activeRisk}
            onPillChange={setActiveRisk}
            style={{ marginBottom: 16 }}
          />
          <DataTable
            columns={columns}
            rows={filteredRows}
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={handleSort}
            caption="Sample repository risk breakdown"
          />
        </ChartFrame>
      </section>
    </div>
  )
}
