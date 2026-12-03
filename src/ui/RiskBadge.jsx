const RISK_TOKEN_MAP = {
  critical: 'var(--risk-critical)',
  high: 'var(--risk-high)',
  healthy: 'var(--risk-healthy)',
  unknown: 'var(--risk-unknown)',
}

export default function RiskBadge({ risk = 'unknown', label, style }) {
  const normalized = String(risk).toLowerCase()
  const color = RISK_TOKEN_MAP[normalized] || RISK_TOKEN_MAP.unknown
  const displayLabel = label ?? normalized

  return (
    <span
      role="status"
      aria-label={`Risk level: ${displayLabel}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '3px 10px',
        borderRadius: 'var(--radius-sm)',
        fontSize: 11,
        fontWeight: 600,
        textTransform: 'capitalize',
        color,
        border: `1px solid ${color}`,
        background: 'var(--bg-surface-elevated)',
        ...style,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: color,
        }}
      />
      {displayLabel}
    </span>
  )
}
