import SurfaceCard from './SurfaceCard'

export default function ChartFrame({
  title,
  subtitle,
  actions,
  children,
  style,
}) {
  return (
    <SurfaceCard as="section" aria-label={title} style={{ minWidth: 0, ...style }}>
      {(title || actions) && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: subtitle ? 6 : 16,
          }}
        >
          <div>
            {title && (
              <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)' }}>
                {title}
              </h2>
            )}
            {subtitle && (
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                {subtitle}
              </p>
            )}
          </div>
          {actions}
        </div>
      )}
      {children}
    </SurfaceCard>
  )
}
