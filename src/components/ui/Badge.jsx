export function Badge({ children, variant = 'default', className = '' }) {
  const variants = {
    default: 'bg-surface text-primary border-border-strong',
    brand: 'bg-brand-100 text-brand-900 border-border-strong dark:bg-brand-900/40 dark:text-primary',
    lilac: 'bg-lilac-soft text-lilac-hover border-border-strong dark:text-lilac',
    success: 'bg-brand-100 text-brand-800 border-border-strong dark:bg-brand-900/40 dark:text-brand-200',
    warning: 'bg-amber-100 text-amber-900 border-border-strong dark:bg-amber-950 dark:text-amber-200',
    muted: 'bg-surface-hover text-secondary border-border',
  }

  return (
    <span
      className={`inline-flex items-center rounded-md border-2 px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${variants[variant] || variants.default} ${className}`}
    >
      {children}
    </span>
  )
}
