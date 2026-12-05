function moveRadio(event) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return

  const group = event.currentTarget.closest('[role="radiogroup"]')
  const radios = [...(group?.querySelectorAll('[role="radio"]') || [])]
  const currentIndex = radios.indexOf(event.currentTarget)
  if (currentIndex < 0 || radios.length < 2) return

  event.preventDefault()
  const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1
  const nextIndex = (currentIndex + direction + radios.length) % radios.length
  radios[nextIndex].focus()
  radios[nextIndex].click()
}

export function SelectCard({
  value,
  label,
  selected = false,
  multiple = false,
  first = false,
  groupHasSelection = false,
  onSelect,
  children,
  className = '',
  ...props
}) {
  const role = multiple ? 'checkbox' : 'radio'

  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      tabIndex={multiple ? 0 : selected || (!groupHasSelection && first) ? 0 : -1}
      onClick={() => onSelect?.(value)}
      onKeyDown={multiple ? undefined : moveRadio}
      className={`ob-select-card flex min-h-12 w-full items-center gap-3 rounded-[10px] border-2 border-border-strong bg-surface px-4 py-3 text-left text-primary shadow-hard-sm transition-[transform,box-shadow,background-color] duration-100 hover:bg-surface-hover active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none ${selected ? 'is-selected bg-lilac-soft shadow-[4px_4px_0_0_var(--shadow-lilac-color)]' : ''} ${className}`}
      {...props}
    >
      <span
        className={`ob-select-indicator ${multiple ? 'is-checkbox' : 'is-radio'} inline-flex h-5 w-5 shrink-0 items-center justify-center border-2 border-border-strong bg-surface ${multiple ? 'rounded-[4px]' : 'rounded-full'} ${selected ? 'bg-lilac text-white' : ''}`}
        aria-hidden="true"
      >
        {selected ? <span className="ob-select-check text-[11px] font-black leading-none">?</span> : null}
      </span>
      {children || <span className="ob-select-label text-sm font-semibold">{label}</span>}
    </button>
  )
}
