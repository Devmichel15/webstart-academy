function CheckMark() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 stroke-current" fill="none">
      <path d="m4 10 4 4 8-8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Spinner({ active }) {
  if (!active) return <span className="ob-checklist-pending inline-block h-4 w-4 rounded-full border-2 border-border-strong/40" aria-hidden="true" />
  return (
    <svg className="ob-checklist-spinner h-4 w-4 animate-spin motion-reduce:animate-none" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" className="stroke-border-strong/20" strokeWidth="2.5" fill="none" />
      <path d="M21 12a9 9 0 0 0-9-9" className="stroke-lilac" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </svg>
  )
}

export function Checklist({ items, activeIndex = 0, className = '' }) {
  return (
    <ol className={`ob-checklist grid gap-3 ${className}`} aria-live="polite">
      {items.map((item, index) => {
        const complete = index < activeIndex
        const active = index === activeIndex
        return (
          <li
            key={item}
            className={`flex items-center gap-3 rounded-[10px] border-2 border-border-strong px-3 py-2 text-sm font-semibold shadow-[2px_2px_0_0_var(--shadow-color)] ${complete ? 'is-complete bg-lilac-soft text-primary' : active ? 'is-active bg-surface text-primary' : 'bg-surface text-secondary'}`}
          >
            <span className={`ob-checklist-icon inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-border-strong ${complete ? 'bg-lilac text-white' : 'bg-surface'}`}>
              {complete ? <CheckMark /> : <Spinner active={active} />}
            </span>
            <span>{item}</span>
          </li>
        )
      })}
    </ol>
  )
}
