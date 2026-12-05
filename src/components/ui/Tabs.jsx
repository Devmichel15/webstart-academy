export function FilterChips({ items, value, onChange, ariaLabel = 'Filtros', className = '' }) {
  return (
    <div className={`flex flex-wrap gap-2 ${className}`} role="group" aria-label={ariaLabel}>
      {items.map((item) => {
        const id = typeof item === 'string' ? item : item.id
        const label = typeof item === 'string' ? item : item.label
        const Icon = typeof item === 'object' ? item.icon : null
        const active = value === id
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-[10px] border-2 px-4 py-2 text-sm font-bold transition-[transform,box-shadow,background-color] duration-100 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] ${active ? 'border-border-strong bg-lilac text-white shadow-[3px_3px_0_0_var(--shadow-color)]' : 'border-border-strong bg-surface text-primary shadow-[2px_2px_0_0_var(--shadow-color)] hover:bg-surface-hover'}`}
          >
            {Icon ? <Icon size={16} aria-hidden="true" /> : null}
            {label}
          </button>
        )
      })}
    </div>
  )
}

export function Tabs({ tabs, value, onChange, ariaLabel = 'Separadores', className = '' }) {
  return (
    <div className={`flex flex-wrap gap-2 border-b-2 border-border pb-3 ${className}`} role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => {
        const active = value === tab.id
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`min-h-11 rounded-[10px] border-2 px-4 py-2 text-sm font-bold transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] ${active ? 'border-border-strong bg-lilac-soft text-primary shadow-[2px_2px_0_0_var(--shadow-color)]' : 'border-transparent bg-transparent text-secondary hover:bg-surface-hover hover:text-primary'}`}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
