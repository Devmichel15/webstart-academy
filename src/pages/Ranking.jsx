import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { Crown, Medal, Trophy, User } from 'lucide-react'
import { Header } from '../components/layout/Header.jsx'
import { Card } from '../components/ui/Card.jsx'
import { SEO } from '../components/seo/SEO.jsx'
import { Skeleton } from '../components/ui/Skeleton.jsx'
import { getWeeklyRanking } from '../services/rankingService.js'

const MEDALS = [Trophy, Medal, Medal, Crown]

export default function Ranking() {
  const [topUsers, setTopUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let active = true
    getWeeklyRanking(10)
      .then((users) => {
        if (active) {
          setTopUsers(users)
          setError(null)
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'Não foi possível carregar o ranking.')
          setTopUsers([])
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <>
      <SEO title="Ranking semanal" description="Top 10 dos alunos que mais evoluíram esta semana na WebStart Academy." url="/ranking" keywords="ranking, top, xp, classificacao, semanal" />
      <Header title="Ranking semanal" subtitle="Os 10 melhores da semana na WebStart" />

      {loading && (
        <div className="space-y-3">
          {[...Array(10)].map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      )}

      {!loading && error && (
        <Card className="p-6 text-center">
          <p className="font-bold text-red-500">{error}</p>
        </Card>
      )}

      {!loading && !error && topUsers.length === 0 && (
        <Card className="p-6 text-center">
          <p className="text-secondary">Ainda não há dados suficientes para o ranking desta semana.</p>
        </Card>
      )}

      {!loading && !error && topUsers.length > 0 && (
        <div className="space-y-3">
          {topUsers.map((user) => {
            const position = Number(user.rank)
            const MedalIcon = MEDALS[position - 1] || Medal
            const medalColor = position === 1 ? 'text-yellow-500' : position === 2 ? 'text-gray-400' : position === 3 ? 'text-orange-500' : 'text-accent'
            const name = user.name || user.username || 'Aluno anónimo'
            const username = user.has_public_profile ? user.username : null
            return (
              <Card key={user.rank} className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3 sm:gap-4">
                  <div className="flex w-10 items-center justify-center">
                    {position <= 3 ? (
                      <MedalIcon size={28} className={medalColor} />
                    ) : (
                      <span className="text-lg font-black text-secondary">#{position}</span>
                    )}
                  </div>
                  {username && user.photo_url ? (
                    <img
                      src={user.photo_url}
                      alt={name}
                      className="h-12 w-12 rounded-full border-2 border-border-strong object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-border-strong bg-brand-100 dark:bg-surface-muted">
                      <User size={20} className="text-secondary" />
                    </div>
                  )}
                  <div>
                    {username ? (
                      <Link to={`/u/${username}`} className="font-bold text-primary hover:underline">
                        {name}
                      </Link>
                    ) : (
                      <p className="font-bold text-primary">{name}</p>
                    )}
                    {username && <p className="text-xs text-secondary">@{username}</p>}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-lg font-black text-accent">{user.points} pts</p>
                  <p className="text-xs text-secondary">
                    {user.lessons_completed} aulas • {user.streak} dias
                  </p>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </>
  )
}
