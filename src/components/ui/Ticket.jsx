export function Ticket({
  label,
  value,
  variant = 'default',
  className = '',
}) {
  return (
    <div className={`ob-ticket rounded-[10px] border-2 border-border-strong p-3 shadow-hard-sm ${variant === 'lilac' ? 'is-lilac bg-lilac-soft' : 'bg-surface'} ${className}`}>
      <span className="ob-ticket-label block text-[11px] font-extrabold uppercase tracking-wide text-secondary">{label}</span>
      <span className="ob-ticket-value mt-1 block text-sm font-bold text-primary">{value || '?'}</span>
    </div>
  )
}
