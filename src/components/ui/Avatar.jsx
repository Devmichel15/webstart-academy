export function Avatar({ src, alt = '', name = '', size = 'md', className = '' }) {
  const sizes = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-14 w-14 text-lg' }
  const initial = (name || alt || '?').charAt(0).toUpperCase()
  if (src) {
    return <img src={src} alt={alt || name} className={`rounded-full border-2 border-border-strong object-cover shadow-[2px_2px_0_0_var(--shadow-color)] ${sizes[size] || sizes.md} ${className}`} />
  }
  return (
    <div aria-label={alt || name || 'Avatar'} className={`inline-flex items-center justify-center rounded-full border-2 border-border-strong bg-lilac-soft font-black text-primary shadow-[2px_2px_0_0_var(--shadow-color)] ${sizes[size] || sizes.md} ${className}`}>
      {initial}
    </div>
  )
}
