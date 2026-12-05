export function Card({
  children,
  className = '',
  hover = false,
  variant = 'default',
  ...props
}) {
  return (
    <div
      className={`rounded-[14px] border-2 border-border-strong bg-surface p-5 shadow-hard ${variant === 'onboarding' ? 'ob-card' : ''} ${hover ? 'transition-transform duration-150 hover:-translate-y-0.5' : ''} ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}
