import { useState, useEffect, useRef } from 'react'
import { FiEye, FiEyeOff, FiTrash2, FiSave, FiRefreshCw } from 'react-icons/fi'
import { useApp } from '../context/AppContext'
import { C } from '../components/UI'
import { cacheClear } from '../services/github'
import { clearAnalysis } from '../services/cache'
import { AiOutlineInfoCircle } from "react-icons/ai";
export default function SettingsPage() {
  const { pat, savePat, rateLimit, refreshRateLimit } = useApp()
  const [draft, setDraft] = useState(pat)
  const [show, setShow] = useState(false)
  const isSaved = Boolean(pat && draft.trim() === pat)
  const [cleared, setCleared] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState(false)
  const [isValidating, setIsValidating] = useState(false)
  const [tokenError, setTokenError] = useState('')

  const handleSave = async () => {
    const token = draft.trim();
    if (!token) return;

    setIsValidating(true);
    setTokenError('');

    try {
      const response = await fetch('https://api.github.com/rate_limit', {
        headers: {
          Accept: 'application/vnd.github.v3+json',
          Authorization: `token ${token}`
        }
      });

      if (!response.ok) {
        setTokenError('Invalid Personal Access Token');
        setIsValidating(false);
        return;
      }

      savePat(token);
    } catch {
      setTokenError('Network error verifying token');
    } finally {
      setIsValidating(false);
    }
  }

  const handleDelete = () => {
    if (!window.confirm('Delete your PAT from this browser? This does not delete cached API responses or analytical models; use Data Cache → Clear All to remove them.')) return
    savePat('')
    setDraft('')
    setTokenError('')
  }

  const handleClear = async () => {
    if (!window.confirm('Clear all cached data?')) return
    if (clearing) return
    setClearing(true)
    setCleared(false)
    try {
      const [cacheOk, analysisOk] = await Promise.all([cacheClear(), clearAnalysis()])
      if (cacheOk && analysisOk) {
        setCleared(true)
        setTimeout(() => setCleared(false), 2000)
      }
    } finally {
      setClearing(false)
    }
  }

  const rateColor = rateLimit
    ? rateLimit.remaining / rateLimit.limit > 0.3 ? 'var(--green)' : 'var(--red)'
    : 'var(--text2)'

  const [open, setOpen] = useState(false)
  const infoRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(event) {
      if (infoRef.current && !infoRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  return (
    <div style={{ padding: '32px 24px', maxWidth: 1100, margin: '0 auto' }} className="fade-up settings-page">
      <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 24 }}>Settings</h1>

      <div className="settings-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

          <div style={C.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <div
                  ref={infoRef}
                  style={{
                    fontWeight: 600,
                    fontSize: 15,
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <p>GitHub Authentication</p>

                  <button
                    type="button"
                    aria-label="PAT security information"
                    aria-expanded={open}
                    aria-controls="pat-security-details"
                    onClick={() => setOpen(value => !value)}
                    onMouseEnter={() => setOpen(true)}
                    onMouseLeave={() => setOpen(false)}
                    className="p-2 rounded-full hover:bg-(--bg) transition"
                  >
                    <AiOutlineInfoCircle className="text-(--text) cursor-pointer" />
                  </button>

                  {open && (
                    <div
                      id="pat-security-details"
                      role="note"
                      aria-label="PAT security details"
                      style={{
                        ...C.card,
                        position: 'absolute',
                        top: '130%',
                        left: 0,
                        width: '390px',
                        zIndex: 100,
                      }}
                      className="info-popover"
                    >
                      <h4 className='mb-2 text-(--accent) font-semibold'>
                        PAT Security
                      </h4>

                      <div className="mb-4 color-(--text) text-xs">
                        <p>
                          RepoExplorer stores your PAT in this browser profile&apos;s localStorage. It has no backend: your browser sends the PAT directly to https://api.github.com in the Authorization header.
                        </p>

                        <ul className="list-disc ml-5 text-(--text) mt-2 text-xs">
                          <li>Use a fine-grained, expiring token limited to required organizations and repositories, with read-only permissions.</li>
                          <li>Same-origin scripts, extensions with access, shared-device users, or a compromised browser or device may expose browser-stored credentials and private data.</li>
                          <li>A PAT raises the API quota and can grant private access, but pagination caps and request, rate-limit, or permission failures can still make results partial.</li>
                          <li>Delete removes the PAT from localStorage. Then use Data Cache → Clear All to erase cached private API responses and analytical models.</li>
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>Personal Access Token (PAT)</div>
              </div>
              {pat && (
                <span style={C.pill('var(--green)', 'color-mix(in srgb, var(--green) 12%, transparent)')}>AUTHENTICATED</span>
              )}
            </div>

            <div style={{ fontSize: 11, color: 'var(--text2)', letterSpacing: '.06em', marginBottom: 6 }}>
              PRIVATE TOKEN KEY
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <input
                type={show ? 'text' : 'password'}
                value={draft}
                onChange={e => {
                  setDraft(e.target.value)
                  setTokenError('')
                }}
                placeholder="github_pat_xxxxxxxxxxxxxxxxxxxx"
                style={{ ...C.input, flex: 1 }}
                onKeyDown={e => e.key === 'Enter' && handleSave()}
              />
              <button
                onClick={() => setShow(s => !s)}
                style={{ ...C.btn('ghost'), padding: '8px 10px', display: 'flex', alignItems: 'center' }}
              >
                {show ? <FiEyeOff size={14} /> : <FiEye size={14} />}
              </button>
            </div>
            {tokenError && (
              <div style={{ color: 'var(--red)', fontSize: 13, marginBottom: 10, marginTop: -2 }}>
                {tokenError}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={handleSave}
                disabled={!draft.trim() || isValidating}
                style={{ ...C.btn('primary'), display: 'flex', alignItems: 'center', gap: 5, fontSize: 13 }}
              >
                <FiSave size={13} /> {isValidating ? 'Validating...' : isSaved ? 'Saved' : 'Save'}
              </button>
              <button
                onClick={handleDelete}
                disabled={!pat || isValidating}
                style={{ ...C.btn('danger'), display: 'flex', alignItems: 'center', gap: 5, fontSize: 13 }}
              >
                <FiTrash2 size={13} /> Delete
              </button>
            </div>
            <p role="note" style={{ fontSize: 11, color: 'var(--text2)', lineHeight: 1.6, marginTop: 10 }}>
              Stored in this browser profile&apos;s localStorage and sent directly to GitHub&apos;s API — not to a RepoExplorer backend. Use a trusted browser profile.
            </p>
          </div>

          <div style={C.card}>
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 14 }}>How to create a PAT</div>
            <div className="settings-pat-grid" style={{ display: 'grid', gap: 10 }}>
              {[
                ['01', 'Go to GitHub Settings → Developer settings → Personal access tokens'],
                ['02', 'Click "Generate new token" and choose "Fine-grained token"'],
                ['03', 'Give it a name and choose the shortest practical expiration'],
                ['04', 'Select the required resource owner and only the repositories you need to analyze'],
                ['05', 'Grant only the required Read-only permissions; do not grant write or admin access'],
                ['06', 'Generate and copy the token, then paste it above and click Save'],
              ].map(([n, text]) => (
                <div key={n} style={{ background: 'var(--surface2)', borderRadius: 6, padding: '10px 12px' }}>
                  <div style={{ color: 'var(--accent)', fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{n}</div>
                  <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.5 }}>{text}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={C.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15 }}>Data Cache</div>
                <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>IndexedDB · 1-hour TTL per entry</div>
              </div>
              <button
                onClick={handleClear}
                disabled={clearing}
                style={{ ...C.btn('danger'), fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <FiTrash2 size={13} />
                {clearing ? 'Clearing...' : cleared ? 'Cleared' : 'Clear All'}
              </button>
            </div>
            <p style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.6 }}>
              Raw GitHub API responses and derived analytical models are stored in IndexedDB with a one-hour reuse TTL. TTL expiry is not secure deletion. Entries are partitioned by authentication context so the app does not reuse one PAT&apos;s data under another, but this is not encryption.
            </p>
            <p style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.6, marginTop: 8 }}>
              Deleting a PAT does not remove its cached private data. Clear All erases API responses and analytical models for every authentication context and forces fresh API calls on the next explore.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

          <div style={C.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontWeight: 600, fontSize: 15, letterSpacing: '.03em' }}>API Quota</div>
              <button
                type="button"
                disabled={isRefreshing}
                onClick={async () => {
                  if (isRefreshing) return;
                  setIsRefreshing(true);
                  setRefreshError(false);
                  try {
                    const success = await refreshRateLimit();
                    if (success === false) {
                      setRefreshError(true);
                      setTimeout(() => setRefreshError(false), 2000);
                    }
                  } finally {
                    setTimeout(() => setIsRefreshing(false), 500); // Keep the spinner visible long enough to register.
                  }
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: '4px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: '4px'
                }}
                aria-label="Refresh API Quota"
                title={refreshError ? "Failed to refresh" : "Refresh API Quota"}
                className="hover:bg-(--bg) transition"
              >
                <FiRefreshCw
                  size={14}
                  color={refreshError ? "var(--red)" : "var(--text2)"}
                  style={{ transition: 'transform 0.3s ease', transform: isRefreshing ? 'rotate(180deg)' : 'none' }}
                />
              </button>
            </div>

            {rateLimit ? (
              <>
                <div style={{ marginBottom: 4 }}>
                  <span style={{ fontSize: 28, fontWeight: 700, color: rateColor }}>
                    {rateLimit.remaining.toLocaleString()}
                  </span>
                  <span style={{ fontSize: 14, color: 'var(--text2)', marginLeft: 4 }}>
                    / {rateLimit.limit.toLocaleString()}
                  </span>
                </div>
                <div style={{ ...C.label, marginBottom: 10 }}>Requests Remaining</div>
                <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, marginBottom: 10 }}>
                  <div style={{
                    width: `${rateLimit.remaining / rateLimit.limit * 100}%`,
                    height: '100%', background: rateColor, borderRadius: 3,
                  }} />
                </div>
                {!pat && (
                  <div style={{ fontSize: 12, color: 'var(--text2)', padding: '8px 10px', background: 'color-mix(in srgb, var(--accent) 6%, transparent)', borderRadius: 4 }}>
                    Add a PAT above to unlock 5,000 req/hr instead of 60.
                  </div>
                )}
              </>
            ) : (
              <div style={{ fontSize: 13, color: 'var(--text2)' }}>
                Explore an organization to see your live API quota status.
              </div>
            )}
          </div>

          <div style={C.card}>
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 16, letterSpacing: '.03em' }}>Technical Information</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              {[
                ['Version', 'v1.0.0-stable'],
                ['Architecture', 'Client-side only, no backend'],
                ['API strategy', '60 req/hr unauthenticated'],
                ['Cache', 'IndexedDB + React Context'],
              ].map(([k, v]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span style={{ color: 'var(--text2)' }}>{k}</span>
                  <span style={{ color: 'var(--accent)', fontWeight: 500 }}>{v}</span>
                </div>
              ))}
            </div>

            <div style={{ ...C.label, marginBottom: 10 }}>Stack Integrity</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {['React 18 + Vite', 'React Router v6', 'D3.js v7 (network graph)', 'Recharts 2 (time-series)', 'IndexedDB cache'].map(s => (
                <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--green)', flexShrink: 0 }} />
                  <span style={{ color: 'var(--text2)' }}>{s}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
