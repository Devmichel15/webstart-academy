import { Link } from 'react-router-dom'

export function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-900 p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className='flex w-full items-center justify-center'>

          <img src="/logo.svg" className='h-20' alt="" />
          </div>
          <h1 className="text-3xl font-black text-white">{title}</h1>
          <p className="mt-2 text-sm text-white/80">{subtitle}</p>
        </div>

        <div className="rounded-2xl border-2 border-border-strong bg-surface p-6 shadow-[6px_6px_0_0_var(--shadow-color)]">
          {children}
        </div>

        <p className="mt-6 text-center text-sm text-white/80">
          <Link to="/" className="font-bold hover:underline">
            Voltar ao início
          </Link>
        </p>
      </div>
    </div>
  )
}
