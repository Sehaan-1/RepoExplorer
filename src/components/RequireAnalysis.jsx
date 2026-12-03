import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { C, Spinner } from './UI'
import {
  readSharedAnalysisSelection,
  sameOrganizationSelection,
} from '../utils/analysisShare'

function SharedAnalysisPrompt({
  organizations,
  hasDifferentAnalysis,
  loading,
  loadMsg,
  error,
  hasPat,
  onLoad,
}) {
  const selection = organizations.join(', ')

  return (
    <div style={{ padding: '64px 24px', maxWidth: 680, margin: '0 auto' }}>
      <div style={{ ...C.card, padding: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 10 }}>
          Load shared analysis?
        </h1>
        <p style={{ color: 'var(--text2)', fontSize: 14, lineHeight: 1.7 }}>
          This link requests an analysis of <strong style={{ color: 'var(--text)' }}>{selection}</strong>.
          {hasDifferentAnalysis
            ? ' Your currently cached analysis is for a different organization selection and will not be shown.'
            : ' Confirm below to load this selection instead of relying on browser cache.'}
        </p>

        <div
          role="note"
          style={{
            marginTop: 18,
            padding: 14,
            borderRadius: 6,
            border: '1px solid var(--amber)',
            background: 'color-mix(in srgb, var(--amber) 8%, transparent)',
            color: 'var(--text2)',
            fontSize: 12,
            lineHeight: 1.6,
          }}
        >
          The URL contains organization names only—no analysis data or credentials. Private organizations require your own GitHub PAT with permission to access them. Loading uses your current credentials and GitHub API quota.
          {!hasPat && ' Add an authorized PAT in Settings before loading private organizations.'}
        </div>

        {loading && (
          <div
            role="status"
            aria-live="polite"
            style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 18, color: 'var(--text2)', fontSize: 13 }}
          >
            <Spinner size={20} />
            {loadMsg || 'Loading the shared analysis...'}
          </div>
        )}

        {!loading && error && (
          <p role="alert" style={{ color: 'var(--red)', fontSize: 12, marginTop: 14 }}>
            {error}
          </p>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 22 }}>
          <button
            type="button"
            onClick={onLoad}
            disabled={loading}
            style={{
              ...C.btn('primary'),
              opacity: loading ? 0.65 : 1,
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? 'Loading shared analysis...' : 'Load shared analysis'}
          </button>
          <Link to="/" style={{ ...C.btn('ghost'), textDecoration: 'none' }}>
            Choose different organizations
          </Link>
        </div>
      </div>
    </div>
  )
}

function InvalidSharedAnalysisLink() {
  return (
    <div style={{ padding: '64px 24px', maxWidth: 680, margin: '0 auto' }}>
      <div style={{ ...C.card, padding: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 10 }}>
          Shared analysis link is incomplete
        </h1>
        <p style={{ color: 'var(--text2)', fontSize: 14, lineHeight: 1.7, marginBottom: 20 }}>
          This link does not contain a valid organization selection, so no cached analysis has been shown.
        </p>
        <Link to="/" style={{ ...C.btn('primary'), textDecoration: 'none' }}>
          Choose organizations
        </Link>
      </div>
    </div>
  )
}

// Never show cached analysis for organizations that do not match a shared link.
export default function RequireAnalysis({ children }) {
  const {
    model,
    loading,
    hydrating,
    orgs = [],
    lastOrgNames = [],
    explore,
    loadMsg,
    error,
    pat,
  } = useApp()
  const location = useLocation()
  const sharedSelection = readSharedAnalysisSelection(location.search)
  const sharedSelectionKey = JSON.stringify(
    sharedSelection.organizations.map(name => name.toLowerCase()).sort()
  )
  const [requestedSharedSelection, setRequestedSharedSelection] = useState('')
  const activeSelection = lastOrgNames.length
    ? lastOrgNames
    : orgs.map(org => org.login)

  if (hydrating) return null

  if (sharedSelection.hasSelection) {
    if (!sharedSelection.organizations.length) {
      return <InvalidSharedAnalysisLink />
    }

    const selectionMatches = sameOrganizationSelection(
      activeSelection,
      sharedSelection.organizations
    )

    const selectionWasRequested = requestedSharedSelection === sharedSelectionKey

    if (!selectionWasRequested || !model || !selectionMatches) {
      const loadingSharedSelection = loading && selectionMatches && selectionWasRequested
      return (
        <SharedAnalysisPrompt
          organizations={sharedSelection.organizations}
          hasDifferentAnalysis={!!model && !selectionMatches}
          loading={loadingSharedSelection}
          loadMsg={loadingSharedSelection ? loadMsg : ''}
          error={selectionMatches && selectionWasRequested ? error : ''}
          hasPat={!!pat}
          onLoad={() => {
            setRequestedSharedSelection(sharedSelectionKey)
            return explore(sharedSelection.organizations)
          }}
        />
      )
    }
  }

  if (!model && !loading) return <Navigate to="/" replace />

  return children
}
