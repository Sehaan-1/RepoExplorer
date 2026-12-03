import { useState, useMemo, useEffect, useRef } from 'react'
import { FiDatabase, FiDownload } from 'react-icons/fi'
import { AiOutlineInfoCircle } from 'react-icons/ai'
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  createColumnHelper,
} from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useApp } from '../context/AppContext'
import { C, Badge, HealthBar, PageTitle } from '../components/UI'
import { exportReposCSV } from '../services/analytics'
import EmptyStateCard from '../components/EmptyStateCard'
import { useNavigate } from 'react-router-dom'
import AnalysisBanner from '../components/AnalysisBanner'
import { RepositorySkeleton } from '../components/RepoExplorerSkeletons'

const ACTIVITY_CLASSIFICATIONS = ['All', 'Thriving', 'Active', 'Dormant', 'Hibernating']
const ACTIVITY_COLORS = { Thriving: 'var(--green)', Active: 'var(--blue)', Dormant: 'var(--amber)', Hibernating: 'var(--red)' }
const RISK_LEVELS = ['All Risks', 'critical', 'high', 'healthy', 'unknown']
const RISK_COLORS = {
  critical: 'var(--red)',
  high: 'var(--amber)',
  healthy: 'var(--green)',
  unknown: 'var(--text3)',
}

function healthAvailability(repo) {
  if (repo.contributorDataStatus === 'partial') {
    return {
      unavailableText: 'Incomplete data',
      unavailableReason: 'Contributor pagination was truncated, so no complete health score is shown.',
    }
  }
  return {
    unavailableText: 'Not available',
    unavailableReason: 'Contributor data was not fetched for this repository, so diversity and composite health are unknown.',
  }
}

const columnHelper = createColumnHelper()

export default function RepositoriesPage() {
  const {
    model, isComplete, loading, runFullExplore,
    analysisCoverage, analysisStatuses,
  } = useApp()
  const [search, setSearch] = useState('')
  const [activityClassification, setActivityClassification] = useState('All')
  const [lang, setLang] = useState('All Languages')
  const [orgFilter, setOrgFilter] = useState('All Organizations')
  const [riskFilter, setRiskFilter] = useState('All Risks')
  const [sorting, setSorting] = useState([{ id: 'healthScore', desc: true }])
  const [openInfo, setOpenInfo] = useState(false)
  const infoRef = useRef(null)
  const tableContainerRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(event) {
      if (infoRef.current && !infoRef.current.contains(event.target)) {
        setOpenInfo(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  const navigate = useNavigate()
  const allRepos = useMemo(() => model?.totalRepos ?? [], [model])

  const langs = useMemo(() => {
    const counts = {}
    allRepos.forEach(r => {
      if (r.language) counts[r.language] = (counts[r.language] || 0) + 1
    })
    const sorted = Object.keys(counts).sort((a, b) => counts[b] - counts[a])
    return ['All Languages', ...sorted]
  }, [allRepos])

  const orgList = useMemo(() =>
    ['All Organizations', ...new Set(allRepos.map(r => r.orgLogin).filter(Boolean))],
    [allRepos])

  useEffect(() => {
    setOrgFilter('All Organizations')
  }, [orgList])

  const filtered = useMemo(() => allRepos.filter(r =>
    (activityClassification === 'All' || r.activityClassification === activityClassification) &&
    (lang === 'All Languages' || r.language === lang) &&
    (orgFilter === 'All Organizations' || r.orgLogin === orgFilter) &&
    (riskFilter === 'All Risks' || (r.busFactor?.risk || 'unknown') === riskFilter) &&
    (!search || r.name.toLowerCase().includes(search.toLowerCase()) ||
      (r.description || '').toLowerCase().includes(search.toLowerCase()))
  ), [allRepos, activityClassification, lang, orgFilter, riskFilter, search])

  const columns = useMemo(() => [
    columnHelper.accessor('name', {
      id: 'name',
      header: 'Repository',
      cell: info => {
        const r = info.row.original
        return (
          <a
            href={r.html_url}
            target="_blank"
            rel="noopener noreferrer"
            style={{ textDecoration: 'none', color: 'inherit' }}
          >
            <div style={{ fontWeight: 500, fontSize: 13 }}>{r.name}</div>
            {r.orgLogin && <div style={{ fontSize: 11, color: 'var(--text2)' }}>{r.orgLogin}</div>}
          </a>
        )
      },
    }),
    columnHelper.accessor('stargazers_count', {
      id: 'stargazers_count',
      header: 'Stars',
      cell: info => (
        <span style={{ fontSize: 13, color: 'var(--text2)' }}>
          {(info.getValue() ?? 0).toLocaleString()}
        </span>
      ),
    }),
    columnHelper.accessor('forks_count', {
      id: 'forks_count',
      header: 'Forks',
      cell: info => (
        <span style={{ fontSize: 13, color: 'var(--text2)' }}>
          {(info.getValue() ?? 0).toLocaleString()}
        </span>
      ),
    }),
    columnHelper.accessor('open_issues_count', {
      id: 'open_issues_count',
      header: 'Open Issues',
      cell: info => {
        const count = info.getValue() ?? 0
        return (
          <span style={{ fontSize: 13, color: count > 30 ? 'var(--red)' : 'var(--text2)' }}>
            {count}
          </span>
        )
      },
    }),
    columnHelper.accessor(
      row => (row.contributorDataStatus === 'complete' && typeof row.healthScore === 'number' && Number.isFinite(row.healthScore)
        ? row.healthScore
        : undefined),
      {
        id: 'healthScore',
        header: 'Health',
        sortUndefined: 'last',
        cell: info => {
          const r = info.row.original
          return (
            <div style={{ minWidth: 130 }}>
              <HealthBar
                score={r.contributorDataStatus === 'complete' ? r.healthScore : null}
                {...healthAvailability(r)}
              />
            </div>
          )
        },
      }
    ),
    columnHelper.accessor(
      row => (typeof row.busFactor?.factor === 'number' && Number.isFinite(row.busFactor.factor)
        ? row.busFactor.factor
        : undefined),
      {
        id: 'busFactor',
        header: 'Bus Factor',
        sortUndefined: 'last',
        cell: info => {
          const bf = info.row.original.busFactor
          if (!bf || bf.factor === null || bf.factor === undefined) {
            return <span style={{ fontSize: 12, color: 'var(--text3)' }}>—</span>
          }
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <span style={{ fontWeight: 600, color: RISK_COLORS[bf.risk] || 'var(--text2)' }}>
                {bf.factor}
              </span>
              <span style={{ fontSize: 11, color: 'var(--text2)', textTransform: 'capitalize' }}>
                {bf.risk}
              </span>
            </div>
          )
        },
      }
    ),
    columnHelper.accessor(row => row.language || 'N/A', {
      id: 'language',
      header: 'Language',
      cell: info => (
        <span style={{ fontSize: 13, color: 'var(--text2)' }}>
          {info.getValue()}
        </span>
      ),
    }),
    columnHelper.accessor('pushed_at', {
      id: 'pushed_at',
      header: 'Repository Activity',
      sortUndefined: 'last',
      cell: info => {
        const r = info.row.original
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <Badge text={r.activityClassification} />
            <span style={{ fontSize: 11, color: 'var(--text2)' }}>
              Last push: {r.pushed_at?.slice(0, 10)}
            </span>
          </div>
        )
      },
    }),
  ], [])

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    enableMultiSort: true,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  const { rows } = table.getRowModel()

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => tableContainerRef.current,
    estimateSize: () => 56,
    overscan: 10,
    initialRect: { width: 1000, height: 600 },
  })

  const virtualRows = rowVirtualizer.getVirtualItems()
  const totalSize = rowVirtualizer.getTotalSize()
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0
  const paddingBottom = virtualRows.length > 0 ? totalSize - virtualRows[virtualRows.length - 1].end : 0
  const renderedRows = virtualRows.length > 0
    ? virtualRows.map(vr => ({ row: rows[vr.index], index: vr.index }))
    : rows.slice(0, 50).map((row, index) => ({ row, index }))

  if (loading) return <RepositorySkeleton />
  if (!model) return null

  const sortedRepos = rows.map(r => r.original)
  const showNoSearchResults = search.trim() && filtered.length === 0

  return (
    <div style={{ padding: '32px 24px', maxWidth: 1100, margin: '0 auto' }} className="fade-up">
      <AnalysisBanner
        page="repositories"
        description="Repository insights are computed from a representative subset to balance speed and API usage. Connect a PAT to analyze every repository and access complete results."
        analysisStatus={analysisStatuses?.base || (isComplete ? 'complete' : 'standard')}
        coverage={analysisCoverage}
        coverageResources={['organizations', 'repositories', 'contributors']}
        loading={loading}
        onRun={runFullExplore}
      />
      <div style={{ position: 'relative' }} ref={infoRef}>
        <PageTitle
          title={
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              Repository Explorer

              <button
                onMouseEnter={() => setOpenInfo(true)}
                onMouseLeave={() => setOpenInfo(false)}
                className="p-3 rounded-full hover:bg-(--bg) transition"
              >
                <AiOutlineInfoCircle className="text-(--text) cursor-pointer" />
              </button>
            </div>
          }
          subtitle="Repository activity across all loaded repositories; health is scored only when contributor data is complete. Shift+click headers for multi-column sort."
          right={
            <span style={{ fontSize: 28, fontWeight: 700, color: 'var(--accent)' }}>
              {filtered.length}
              <span style={{ fontSize: 14, color: 'var(--text2)', fontWeight: 400 }}>
                {' '} / {allRepos.length} repos
              </span>
            </span>
          }
        />

        {openInfo && (
          <div
            style={{
              position: 'absolute',
              top: 50,
              left: 20,
              width: 420,
              zIndex: 100,
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 16,
              boxShadow: '0 8px 30px rgba(0,0,0,.4)'
            }}
          >
            <div
              style={{
                fontWeight: 600,
                marginBottom: 10,
                color: 'var(--accent)'
              }}
            >
              Repository Health Metrics
            </div>

            <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 12 }}>
              RepoExplorer evaluates repositories using issue health,
              contributor diversity, and activity classification status.
            </p>

            <div style={{ fontSize: 12, lineHeight: 1.7 }}>
              <strong>Health Score (0–100)</strong>
              <ul style={{ marginLeft: 18 }}>
                <li>Activity → 40%</li>
                <li>Issue Health → 30%</li>
                <li>Contributor Diversity → 30%</li>
              </ul>
              <p style={{ margin: '6px 0 10px', color: 'var(--text2)' }}>
                A composite score is shown only when contributor data collection has completed.
                Repositories outside the standard sample, or with failed or
                truncated contributor requests, are labeled unavailable.
              </p>

              <strong>Activity Classification</strong>
              <ul style={{ marginLeft: 18 }}>
                <li>🟢 Thriving → Updated within 30 days</li>
                <li>🔵 Active → Updated within 90 days</li>
                <li>🟡 Dormant → Updated within 180 days</li>
                <li>🔴 Hibernating → No updates for 180+ days</li>
              </ul>

              <strong>Repository Signals</strong>
              <ul style={{ marginLeft: 18 }}>
                <li>Stars → Community interest</li>
                <li>Forks → Adoption & contributions</li>
                <li>Issues → Current maintenance workload</li>
              </ul>
            </div>
          </div>
        )}
      </div>

      <div style={{ ...C.card, marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Filter by repository name or description..."
            style={{ ...C.input, flex: 1, minWidth: 200 }}
          />
          {orgList.length > 2 && (
            <select
              value={orgFilter}
              onChange={e => setOrgFilter(e.target.value)}
              style={C.select}
              aria-label="Filter by organization"
            >
              {orgList.map(o => <option key={o}>{o}</option>)}
            </select>
          )}
          <select value={lang} onChange={e => setLang(e.target.value)} style={C.select} aria-label="Filter by language">
            {langs.map(l => <option key={l}>{l}</option>)}
          </select>
          <select value={riskFilter} onChange={e => setRiskFilter(e.target.value)} style={C.select} aria-label="Filter by bus factor risk">
            {RISK_LEVELS.map(r => (
              <option key={r} value={r}>
                {r === 'All Risks' ? r : `Risk: ${r}`}
              </option>
            ))}
          </select>
          <button onClick={() => exportReposCSV(sortedRepos)} style={{ ...C.btn('ghost'), padding: '7px 12px', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
            <FiDownload size={13} /> CSV
          </button>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
          {ACTIVITY_CLASSIFICATIONS.map(l => (
            <button
              key={l} onClick={() => setActivityClassification(l)}
              style={{
                padding: '4px 12px', borderRadius: 4, fontSize: 12, fontWeight: 500, cursor: 'pointer',
                border: activityClassification === l ? 'none' : '1px solid var(--border)',
                background: activityClassification === l ? (ACTIVITY_COLORS[l] || 'var(--accent)') : 'transparent',
                color: activityClassification === l ? 'var(--on-accent)' : 'var(--text2)',
              }}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {!allRepos?.length && (
        <div style={{ padding: '32px 24px', maxWidth: 900, margin: '0 auto' }}>
          <EmptyStateCard
            SvgIcon={<FiDatabase size={36} color="var(--accent)" />}
            title="No repositories available"
            description="We couldn't find any repositories for this organization yet."
            buttonText="Go to Home"
            onButtonClick={() => navigate('/')}
          />
        </div>
      )}

      {allRepos?.length > 0 && showNoSearchResults && (
        <div style={{ padding: '32px 24px', maxWidth: 900, margin: '0 auto' }}>
          <EmptyStateCard
            SvgIcon={<FiDatabase size={36} color="var(--accent)" />}
            title="No matching repositories"
            description="No repositories match your search. Try a different search term."
            buttonText="Clear Search"
            onButtonClick={() => setSearch('')}
          />
        </div>
      )}

      {allRepos?.length > 0 && !showNoSearchResults && (
        <div
          ref={tableContainerRef}
          style={{ ...C.card, padding: 0, overflowX: 'auto', overflowY: 'auto', maxHeight: 600 }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 10, background: 'var(--surface)' }}>
              {table.getHeaderGroups().map(headerGroup => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map(header => {
                    const sorted = header.column.getIsSorted()
                    return (
                      <th
                        key={header.id}
                        onClick={header.column.getToggleSortingHandler()}
                        style={{
                          textAlign: 'left',
                          padding: '10px 14px',
                          fontSize: 11,
                          fontWeight: 600,
                          color: sorted ? 'var(--accent)' : 'var(--text3)',
                          textTransform: 'uppercase',
                          letterSpacing: 0.7,
                          borderBottom: '1px solid var(--border)',
                          cursor: header.column.getCanSort() ? 'pointer' : 'default',
                          userSelect: 'none',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span>{flexRender(header.column.columnDef.header, header.getContext())}</span>
                        {sorted && <span>{sorted === 'asc' ? ' ↑' : ' ↓'}</span>}
                      </th>
                    )
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {paddingTop > 0 && (
                <tr>
                  <td colSpan={columns.length} style={{ height: paddingTop, padding: 0, border: 0 }} />
                </tr>
              )}
              {renderedRows.map(({ row, index }) => (
                  <tr
                    key={row.id}
                    data-index={index}
                    style={{
                      borderBottom: '1px solid var(--border)',
                      background: index % 2 ? 'var(--surface2)' : 'transparent',
                    }}
                  >
                    {row.getVisibleCells().map(cell => (
                      <td key={cell.id} style={{ padding: '10px 14px' }}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
              ))}
              {paddingBottom > 0 && (
                <tr>
                  <td colSpan={columns.length} style={{ height: paddingBottom, padding: 0, border: 0 }} />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
