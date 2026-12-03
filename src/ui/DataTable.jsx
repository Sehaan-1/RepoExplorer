import SurfaceCard from './SurfaceCard'

export default function DataTable({
  columns,
  rows,
  sortKey,
  sortDir = 'desc',
  onSort,
  emptyText = 'No rows to display.',
  caption,
}) {
  return (
    <SurfaceCard padding={0} style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        {caption && (
          <caption
            style={{
              textAlign: 'left',
              padding: '12px 14px',
              fontSize: 12,
              color: 'var(--text-secondary)',
            }}
          >
            {caption}
          </caption>
        )}
        <thead>
          <tr>
            {columns.map(col => {
              const isSorted = sortKey === col.key
              const ariaSort = col.sortable
                ? isSorted
                  ? sortDir === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none'
                : undefined

              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={ariaSort}
                  style={{
                    textAlign: 'left',
                    padding: '10px 14px',
                    fontSize: 11,
                    fontWeight: 600,
                    color: isSorted ? 'var(--accent-primary)' : 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: 0.7,
                    borderBottom: '1px solid var(--border-subtle)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {col.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(col.key)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        color: 'inherit',
                        font: 'inherit',
                        textTransform: 'inherit',
                        letterSpacing: 'inherit',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <span>{col.label}</span>
                      {isSorted && <span aria-hidden="true">{sortDir === 'asc' ? '↑' : '↓'}</span>}
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                style={{
                  padding: '24px 14px',
                  textAlign: 'center',
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                }}
              >
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr
                key={row.id ?? idx}
                style={{
                  borderBottom: '1px solid var(--border-subtle)',
                  background: idx % 2 ? 'var(--bg-surface-elevated)' : 'transparent',
                }}
              >
                {columns.map(col => (
                  <td key={col.key} style={{ padding: '10px 14px', fontSize: 13 }}>
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </SurfaceCard>
  )
}
