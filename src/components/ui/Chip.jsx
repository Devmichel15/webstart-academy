export function Chip({ children, className = '', variant = 'lilac', ...props }) {
  const variants = {
    lilac: 'bg-lilac text-white border-border-strong',
    neutral: 'bg-surface text-primary border-border-strong',
    muted: 'bg-surface-hover text-secondary border-border',
  }
  return (
    <span
      className={`ob-chip inline-flex min-h-8 items-center justify-center rounded-full border-2 px-3 py-1 text-xs font-extrabold leading-tight shadow-[2px_2px_0_0_var(--shadow-color)] ${variants[variant] || variants.lilac} ${className}`}
      {...props}
    >
      {children}
    </span>
  )
}
