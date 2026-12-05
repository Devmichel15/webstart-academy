export function TextInput({
  id,
  label,
  className = '',
  inputClassName = '',
  error,
  hint,
  ...props
}) {
  return (
    <div className={`ob-input-wrap grid gap-2 ${className}`}>
      {label ? <label className="ob-input-label text-sm font-bold text-primary" htmlFor={id}>{label}</label> : null}
      <input
        id={id}
        aria-invalid={error ? 'true' : undefined}
        className={`ob-input min-h-12 w-full rounded-[10px] border-2 border-border-strong bg-surface px-4 py-2 text-base text-primary shadow-[4px_4px_0_0_var(--shadow-lilac-color)] placeholder:text-muted focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-60 ${error ? 'border-red-600' : ''} ${inputClassName}`}
        {...props}
      />
      {error ? <p className="text-sm font-semibold text-red-700 dark:text-red-300" role="alert">{error}</p> : null}
      {hint && !error ? <p className="text-sm text-secondary">{hint}</p> : null}
    </div>
  )
}
