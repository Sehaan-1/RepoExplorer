import { useState } from 'react'
import { FiAlertTriangle, FiInfo, FiLoader, FiLock, FiRefreshCw } from 'react-icons/fi'
import { IoMdAnalytics } from "react-icons/io";
import { useApp } from '../context/AppContext'
import { COVERAGE_LABELS } from '../services/coverage'
import PATModal from './PATModal'
import LearnMoreModal from './LearnModeModal'

export default function AnalysisBanner({
  description,
  onRun,
  loading = false,
  analysisStatus = 'sample',
  coverage,
  coverageResources = [],
}) {
  const { pat } = useApp()
  const [open, setOpen] = useState(false)
  const [patModalOpen, setPatModalOpen] = useState(false)

  const relevantCoverage = coverageResources
    .map(resource => coverage?.[resource])
    .filter(entry => entry && entry.status !== 'idle')
  const hasCoverageWarning = relevantCoverage.some(
    entry => entry.status === 'partial' || entry.status === 'unknown'
  )
  const isPartial = analysisStatus === 'partial' || hasCoverageWarning

  if (analysisStatus === 'complete' && !isPartial) return null

  const failureLines = relevantCoverage.flatMap(entry =>
    (entry.failures || []).map(failure =>
      `${COVERAGE_LABELS[entry.resource] || entry.resource}: ${failure.target} — ${failure.message}`
    )
  )
  const truncationLines = relevantCoverage.flatMap(entry =>
    (entry.truncations || []).map(truncation => {
      const maxEntries = truncation.maxEntries ||
        truncation.pageLimit * (truncation.pageSize || 100)
      return `${COVERAGE_LABELS[entry.resource] || entry.resource}: ${truncation.target} fetched ${Number(truncation.fetched || 0).toLocaleString()} entries and reached the configured ${maxEntries.toLocaleString()}-entry limit (${truncation.pageLimit} pages)`
    })
  )
  const unknownLines = relevantCoverage
    .filter(entry => entry.status === 'unknown')
    .map(entry => `${COVERAGE_LABELS[entry.resource] || entry.resource}: coverage was not recorded; rerun to verify it`)
  const detailLines = [...failureLines, ...truncationLines, ...unknownLines]
  const BannerIcon = isPartial ? FiAlertTriangle : IoMdAnalytics

  return (
    <>
      <div
        className="analysis-banner"
        role={isPartial ? 'status' : undefined}
        aria-live={isPartial ? 'polite' : undefined}
        style={{
          marginBottom: 24,

          background: isPartial ? 'color-mix(in srgb, var(--amber) 6%, transparent)' : 'var(--surface)',
          border: `1px solid ${isPartial ? 'color-mix(in srgb, var(--amber) 45%, transparent)' : 'var(--accent-border)'}`,
          borderRadius: 'var(--radius)',
          boxShadow: 'var(--shadow-sm)',

          padding: '20px 22px',

          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 24,

          transition: 'var(--transition)',
        }}
      >

        <div
          className="analysis-banner-content"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            flex: 1,
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 'var(--radius-sm)',

              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',

              background: isPartial ? 'color-mix(in srgb, var(--amber) 12%, transparent)' : 'var(--accent-soft)',
              border: `1px solid ${isPartial ? 'color-mix(in srgb, var(--amber) 40%, transparent)' : 'var(--accent-border)'}`,

              color: isPartial ? 'var(--amber)' : 'var(--accent)',
              flexShrink: 0,
            }}
          >
            <BannerIcon size={20} />

          </div>

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 8,
              }}
            >

              <span
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  color: 'var(--text)',
                }}
              >
                {isPartial ? (
                  <span style={{ color: 'var(--amber)' }}>Partial analysis — results may be incomplete</span>
                ) : (
                  <>You are viewing <span style={{ color: 'var(--accent)' }}>Standard Analysis</span></>
                )}
              </span>
            </div>

            <div
              style={{
                fontSize: 13,
                color: 'var(--text2)',
                lineHeight: 1.65,
                maxWidth: 680,
              }}
            >
              {isPartial
                ? 'Some required GitHub endpoints failed, reached a pagination limit, or could not be verified. Metrics below use only confirmed fetched data.'
                : description}
            </div>

            {isPartial && relevantCoverage.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {relevantCoverage.map(entry => (
                    <span
                      key={entry.resource}
                      style={{
                        fontSize: 11,
                        padding: '3px 7px',
                        borderRadius: 4,
                        color: entry.status === 'complete' ? 'var(--green)' : 'var(--amber)',
                        background: entry.status === 'complete'
                          ? 'color-mix(in srgb, var(--green) 9%, transparent)'
                          : 'color-mix(in srgb, var(--amber) 10%, transparent)',
                        border: `1px solid ${entry.status === 'complete'
                          ? 'color-mix(in srgb, var(--green) 25%, transparent)'
                          : 'color-mix(in srgb, var(--amber) 30%, transparent)'}`,
                      }}
                    >
                      {COVERAGE_LABELS[entry.resource] || entry.resource}:{' '}
                      {entry.status === 'unknown'
                        ? 'unknown coverage'
                        : `${entry.completed}/${entry.total} complete`}
                    </span>
                  ))}
                </div>

                {detailLines.length > 0 && (
                  <ul style={{ margin: '8px 0 0 16px', color: 'var(--text2)', fontSize: 11 }}>
                    {detailLines.slice(0, 4).map((line, index) => <li key={`${line}-${index}`}>{line}</li>)}
                    {detailLines.length > 4 && <li>Plus {detailLines.length - 4} more incomplete endpoint(s).</li>}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>

        <div
          className="analysis-banner-actions"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={() => setOpen(true)}
            style={{
              padding: '10px 18px',

              borderRadius: 'var(--radius-sm)',

              background: 'transparent',

              border: '1px solid var(--border)',

              color: 'var(--text)',

              display: 'flex',
              alignItems: 'center',
              gap: 8,

              fontSize: 13,
              fontWeight: 500,

              transition: 'var(--transition)',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = 'var(--surface2)'
              e.currentTarget.style.borderColor = 'var(--accent-border)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'transparent'
              e.currentTarget.style.borderColor = 'var(--border)'
            }}
          >
            <FiInfo size={15} />
            Learn More
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => {
              if (!pat) {
                setPatModalOpen(true)
                return
              }

              onRun()
            }}
            style={{
              padding: '10px 18px',

              borderRadius: 'var(--radius-sm)',

              border: 'none',

              background: 'var(--accent)',
              color: 'var(--on-accent)',

              display: 'flex',
              alignItems: 'center',
              gap: 8,

              fontWeight: 600,
              fontSize: 13,

              cursor: loading ? 'not-allowed' : 'pointer',

              opacity: loading ? 0.65 : 1,

              boxShadow: '0 4px 14px color-mix(in srgb, var(--accent) 18%, transparent)',

              transition: 'var(--transition)',
            }}
            onMouseEnter={e => {
              if (!loading) {
                e.currentTarget.style.transform = 'translateY(-1px)'
                e.currentTarget.style.boxShadow =
                  '0 8px 22px color-mix(in srgb, var(--accent) 25%, transparent)'
              }
            }}
            onMouseLeave={e => {
              e.currentTarget.style.transform = 'translateY(0)'
              e.currentTarget.style.boxShadow =
                '0 4px 14px color-mix(in srgb, var(--accent) 18%, transparent)'
            }}
          >
            {loading ? (
              <>
                <FiLoader className="spin" size={15} />
                Running...
              </>
            ) : (
              <>
                {isPartial && pat ? <FiRefreshCw size={14} /> : <FiLock size={14} />}
                {pat
                  ? (isPartial ? 'Retry Incomplete Analysis' : 'Run Complete Analysis')
                  : 'Connect PAT & Run'}
              </>
            )}
          </button>
        </div>
      </div>
      <PATModal
        open={patModalOpen}
        onClose={() => setPatModalOpen(false)}
      />
      <LearnMoreModal
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  )
}