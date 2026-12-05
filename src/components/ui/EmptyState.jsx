export function EmptyState({ title, description, action, icon, className = '' }) {
  return (
    <div className={`rounded-[14px] border-2 border-dashed border-border-strong bg-surface p-8 text-center shadow-[3px_3px_0_0_var(--shadow-color)] ${className}`}>
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-[10px] border-2 border-border-strong bg-lilac-soft text-lilac shadow-[3px_3px_0_0_var(--shadow-color)]" aria-hidden="true">
        {icon || (
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="4" y="5" width="16" height="14" rx="2" />
            <path d="M8 9h8M8 13h5" />
          </svg>
        )}
      </div>
      {title ? <h3 className="text-lg font-black text-primary">{title}</h3> : null}
      {description ? <p className="mx-auto mt-2 max-w-md text-sm text-secondary">{description}</p> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  )
}
