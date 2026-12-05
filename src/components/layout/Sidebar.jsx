import { NavLink, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth.js'
import { useProgress } from '../../hooks/useProgress.js'
import { useUser } from '../../hooks/useUser.js'
import { logoutUser } from '../../services/authService.js'
import { useToast } from '../../contexts/ToastContext.jsx'
import { getNavItems } from '../../data/navItems.js'
import { InstallNavItem } from '../pwa/InstallNavItem.jsx'
import { toUserMessage } from '../../utils/errors.js'
import { NotificationBell } from '../notifications/NotificationBell.jsx'

export function UserBadge() {
  const { user } = useAuth()
  const { name, photoURL, level } = useProgress()
  const { showSuccess, showError } = useToast()
  const navigate = useNavigate()

  const handleLogout = async () => {
    try {
      await logoutUser()
      navigate('/')
      showSuccess('Sess?o encerrada.')
    } catch (error) {
      showError(toUserMessage(error, 'N?o foi poss?vel encerrar a sess?o.'))
    }
  }

  if (!user) return null

  return (
    <div className="mt-auto space-y-3 border-t border pt-4">
      <div className="flex items-center gap-3 px-2">
        {photoURL ? (
          <img src={photoURL} alt={name} className="h-10 w-10 rounded-full border-2 border-border-strong object-cover shadow-[2px_2px_0_0_var(--shadow-color)]" />
        ) : (
          <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-border-strong bg-lilac-soft text-sm font-black text-primary shadow-[2px_2px_0_0_var(--shadow-color)]">
            {(name || user.email || '?').charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-black text-primary">{name || 'Aluno'}</p>
          <p className="text-xs font-semibold text-secondary">Nível {level || 1}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleLogout}
        className="flex min-h-11 w-full items-center gap-2 rounded-[10px] border-2 border-transparent px-3 py-2 text-sm font-bold text-secondary transition hover:border-border-strong hover:bg-surface-hover focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
      >
        <LogOut size={16} />
        Sair
      </button>
    </div>
  )
}

export function Sidebar() {
  const { user: fbUser } = useAuth()
  const { user: profile } = useUser()
  const navItems = getNavItems(profile, fbUser)

  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r-2 border-border-strong bg-surface text-primary lg:flex">
      <div className="mb-8 flex items-center justify-between gap-2 px-3 pt-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center">
            <img src="/logo.svg" alt="" />
          </div>
          <div>
            <p className="text-lg font-black leading-none text-primary">WebStart</p>
            <p className="text-xs font-semibold text-secondary">Academy</p>
          </div>
        </div>
        <NotificationBell />
      </div>

      <nav className="flex flex-1 flex-col gap-1 px-2">
        {navItems.map((item) => {
          const { to, label, icon: Icon } = item
          if (to === '/instalar-app') {
            return (
              <InstallNavItem
                key={to}
                to={to}
                label={label}
                icon={Icon}
              />
            )
          }
          return (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-[10px] border-2 px-3 py-2.5 text-sm font-bold transition-[transform,box-shadow,background-color,border-color] duration-100 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] ${
                  isActive
                    ? 'border-border-strong bg-lilac-soft text-primary shadow-[3px_3px_0_0_var(--shadow-color)]'
                    : 'border-transparent text-primary hover:border-border-strong hover:bg-surface-hover'
                }`
              }
            >
              <Icon size={18} strokeWidth={2} aria-hidden="true" />
              {label}
            </NavLink>
          )
        })}
      </nav>

      <div className="px-2 pb-4">
        <UserBadge />
      </div>
    </aside>
  )
}
