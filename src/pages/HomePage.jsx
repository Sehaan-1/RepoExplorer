import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FiSearch, FiX } from 'react-icons/fi'
import { useApp } from '../context/AppContext'
import { C, Spinner } from '../components/UI'

const QUICK = ['vercel', 'facebook', 'microsoft']

export default function HomePage() {
  const { explore, loading, loadMsg, error } = useApp()
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [chips, setChips] = useState([])
  // Prevent stale searches from navigating after a newer request.
  const navigationRequestIdRef = useRef(0)

  const recent = JSON.parse(localStorage.getItem('re_recent') || '[]')

  const addChip = raw => {
    const parts = raw.split(/[,+\s]+/).map(s => s.trim()).filter(Boolean)
    setChips(prev => {
      // GitHub organization names are case-insensitive.
      const seen = new Set(prev.map(c => c.toLowerCase()))
      const next = [...prev]
      for (const p of parts) {
        const key = p.toLowerCase()
        if (!seen.has(key)) {
          seen.add(key)
          next.push(p)
        }
      }
      return next
    })
    setInput('')
  }

  const removeChip = c => setChips(prev => prev.filter(x => x !== c))
  const handleKey = e => {
    if ((e.key === 'Enter' || e.key === ',') && input.trim()) {
      e.preventDefault()
      addChip(input)
    }
    if (e.key === 'Enter' && !input.trim() && chips.length) {
      go();
    }
    if (e.key === 'Backspace' && !input && chips.length) {
      setChips(prev => prev.slice(0, -1))
    }
  }

  const go = async (targets) => {
    const orgs = targets || (chips.length ? chips : input.trim() ? [input.trim()] : [])
    if (!orgs.length) return

    const requestId = ++navigationRequestIdRef.current
    const success = await explore(orgs)
    if (requestId !== navigationRequestIdRef.current || !success) return

    navigate('/overview', {
      state: { chips: orgs },
    })
  }

  return (
    <div style={{
      minHeight: '90vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      padding: '40px 24px', gap: 28,
    }}>
      <div
        className="hero-folder fade-up"
        style={{
          width: '100%', maxWidth: 780, borderRadius: 22, overflow: 'hidden',
          border: '1px solid var(--border)',
          background: 'var(--hero-liquid)',
          boxShadow: '0 30px 80px color-mix(in srgb, var(--horizon-ink) 40%, transparent)',
        }}
      >
        <div style={{ padding: '42px 36px 26px', textAlign: 'center' }}>
          <div style={{
            fontFamily: 'var(--font-mono)', fontSize: 10.5, letterSpacing: '.24em',
            textTransform: 'uppercase', color: 'var(--horizon-sand)', marginBottom: 16,
          }}>
            Browser-native · github org analytics
          </div>
          <h1 style={{ fontSize: 'clamp(34px,6vw,60px)', fontWeight: 700, lineHeight: 1.04, marginBottom: 14, color: '#F6F1E4' }}>
            <span style={{ color: 'var(--horizon-sand)' }}>Explore</span> your <br /> Github orgs
          </h1>
          <p style={{ fontSize: 14.5, color: 'color-mix(in srgb, #F6F1E4 78%, transparent)', lineHeight: 1.7, maxWidth: 560, margin: '0 auto', textWrap: 'pretty' }}>
            Unified analytics across one or many GitHub organizations. Multi-org portfolio analysis, contributor network graphs, time-series trends, and governance audits — entirely in the browser.
          </p>
        </div>

        <div style={{ padding: '4px 28px 30px' }}>
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--border-strong)',
          borderRadius: 14, padding: '6px 8px',
          display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', minHeight: 54,
          boxShadow: '0 14px 34px color-mix(in srgb, var(--horizon-ink) 30%, transparent)',
        }}>
          <FiSearch size={16} color="var(--text2)" style={{ marginLeft: 4, flexShrink: 0 }} />
          {chips.map(c => (
            <span key={c} style={{
              background: 'color-mix(in srgb, var(--accent) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--accent) 30%, transparent)',
              color: 'var(--accent)', borderRadius: 4, padding: '3px 8px',
              fontSize: 13, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 4,
            }}>
              {c}
              <FiX size={12} style={{ cursor: 'pointer', opacity: .7 }} onClick={() => removeChip(c)} />
            </span>
          ))}
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKey}
            onBlur={() => input.trim() && addChip(input)}
            placeholder={chips.length ? 'Add another org...' : 'vercel, facebook, microsoft...'}
            style={{ flex: 1, minWidth: 160, background: 'none', color: 'var(--text)', fontSize: 14, padding: '4px 8px', border: 'none', outline: 'none' }}
          />
          <button onClick={() => go()} style={{ ...C.btn('primary'), padding: '8px 22px', flexShrink: 0 }}>
            EXPLORE
          </button>
        </div>
        <p style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'color-mix(in srgb, var(--horizon-ink) 78%, transparent)', marginTop: 8, paddingLeft: 4 }}>
          Type an org name and press Enter or comma to add. Add multiple orgs to analyze as a unified portfolio.
        </p>
        {error && <p style={{ color: 'color-mix(in srgb, var(--red) 72%, var(--horizon-ink))', fontSize: 12, marginTop: 8 }}>{error}</p>}
        </div>
      </div>

      {loading && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <Spinner />
          <p role="status" aria-live="polite" style={{ color: 'var(--text2)', fontSize: 13 }}>
            {loadMsg}
          </p>
        </div>
      )}

      {recent.length > 0 && !loading && (
        <div style={{ textAlign: 'center' }}>
          <span style={{ ...C.label, display: 'block', marginBottom: 8 }}>Recent searches</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {recent.map(r => (
              <button key={r} onClick={() => go(r.split(',').map(s => s.trim()))} style={{ ...C.btn('ghost'), fontSize: 12, padding: '4px 12px' }}>
                {r}
              </button>
            ))}
          </div>
        </div>
      )}

      {!loading && (
        <div style={{ textAlign: 'center' }}>
          <span style={{ ...C.label, display: 'block', marginBottom: 8 }}>Quick explore</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {QUICK.map(q => (
              <button key={q} onClick={() => go([q])} style={{ ...C.btn('secondary'), fontSize: 12, padding: '5px 14px' }}>
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="home-stats-bar" style={{ display: 'flex', gap: 48, padding: '20px 40px', background: 'var(--surface)', borderRadius: 'var(--radius)', border: '1px solid var(--border)' }}>
        {[['5,000', 'req/hr with PAT', 'var(--green)'], ['1HR', 'intelligent cache', 'var(--green)'], ['ZERO', 'backend latency', 'var(--accent)']].map(([v, l, color]) => (
          <div key={l} style={{ textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700, color }}>{v}</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text2)', letterSpacing: '.1em', textTransform: 'uppercase', marginTop: 2 }}>{l}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
