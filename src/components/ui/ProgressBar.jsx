export function ProgressBar({
  value = 0,
  current,
  total,
  label,
  className = '',
  variant = 'default',
}) {
  if (variant === 'onboarding') {
    const safeTotal = Math.max(1, total || 1)
    const safeCurrent = Math.min(safeTotal, Math.max(0, current || 0))
    const percentage = (safeCurrent / safeTotal) * 100

    return (
      <div
        className={`ob-progress ${className}`}
        role="progressbar"
        aria-label="Progresso do onboarding"
        aria-valuemin={0}
        aria-valuemax={safeTotal}
        aria-valuenow={safeCurrent}
      >
        <div className="ob-progress-fill" style={{ width: `${percentage}%` }} />
      </div>
    )
  }

  const safeValue = Math.min(100, Math.max(0, value))

  return (
    <div className={className}>
      {label && (
        <div className="mb-2 flex items-center justify-between gap-3 text-sm font-semibold">
          <span>{label}</span>
          <span>{safeValue}%</span>
        </div>
      )}
      <div className="h-4 overflow-hidden rounded-full border-2 border-border-strong bg-surface-hover">
        <div
          className="h-full rounded-full bg-lilac transition-all duration-300"
          style={{ width: `${safeValue}%` }}
          aria-hidden="true"
        />
      </div>
    </div>
  )
}
