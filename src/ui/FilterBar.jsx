import SurfaceCard from './SurfaceCard'

export default function FilterBar({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Filter...',
  searchLabel = 'Search',
  selects = [],
  pills = [],
  activePill,
  onPillChange,
  actions,
  style,
}) {
  return (
    <SurfaceCard style={{ marginBottom: 20, ...style }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {onSearchChange && (
          <input
            type="search"
            value={searchValue}
            onChange={e => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchLabel}
            style={{
              background: 'var(--bg-surface-elevated)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-sm)',
              padding: '8px 12px',
              color: 'var(--text-primary)',
              fontSize: 13,
              flex: 1,
              minWidth: 200,
            }}
          />
        )}
        {selects.map(sel => (
          <select
            key={sel.label}
            value={sel.value}
            onChange={e => sel.onChange(e.target.value)}
            aria-label={sel.label}
            style={{
              background: 'var(--bg-surface-elevated)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-sm)',
              padding: '8px 12px',
              color: 'var(--text-primary)',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            {sel.options.map(opt => {
              const value = typeof opt === 'string' ? opt : opt.value
              const label = typeof opt === 'string' ? opt : opt.label
              return (
                <option key={value} value={value}>
                  {label}
                </option>
              )
            })}
          </select>
        ))}
        {actions}
      </div>

      {pills.length > 0 && (
        <div
          role="group"
          aria-label="Filter categories"
          style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}
        >
          {pills.map(pill => {
            const isActive = activePill === pill
            return (
              <button
                key={pill}
                type="button"
                aria-pressed={isActive}
                onClick={() => onPillChange?.(pill)}
                style={{
                  padding: '4px 12px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  border: isActive ? '1px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
                  background: isActive ? 'var(--accent-primary)' : 'transparent',
                  color: isActive ? 'var(--bg-canvas)' : 'var(--text-secondary)',
                }}
              >
                {pill}
              </button>
            )
          })}
        </div>
      )}
    </SurfaceCard>
  )
}
