import { Menu } from 'lucide-react'
import { ThemeToggle } from '../ui/ThemeToggle'
import { Badge } from '../ui/Badge'
import { useProgress } from '../../hooks/useProgress.js'
import { NotificationBell } from '../notifications/NotificationBell.jsx'

export function MobileHeader({ onMenuToggle }) {
  const { level, xp, streak } = useProgress()

  return (
    <header className="fixed left-0 right-0 top-0 z-40 border-b-2 border-border-strong bg-surface lg:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <img src="/logo.svg" alt="WebStart" className="h-8 w-8" />
          <div>
            <p className="text-sm font-black leading-none text-primary">WebStart</p>
            <p className="text-[10px] font-semibold text-secondary">Academy</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <NotificationBell />
          <ThemeToggle />
          <button
            type="button"
            onClick={onMenuToggle}
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border-2 border-transparent transition hover:border-border-strong hover:bg-surface-hover focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
            aria-label="Abrir menu de navega??o"
          >
            <Menu size={22} className="text-primary" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 border-t-2 border-border px-4 py-1.5">
        <Badge variant="brand" className="text-[10px]">N?vel {level}</Badge>
        <Badge variant="lilac" className="text-[10px]">{xp} XP</Badge>
        {streak > 0 && <Badge variant="muted" className="text-[10px]">{streak} {streak === 1 ? 'dia' : 'dias'}</Badge>}
      </div>
    </header>
  )
}
