import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Flame, LockKeyhole, PlayCircle, RefreshCw } from 'lucide-react'
import { SEO } from '../components/seo/SEO'
import { Button } from '../components/ui/Button'
import { PageSkeleton } from '../components/ui/Skeleton.jsx'
import { useAuthContext } from '../contexts/AuthContext.jsx'
import { useProgress } from '../hooks/useProgress.js'
import { getStudyPlan, completePlanChallenge } from '../services/studyPlanService.js'
import { getMyStreak } from '../services/streakService.js'
import { getVideoLessonById } from '../data/lessons/index.js'
import { toUserMessage } from '../utils/errors.js'

const EMPTY_DAYS = []

function isDayComplete(day, isLessonCompleted) {
  const items = day?.items || []
  return items.length > 0 && items.every((item) => (
    item.tipo === 'video'
      ? item.status === 'completed' || isLessonCompleted(item.aula_id)
      : item.status === 'completed'
  ))
}

export default function Journey() {
  const { user } = useAuthContext()
  const { id: userId } = user || {}
  const { streak: profileStreak, isLessonCompleted } = useProgress()
  const [plan, setPlan] = useState(null)
  const [streak, setStreak] = useState(profileStreak || 0)
  const [selectedDayNumber, setSelectedDayNumber] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [savingChallenge, setSavingChallenge] = useState(null)

  const loadPlan = useCallback(async () => {
    if (!userId) return
    try {
      const savedPlan = await getStudyPlan(userId)
      setPlan(savedPlan)
      setError('')
      const rows = savedPlan?.days || []
      const activeDay = rows.find((day) => !isDayComplete(day, isLessonCompleted) && day.items?.length)
      setSelectedDayNumber(activeDay?.numero_dia || rows[rows.length - 1]?.numero_dia || null)
      const streakRow = await getMyStreak(userId)
      if (streakRow) setStreak(streakRow.current_streak || 0)
    } catch (loadError) {
      console.error('[Ofensiva] Falha ao carregar o plano:', loadError)
      setError(toUserMessage(loadError, 'Não foi possível carregar a tua ofensiva.'))
    } finally {
      setLoading(false)
    }
  }, [userId, isLessonCompleted])

  useEffect(() => {
    Promise.resolve().then(loadPlan)
  }, [loadPlan])

  const days = plan?.days || EMPTY_DAYS
  const todayIndex = days.findIndex((day) => !isDayComplete(day, isLessonCompleted) && day.items?.length)
  const todayDay = todayIndex >= 0 ? days[todayIndex] : null
  const selectedDay = todayDay
    ? days.find((day) => day.numero_dia === selectedDayNumber) || todayDay
    : null
  const isViewingToday = selectedDay?.numero_dia === todayDay?.numero_dia

  const itemStates = useMemo(() => {
    const output = new Map()
    for (const day of days) {
      for (const item of day.items || []) {
        const done = item.tipo === 'video'
          ? item.status === 'completed' || isLessonCompleted(item.aula_id)
          : item.status === 'completed'
        output.set(item.id, done)
      }
    }
    return output
  }, [days, isLessonCompleted])

  async function markChallenge(item) {
    setSavingChallenge(item.id)
    try {
      const result = await completePlanChallenge(userId, item.id)
      if (result.streakResult) setStreak(result.streakResult.currentStreak)
      await loadPlan()
    } catch (saveError) {
      console.error('[Ofensiva] Falha ao concluir mini-desafio:', saveError)
      setError(toUserMessage(saveError, 'Não foi possível guardar o mini-desafio.'))
    } finally {
      setSavingChallenge(null)
    }
  }

  if (loading) {
    return <div className="bg-canvas"><PageSkeleton /></div>
  }

  if (error) {
    return (
      <section className="rounded-xl border-2 border-border-strong bg-surface p-6 shadow-[4px_4px_0_0_var(--shadow-color)]">
        <h1 className="text-2xl font-black">A tua ofensiva</h1>
        <p role="alert" className="mt-3 text-secondary">{error}</p>
        <Button className="mt-4" onClick={loadPlan}><RefreshCw size={16} /> Tentar novamente</Button>
      </section>
    )
  }

  if (!plan) {
    return (
      <section className="rounded-xl border-2 border-border-strong bg-surface p-6 shadow-[4px_4px_0_0_var(--shadow-color)]">
        <SEO title="Ofensiva" description="O teu plano diário de estudos." />
        <h1 className="text-3xl font-black">A tua ofensiva começa aqui</h1>
        <p className="mt-3 max-w-xl text-secondary">Conclui o onboarding para receberes um plano de estudos personalizado.</p>
        <Link to="/onboarding"><Button className="mt-5">Continuar onboarding</Button></Link>
      </section>
    )
  }

  const selectedItems = selectedDay?.items || []
  const selectedComplete = selectedDay ? isDayComplete(selectedDay, isLessonCompleted) : false
  const videos = selectedItems
    .filter((item) => item.tipo === 'video')
    .map((item) => ({ item, lesson: getVideoLessonById(item.aula_id) }))
  const challenges = selectedItems.filter((item) => item.tipo === 'exercicio')
  const dayNumber = todayDay?.numero_dia || plan.foguinho_dias

  return (
    <>
      <SEO title="Ofensiva" description="Segue o teu plano diário e mantém o teu foguinho." url="/ofensiva" />
      <div className="mx-auto max-w-5xl">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-secondary">O teu caminho, um dia de cada vez</p>
            <h1 className="mt-1 text-3xl font-black sm:text-4xl">
              {todayDay ? `Dia ${dayNumber} de ${plan.foguinho_dias}` : 'Plano concluído'}
            </h1>
          </div>
          <div className="flex items-center gap-2 rounded-xl border-2 border-border-strong bg-surface px-4 py-3 shadow-[4px_4px_0_0_var(--shadow-color)]-sm" aria-label={`${streak} dias seguidos de foguinho`}>
            <Flame className="text-lilac" aria-hidden="true" />
            <span className="font-black">{streak}</span>
            <span className="text-sm font-bold text-secondary">dias de foguinho</span>
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[minmax(220px,0.7fr)_minmax(0,1.3fr)]">
          <section aria-labelledby="roadmap-title" className="rounded-xl border-2 border-border-strong bg-surface p-5 shadow-[4px_4px_0_0_var(--shadow-color)]">
            <h2 id="roadmap-title" className="text-xl font-black">A tua ofensiva</h2>
            <ol className="relative mt-5 space-y-3 before:absolute before:bottom-4 before:left-[19px] before:top-4 before:w-1 before:bg-border">
              {days.map((day) => {
                const done = isDayComplete(day, isLessonCompleted)
                const isToday = day.numero_dia === todayDay?.numero_dia
                const blocked = !done && !isToday
                return (
                  <li key={day.id || day.numero_dia} className="relative z-10">
                    <button
                      type="button"
                      disabled={blocked}
                      aria-current={isToday ? 'step' : undefined}
                      aria-label={`Dia ${day.numero_dia}${isToday ? ', Hoje' : done ? ', concluído' : ', bloqueado'}`}
                      onClick={() => setSelectedDayNumber(day.numero_dia)}
                      className={`flex min-h-12 w-full items-center gap-3 rounded-xl border-2 px-3 py-2 text-left font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)] ${
                        isToday
                          ? 'min-h-16 border-strong bg-brand-500 text-white shadow-[4px_4px_0_0_var(--shadow-color)]-sm'
                          : done
                            ? 'border-strong bg-brand-100 text-primary dark:bg-surface-muted'
                            : 'border-border bg-surface text-muted'
                      }`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-current ${isToday ? 'h-11 w-11' : ''}`}>
                        {done ? <Check size={18} /> : blocked ? <LockKeyhole size={16} /> : day.numero_dia}
                      </span>
                      <span className="flex-1">Dia {day.numero_dia}</span>
                      {isToday && <span className="rounded-full bg-surface px-2 py-1 text-xs font-black text-primary">Hoje</span>}
                    </button>
                    {day.items?.length === 0 && (
                      <p className="ml-14 mt-1 text-xs text-muted">Conteúdo em expansão</p>
                    )}
                  </li>
                )
              })}
            </ol>
          </section>

          <section aria-labelledby="today-title" className="rounded-xl border-2 border-border-strong bg-surface p-5 shadow-[4px_4px_0_0_var(--shadow-color)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-secondary">{isViewingToday ? 'O próximo passo do teu plano' : `Dia ${selectedDay?.numero_dia}`}</p>
                <h2 id="today-title" className="text-2xl font-black">{isViewingToday ? 'Hoje' : selectedComplete ? 'Dia concluído' : 'Plano do dia'}</h2>
              </div>
              {selectedComplete && <span className="inline-flex items-center gap-1 rounded-full bg-brand-100 px-3 py-1 text-sm font-bold text-primary dark:bg-brand-900/40"><Check size={16} /> Concluído</span>}
            </div>

            {!selectedDay ? (
              <p className="mt-5 rounded-lg bg-brand-50 p-4 text-secondary dark:bg-brand-900/20">Parabéns! Concluíste todos os dias disponíveis do plano.</p>
            ) : (
              <div className="mt-5 space-y-4">
                {videos.map(({ item, lesson }) => (
                  <article key={item.id} className="rounded-xl border-2 border-border bg-surface-hover p-4">
                    <div className="flex items-start gap-3">
                      <PlayCircle className="mt-1 shrink-0 text-brand-500" />
                      <div className="min-w-0 flex-1">
                        <h3 className="font-black">{lesson?.title || 'Aula indisponível'}</h3>
                        <p className="mt-1 text-sm text-secondary">{lesson?.duration || 'Vídeo'}{itemStates.get(item.id) ? ' · Concluída' : ''}</p>
                      </div>
                    </div>
                    {lesson ? (
                      <Link to={`/video-aula/${lesson.id}`} className="mt-4 inline-block">
                        <Button size="sm">{itemStates.get(item.id) ? 'Rever aula' : 'Continuar aula'}</Button>
                      </Link>
                    ) : (
                      <p role="alert" className="mt-3 text-sm text-secondary">Esta aula não existe no catálogo estático. O dia não pode ser concluído.</p>
                    )}
                  </article>
                ))}

                {challenges.map((item) => {
                  const done = itemStates.get(item.id)
                  return (
                    <article key={item.id} className="rounded-xl border-2 border-border bg-surface p-4">
                      <div className="flex items-start gap-3">
                        <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-strong text-xs font-black">!</span>
                        <div>
                          <h3 className="font-black">Mini-desafio prático</h3>
                          <p className="mt-2 text-sm leading-relaxed text-secondary">{item.descricao || 'Mini-desafio prático a confirmar.'}</p>
                          {item.review_required && <p className="mt-2 text-xs font-bold text-secondary">Conteúdo pendente de revisão editorial.</p>}
                        </div>
                      </div>
                      <Button
                        className="mt-4"
                        size="sm"
                        variant={done ? 'secondary' : 'primary'}
                        disabled={done || savingChallenge === item.id || !isViewingToday}
                        onClick={() => markChallenge(item)}
                      >
                        {done ? <><Check size={16} /> Confirmado</> : savingChallenge === item.id ? 'A guardar…' : 'Confirmar desafio concluído'}
                      </Button>
                    </article>
                  )
                })}

                {selectedItems.length === 0 && (
                  <p className="rounded-lg bg-brand-50 p-4 text-secondary dark:bg-brand-900/20">Ainda não há aulas disponíveis neste dia. O plano está em expansão.</p>
                )}
              </div>
            )}
          </section>
        </div>

        {plan.status === 'expanding' && (
          <p className="mt-6 rounded-xl border-2 border-border-strong bg-brand-50 p-4 text-sm text-secondary dark:bg-brand-900/20">
            O catálogo ainda não cobre todos os dias do teu plano sem repetir aulas. Os dias sem conteúdo ficam bloqueados até a biblioteca crescer.
          </p>
        )}
      </div>
    </>
  )
}
