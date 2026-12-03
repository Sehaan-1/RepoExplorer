export default function SurfaceCard({
  children,
  elevated = false,
  padding = 20,
  style,
  className = '',
  as: Component = 'div',
  ...rest
}) {
  return (
    <Component
      className={className}
      style={{
        background: elevated ? 'var(--bg-surface-elevated)' : 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-md)',
        padding,
        color: 'var(--text-primary)',
        ...style,
      }}
      {...rest}
    >
      {children}
    </Component>
  )
}
