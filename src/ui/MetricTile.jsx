import SurfaceCard from './SurfaceCard'

export default function MetricTile({
  label,
  value,
  sublabel,
  tone = 'accent',
  style,
}) {
  const toneColor = {
    accent: 'var(--accent-primary)',
    healthy: 'var(--risk-healthy)',
    high: 'var(--risk-high)',
    critical: 'var(--risk-critical)',
    neutral: 'var(--text-primary)',
  }[tone] || 'var(--accent-primary)'

  return (
    <SurfaceCard style={{ textAlign: 'center', ...style }}>
      <div
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 10.5,
          letterSpacing: '0.12em',
          color: 'var(--text-secondary)',
          textTransform: 'uppercase',
          fontWeight: 500,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 28,
          fontWeight: 700,
          color: toneColor,
          margin: '6px 0 2px',
          lineHeight: 1.2,
        }}
      >
        {value}
      </div>
      {sublabel && (
        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
          {sublabel}
        </div>
      )}
    </SurfaceCard>
  )
}
