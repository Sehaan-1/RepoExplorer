import {
  FiChevronUp, FiChevronDown
} from 'react-icons/fi'
import { LuChevronsUpDown as FiChevronsUpDown } from 'react-icons/lu'

export const C = {
  card: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: '20px',
  },
  label: {
    fontFamily: 'var(--font-mono)',
    fontSize: 11,
    letterSpacing: '.12em',
    color: 'var(--text2)',
    textTransform: 'uppercase',
    fontWeight: 500,
  },
  pill: (color = 'var(--accent)', bg = 'color-mix(in srgb, var(--accent) 12%, transparent)') => ({
    display: 'inline-flex',
    alignItems: 'center',
    padding: '2px 8px',
    borderRadius: 6,
    fontFamily: 'var(--font-mono)',
    fontSize: 10.5,
    fontWeight: 600,
    letterSpacing: '.04em',
    color,
    background: bg,
  }),
  btn: (v = 'primary') => ({
    padding: '8px 18px',
    borderRadius: 'var(--radius)',
    fontFamily: 'var(--font-mono)',
    fontWeight: 600,
    fontSize: 12,
    letterSpacing: '.04em',
    cursor: 'pointer',
    border: 'none',
    transition: 'opacity .15s',
    ...(v === 'primary' ? { background: 'var(--accent)', color: 'var(--on-accent)' }
      : v === 'ghost' ? { background: 'transparent', color: 'var(--text)', border: '1px solid var(--border-strong)' }
      :  v === 'danger' ? { background: 'var(--red)', color: '#fff' }
                        : { background: 'var(--surface2)', color: 'var(--text)', border: '1px solid var(--border-strong)' }),
  }),
  input: {
    background: 'var(--surface2)',
    border: '1px solid var(--border-strong)',
    borderRadius: 8,
    padding: '8px 12px',
    color: 'var(--text)',
    fontSize: 13,
    outline: 'none',
  },
  select: {
    background: 'var(--surface2)',
    border: '1px solid var(--border-strong)',
    borderRadius: 8,
    padding: '8px 12px',
    color: 'var(--text)',
    fontSize: 13,
    outline: 'none',
    cursor: 'pointer',
  },
}

const LC = {
  Thriving:  ['var(--green)', 'color-mix(in srgb, var(--green) 15%, transparent)'],
  Active:    ['var(--blue)', 'color-mix(in srgb, var(--blue) 15%, transparent)'],
  Dormant:   ['var(--amber)', 'color-mix(in srgb, var(--amber) 15%, transparent)'],
  Hibernating: ['var(--red)', 'color-mix(in srgb, var(--red) 15%, transparent)'],
  critical:  ['var(--red)', 'color-mix(in srgb, var(--red) 15%, transparent)'],
  high:      ['var(--amber)', 'color-mix(in srgb, var(--amber) 15%, transparent)'],
  healthy:   ['var(--green)', 'color-mix(in srgb, var(--green) 15%, transparent)'],
  unknown:   ['var(--text3)', 'color-mix(in srgb, var(--text3) 15%, transparent)'],
}

export function Badge({ text, variant }) {
  const key = variant || text
  const [color, bg] = LC[key] || LC.unknown
  return <span style={C.pill(color, bg)}>{String(text).toUpperCase()}</span>
}

export function HealthBar({
  score,
  unavailableText = 'Not available',
  unavailableReason = 'A complete health score could not be calculated.',
}) {
  const numericScore = typeof score === 'number' && Number.isFinite(score)
    ? Math.max(0, Math.min(100, score))
    : null

  if (numericScore === null) {
    return (
      <span
        aria-label={`${unavailableText}. ${unavailableReason}`}
        title={unavailableReason}
        style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)' }}
      >
        {unavailableText}
      </span>
    )
  }

  const color = numericScore >= 70
    ? 'var(--green)'
    : numericScore >= 40 ? 'var(--amber)' : 'var(--red)'
  return (
    <div
      role="meter"
      aria-label={`Health score ${numericScore} out of 100`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={numericScore}
      style={{ display: 'flex', alignItems: 'center', gap: 8 }}
    >
      <div style={{ flex: 1, height: 4, background: 'var(--border)', borderRadius: 2 }}>
        <div style={{ width: `${numericScore}%`, height: '100%', background: color, borderRadius: 2 }} />
      </div>
      <span style={{ fontSize: 12, fontWeight: 600, color, minWidth: 26 }}>{numericScore}</span>
    </div>
  )
}

export function StatCard({ label, value, sub, accent }) {
  return (
    <div style={{ ...C.card, textAlign: 'center' }}>
      <div style={C.label}>{label}</div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 700, color: accent || 'var(--accent)', margin: '6px 0 2px' }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--text2)' }}>{sub}</div>}
    </div>
  )
}

export function Spinner({ size = 28 }) {
  return (
    <div style={{
      width: size, height: size,
      border: '3px solid var(--border)',
      borderTop: '3px solid var(--accent)',
      borderRadius: '50%',
      animation: 'spin .8s linear infinite',
    }} />
  )
}

export function SortTh({ label, sortKey, sortConfig, onSort }) {
  const active = sortConfig.key === sortKey
  const Icon = !active ? FiChevronsUpDown : sortConfig.dir === 'desc' ? FiChevronDown : FiChevronUp
  return (
    <th
      onClick={() => onSort(sortKey)}
      style={{
        padding: '10px 14px', textAlign: 'left', cursor: 'pointer',
        userSelect: 'none', whiteSpace: 'nowrap', fontSize: 10.5,
        fontFamily: 'var(--font-mono)',
        fontWeight: 600, letterSpacing: '.1em', textTransform: 'uppercase',
        background: 'var(--surface2)', borderBottom: '1px solid var(--border)',
        color: active ? 'var(--accent)' : 'var(--text2)',
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        {label} <Icon size={12} />
      </span>
    </th>
  )
}

export function PageTitle({ title, subtitle, right }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 24 }}>
      <div>
        <h1 style={{ fontSize: 26, fontWeight: 700 }}>{title}</h1>
        {subtitle && <p style={{ color: 'var(--text2)', fontSize: 13, marginTop: 4 }}>{subtitle}</p>}
      </div>
      {right}
    </div>
  )
}

export function LoadMore({ shown, total, onLoad }) {
  if (shown >= total) return null
  return (
    <div style={{ textAlign: 'center', padding: '24px 0' }}>
      <button onClick={onLoad} style={C.btn('primary')}>Load More</button>
      <p style={{ fontSize: 12, color: 'var(--text2)', marginTop: 8 }}>
        Showing {shown} of {total}
      </p>
    </div>
  )
}

export function EmptyOk({ msg, sub }) {
  return (
    <div style={{ padding: '50px 24px', textAlign: 'center' }}>
      <div style={{ fontWeight: 600, color: 'var(--green)', marginBottom: 6 }}>{msg}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--text2)' }}>{sub}</div>}
    </div>
  )
}

export function InfoBox({ children }) {
  return (
    <div style={{ ...C.card, textAlign: 'center', padding: '60px 24px', color: 'var(--text2)' }}>
      {children}
    </div>
  )
}
