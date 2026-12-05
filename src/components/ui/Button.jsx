const variants = {
  primary: 'bg-lilac text-white border-border-strong shadow-[3px_3px_0_0_var(--shadow-color)] hover:bg-lilac-hover',
  secondary: 'bg-surface text-primary border-border-strong shadow-[3px_3px_0_0_var(--shadow-color)] hover:bg-surface-hover dark:bg-surface',
  ghost: 'bg-transparent text-primary border-transparent shadow-none hover:bg-surface-hover',
  danger: 'bg-red-600 text-white border-border-strong shadow-[3px_3px_0_0_var(--shadow-color)] hover:bg-red-700',
}

const sizes = {
  sm: 'min-h-9 px-3 py-1.5 text-sm',
  md: 'min-h-11 px-4 py-2 text-base',
  lg: 'min-h-12 px-6 py-3 text-lg',
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  ref,
  ...props
}) {
  return (
    <button
      ref={ref}
      className={`inline-flex items-center justify-center gap-2 rounded-[10px] border-2 font-bold transition-[transform,box-shadow,background-color,border-color,color] duration-100 cursor-pointer active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:opacity-60 disabled:cursor-not-allowed disabled:shadow-none disabled:translate-x-0 disabled:translate-y-0 ${variants[variant] || variants.primary} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
