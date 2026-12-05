import { Badge } from '../ui/Badge'
import { plural } from '../../utils/plural.js'
import { useProgress } from '../../hooks/useProgress.js'
import { useAuthContext } from '../../contexts/AuthContext.jsx'

export function Header({ title, subtitle }) {
  const { user } = useAuthContext()
  const { xp, level, streak } = useProgress()

  if (!user) return null

  const streakValue = Number(streak) || 0

  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-primary md:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-secondary">{subtitle}</p>}
      </div>
      <div className="hidden items-center gap-2 lg:flex">
        <div className="inline-flex items-center gap-2 rounded-[10px] border-2 border-border-border-strong bg-surface px-3 py-2 shadow-[3px_3px_0_0_var(--shadow-color)]">
          <Badge variant="brand">N?vel {level || 1}</Badge>
          <Badge variant="lilac">{xp || 0} XP</Badge>
          <Badge variant="muted">{streakValue} {plural(streakValue, 'dia', 'dias')}</Badge>
        </div>
      </div>
    </header>
  )
}
