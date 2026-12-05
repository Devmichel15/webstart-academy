import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { SEO } from '../components/seo/SEO'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Chip } from '../components/ui/Chip'
import { Checklist } from '../components/ui/Checklist'
import { ProgressBar } from '../components/ui/ProgressBar'
import { SelectCard } from '../components/ui/SelectCard'
import { TextInput } from '../components/ui/TextInput'
import { Ticket } from '../components/ui/Ticket'
import { useAuthContext } from '../contexts/AuthContext.jsx'
import { getAssessmentStatus } from '../services/learningProfileService.js'
import { getOnboardingStatus, saveOnboardingProgress } from '../services/onboardingService.js'
import { generateAndSaveStudyPlan, getStudyPlan } from '../services/studyPlanService.js'
import { getLessonById } from '../data/lessons/index.js'
import { getCourseCategory, getSelectableCourses } from '../data/courseCategories.js'
import { ONBOARDING_STEPS } from '../data/onboardingSteps.js'
import { allVideoLessons } from '../data/lessons/index.js'
import { ONBOARDING_RULE_OPTIONS } from '../utils/onboardingRuleOptions.js'

const selectableCourses = getSelectableCourses()
const asOptions = (values) => values.map((value) => ({ value, label: value }))
const CATEGORY_LABELS = {
  frontend: 'Frontend',
  backend: 'Backend',
  'banco-de-dados': 'Banco de dados',
}
const COURSE_FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'frontend', label: 'Frontend' },
  { id: 'backend', label: 'Backend' },
  { id: 'banco-de-dados', label: 'Banco de dados' },
]

const QUESTIONS = {
  2: { column: 'objetivo', options: asOptions(ONBOARDING_RULE_OPTIONS.objetivo) },
  3: {
    column: 'curso_escolhido',
    options: selectableCourses.map(({ id, title }) => ({ value: id, label: title })),
  },
  4: { column: 'nivel', options: asOptions(ONBOARDING_RULE_OPTIONS.nivel) },
  5: {
    column: 'bloqueios',
    multiple: true,
    options: asOptions(['Não sei por onde começar', 'Há conteúdo demais e confundo-me', 'Falta de disciplina', 'Ninguém me orienta', 'Internet/dados', 'Falta de tempo', 'Conteúdo muito difícil de entender']),
  },
  6: { column: 'tempo_diario', options: asOptions(ONBOARDING_RULE_OPTIONS.tempo_diario) },
  7: { column: 'hora_estudo', options: asOptions(['07:00', '12:00', '18:00', '20:00', '21:30']) },
  8: {
    column: 'foguinho_dias',
    options: ONBOARDING_RULE_OPTIONS.foguinho_dias.map((value) => ({
      value,
      label: `${value} dias`,
    })),
  },
}

export default function Onboarding() {
  const { user } = useAuthContext()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [loadingStep, setLoadingStep] = useState(0)
  const [plan, setPlan] = useState(null)
  const [wasOnboardingCompleted, setWasOnboardingCompleted] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [retryAction, setRetryAction] = useState(null)
  const [courseFilter, setCourseFilter] = useState('all')
  const [answers, setAnswers] = useState({
    display_name: '',
    objetivo: '',
    curso_escolhido: '',
    nivel: '',
    bloqueios: [],
    tempo_diario: '',
    hora_estudo: '',
    foguinho_dias: null,
  })
  const [step, setStep] = useState(1)

  const selectedCourse = useMemo(
    () => selectableCourses.find((course) => course.id === answers.curso_escolhido),
    [answers.curso_escolhido],
  )
  const generatingSteps = useMemo(() => [
    `Aulas de ${selectedCourse?.title || 'o curso escolhido'} escolhidas`,
    'A organizar os teus dias',
    'A guardar o teu plano',
  ], [selectedCourse?.title])

  useEffect(() => {
    let active = true
    if (!user?.id) return undefined

    Promise.all([
      getOnboardingStatus(user.id),
      getAssessmentStatus(user.id).catch(() => false),
      getStudyPlan(user.id).catch(() => null),
    ]).then(([row, , existingPlan]) => {
      if (!active) return
      if (row?.status === 'completed' && existingPlan) {
        navigate('/', { replace: true })
        return
      }
      if (row) {
        setWasOnboardingCompleted(row.status === 'completed')
        const blockers = row.bloqueios
        setAnswers({
          display_name: row.display_name || '',
          objetivo: row.objetivo || '',
          curso_escolhido: row.curso_escolhido || '',
          nivel: row.nivel || '',
          bloqueios: Array.isArray(blockers) ? blockers : (blockers ? [blockers] : []),
          tempo_diario: row.tempo_diario || '',
          hora_estudo: row.hora_estudo || '',
          foguinho_dias: row.foguinho_dias || null,
        })
        if (row.status === 'completed') {
          setStep(ONBOARDING_STEPS.length)
        } else if (!row.curso_escolhido) {
          setStep(3)
        } else {
          setStep(Math.min(Math.max(row.passo_atual || 1, 1), ONBOARDING_STEPS.length))
        }
      }
      setLoading(false)
    }).catch(() => {
      if (active) setLoading(false)
    })

    return () => { active = false }
  }, [user?.id, navigate])

  const current = ONBOARDING_STEPS[step - 1]
  const question = QUESTIONS[step]
  const filteredCourses = courseFilter === 'all'
    ? selectableCourses
    : selectableCourses.filter((course) => getCourseCategory(course.id) === courseFilter)

  useEffect(() => {
    if (!generating) return undefined
    const timers = generatingSteps.map((_, index) =>
      window.setTimeout(() => setLoadingStep(index), index * 650),
    )
    return () => timers.forEach(window.clearTimeout)
  }, [generating, generatingSteps])

  const canContinue = useMemo(() => {
    if (step === 1) return answers.display_name.trim().length >= 2
    if (!question) return false
    if (question.multiple) return answers[question.column].length > 0
    return Boolean(answers[question.column])
  }, [step, answers, question])

  async function persist(nextAnswers, nextStep, onRetry) {
    if (!user?.id) return false
    setSaveError('')
    setRetryAction(null)
    setSaving(true)
    try {
      await saveOnboardingProgress(user.id, {
        ...nextAnswers,
        status: 'in_progress',
        passo_atual: nextStep,
        completed_at: null,
      })
      return true
    } catch (error) {
      console.error(JSON.stringify(error, null, 2))
      setSaveError('Não foi possível guardar a tua resposta. Verifica a ligação e tenta novamente.')
      setRetryAction(() => onRetry)
      return false
    } finally {
      setSaving(false)
    }
  }

  function choose(questionStep, value) {
    const activeQuestion = QUESTIONS[questionStep]
    if (!activeQuestion) return
    const { column, multiple } = activeQuestion
    let nextAnswers
    if (multiple) {
      const currentValues = answers[column]
      const exists = currentValues.includes(value)
      const values = exists
        ? currentValues.filter((item) => item !== value)
        : [...currentValues, value]
      nextAnswers = { ...answers, [column]: values }
    } else {
      nextAnswers = { ...answers, [column]: value }
    }
    setAnswers(nextAnswers)
    setSaveError('')
    setRetryAction(null)
  }

  async function nameChange(event) {
    const nextAnswers = { ...answers, display_name: event.target.value }
    setAnswers(nextAnswers)
    setSaveError('')
    setRetryAction(null)
  }

  async function continueStep() {
    if (!canContinue) return
    const nextStep = Math.min(step + 1, ONBOARDING_STEPS.length)
    const saved = await persist(answers, nextStep, () => continueStep())
    if (!saved) return
    setStep(nextStep)
  }

  async function generatePlan() {
    if (!user?.id) return
    if (!answers.curso_escolhido && !wasOnboardingCompleted) {
      setStep(3)
      setSaveError('Escolhe um curso principal para continuares.')
      setRetryAction(null)
      return
    }
    setGenerating(true)
    setLoadingStep(0)
    setSaveError('')
    setRetryAction(null)
    try {
      const saved = await persist({ ...answers }, ONBOARDING_STEPS.length, () => generatePlan())
      if (!saved) return
      await new Promise((resolve) => window.setTimeout(resolve, 2100))

      const completed = await saveOnboardingProgress(user.id, {
        ...answers,
        status: 'completed',
        passo_atual: ONBOARDING_STEPS.length,
        completed_at: new Date().toISOString(),
      })
      if (!completed) throw new Error('Não foi possível concluir o onboarding.')
      const savedPlan = await generateAndSaveStudyPlan(user.id, answers)
      setPlan(savedPlan)
    } catch (error) {
      console.error(JSON.stringify(error, null, 2))
      setSaveError('Não foi possível gerar o plano. As tuas respostas continuam guardadas.')
      setRetryAction(() => () => generatePlan())
    } finally {
      setGenerating(false)
    }
  }

  const summaryTickets = [
    { label: 'Nome', value: answers.display_name },
    { label: 'Objetivo', value: answers.objetivo },
    { label: 'Nível', value: answers.nivel },
    { label: 'Curso', value: selectedCourse?.title || (wasOnboardingCompleted ? 'Não definido' : '') },
    { label: 'Bloqueios', value: answers.bloqueios.join(' · ') || 'Nenhum' },
    { label: 'Tempo diário', value: answers.tempo_diario },
    { label: 'Hora', value: answers.hora_estudo },
    { label: 'Foguinho', value: answers.foguinho_dias ? `${answers.foguinho_dias} dias` : '' },
  ]

  function renderPlan({ day, index }) {
    const dayItems = (day.items || []).filter((item) =>
      item.tipo === 'video' || (item.tipo === 'exercicio' && item.descricao),
    )
    return (
      <section
        key={day.id || day.numero_dia}
        className={`ob-plan-day ${index === 0 ? 'is-first' : ''}`}
        aria-label={`Dia ${day.numero_dia}`}
      >
        <h2>Dia {day.numero_dia}</h2>
        {dayItems.length === 0 ? (
          <p className="ob-empty-plan">Sem aula disponível nesta etapa.</p>
        ) : dayItems.map((item, itemIndex) => {
          if (item.tipo === 'exercicio') {
            return (
              <div className="ob-plan-item" key={item.id}>
                <span className="ob-plan-item-title">Mini-desafio · {item.aula_titulo || 'Prática'}</span>
                <span className="ob-plan-item-meta">{item.descricao}</span>
              </div>
            )
          }
          const lesson = getLessonById(item.aula_id)
          const durationLabel = {
            'Até 30 minutos': 'até 30 min',
            '1 hora': 'até 1 h',
            'Mais de 1 hora': 'mais de 1 h',
          }[answers.tempo_diario] || 'duração flexível'
          return (
            <div className="ob-plan-item" key={item.id}>
              <span className="ob-plan-item-title">
                Aula {String(itemIndex + 1).padStart(2, '0')} · {item.aula_titulo || lesson?.title || item.aula_id}
              </span>
              <span className="ob-plan-item-meta">{answers.hora_estudo || 'Hora a definir'} · {durationLabel}</span>
            </div>
          )
        })}
      </section>
    )
  }

  if (loading) {
    return (
      <main className="ws-onboarding">
        <SEO title="A carregar onboarding" />
        <ProgressBar variant="onboarding" current={step} total={ONBOARDING_STEPS.length} />
        <div className="ob-stage">
          <Card variant="onboarding" className="ob-loading-card" aria-live="polite">
            A preparar o teu espaço de estudo…
          </Card>
        </div>
      </main>
    )
  }

  if (plan) {
    return (
      <main className="ws-onboarding">
        <SEO title="Meu plano" description="Plano de estudos personalizado da Webstart." />
        <div className="ob-stage ob-plan-stage">
          <div className="ob-card-back" aria-hidden="true" />
          <Card variant="onboarding" className="ob-plan-card">
            <section className="ob-main ob-plan-main">
              <Chip className="ob-step-chip">Plano pronto</Chip>
              <h1 className="ob-heading">Olá, {answers.display_name}. Começa hoje.</h1>
              <p className="ob-plan-lead">
                {selectedCourse?.title || 'O teu plano de estudos'} · {answers.tempo_diario || 'tempo flexível'} por dia · estudo às {answers.hora_estudo || 'hora escolhida'}.
              </p>
              <Button className="ob-button ob-plan-action" onClick={() => navigate('/')}>
                Começar a estudar
              </Button>
              {plan.status === 'expanding' && (
                <div className="ob-error" role="status">
                  O catálogo atual ainda não cobre todos os dias sem repetir aulas.
                </div>
              )}
            </section>
            <aside className="ob-panel ob-plan-panel" aria-label="Plano diário">
              <h2 className="ob-illustration-title">Os teus dias</h2>
              <div className="ob-plan-days">
                {(plan.days || []).map((day, index) => renderPlan({ day, index }))}
              </div>
            </aside>
          </Card>
        </div>
      </main>
    )
  }

  const isCourseStep = step === 3
  const isFinalStep = step === ONBOARDING_STEPS.length
  const title = generating ? 'A montar o teu plano' : current.title
  const description = generating
    ? 'Só estamos a juntar as peças. Leva uns segundos.'
    : current.description

  return (
    <main className="ws-onboarding">
      <SEO title="Novo onboarding" description="Constrói o teu plano de estudos personalizado." />
      <ProgressBar variant="onboarding" current={step} total={ONBOARDING_STEPS.length} />
      <div className={`ob-stage ${isCourseStep ? 'is-course' : ''}`}>
        <div className="ob-card-back" aria-hidden="true" />
        <Card
          variant="onboarding"
          className={isCourseStep ? 'ob-card-course' : ''}
        >
          <section className="ob-main">
            {isCourseStep && !generating ? (
              <div className="ob-course-header">
                <div className="ob-course-header-copy">
                  <Chip className="ob-step-chip">Passo {step} de {ONBOARDING_STEPS.length}</Chip>
                  <h1 className="ob-heading">{current.title}</h1>
                  <p className="ob-support">{current.description}</p>
                </div>
                <div className="ob-course-filters" role="group" aria-label="Filtrar cursos por categoria">
                  {COURSE_FILTERS.map((filter) => (
                    <button
                      key={filter.id}
                      type="button"
                      className="ob-filter"
                      aria-pressed={courseFilter === filter.id}
                      onClick={() => setCourseFilter(filter.id)}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <Chip className="ob-step-chip">
                  Passo {step} de {ONBOARDING_STEPS.length}
                </Chip>
                <h1 className="ob-heading">{title}</h1>
                <p className="ob-support">{description}</p>
              </>
            )}

            {generating ? (
              <Checklist items={generatingSteps} activeIndex={loadingStep} />
            ) : step === 1 ? (
              <TextInput
                id="display-name"
                label="O teu nome"
                className="ob-control"
                value={answers.display_name}
                onChange={nameChange}
                disabled={saving}
                placeholder="Como te chamamos?"
                autoComplete="given-name"
              />
            ) : isCourseStep ? (
              <div className="ob-options ob-course-options" role="radiogroup" aria-label="Escolhe o curso principal">
                {filteredCourses.map((course, index) => {
                  const category = getCourseCategory(course.id)
                  const lessonCount = allVideoLessons.filter((lesson) => lesson.courseId === course.id).length
                  const selected = answers.curso_escolhido === course.id
                  return (
                    <SelectCard
                      key={course.id}
                      value={course.id}
                      label={`${course.title}, ${CATEGORY_LABELS[category]}, ${lessonCount} aulas`}
                      selected={selected}
                      first={index === 0}
                      groupHasSelection={filteredCourses.some((item) => item.id === answers.curso_escolhido)}
                      onSelect={(value) => choose(step, value)}
                      className="ob-course-card"
                      aria-label={`${course.title}, ${CATEGORY_LABELS[category]}, ${lessonCount} aulas`}
                      disabled={saving}
                    >
                      <span className="ob-course-icon" aria-hidden="true">&lt;/&gt;</span>
                      <span>
                        <span className="ob-course-title">{course.title}</span>
                        <span className="ob-course-meta">{CATEGORY_LABELS[category]} · {lessonCount} aulas</span>
                      </span>
                    </SelectCard>
                  )
                })}
              </div>
            ) : isFinalStep ? (
              <div className="ob-summary-grid">
                {summaryTickets.map((ticket) => (
                  <Ticket
                    key={ticket.label}
                    label={ticket.label}
                    value={ticket.value}
                    variant={ticket.label === 'Curso' ? 'lilac' : 'default'}
                  />
                ))}
              </div>
            ) : (
              <div
                className="ob-options"
                role={question.multiple ? 'group' : 'radiogroup'}
                aria-label={current.title}
              >
                {question.options.map((option, index) => {
                  const selected = question.multiple
                    ? answers[question.column].includes(option.value)
                    : answers[question.column] === option.value
                  return (
                    <SelectCard
                      key={String(option.value)}
                      value={option.value}
                      label={option.label}
                      selected={selected}
                      multiple={question.multiple}
                      first={index === 0}
                      groupHasSelection={question.multiple
                        ? answers[question.column].length > 0
                        : Boolean(answers[question.column])}
                      onSelect={(value) => choose(step, value)}
                      disabled={saving}
                    />
                  )
                })}
              </div>
            )}

            {saveError && (
              <div className="ob-error" role="alert">
                <p>{saveError}</p>
                {retryAction && (
                  <Button
                    className="ob-button"
                    onClick={() => retryAction()}
                    disabled={saving || generating}
                  >
                    Tentar de novo
                  </Button>
                )}
              </div>
            )}

            <div className="ob-actions">
              <Button
                variant="ghost"
                className="ob-button ob-button-ghost"
                disabled={step === 1 || saving || generating}
                aria-disabled={step === 1 || saving || generating}
                onClick={() => setStep((value) => Math.max(value - 1, 1))}
              >
                Voltar
              </Button>
              {!isFinalStep ? (
                <Button
                  className="ob-button"
                  onClick={continueStep}
                  disabled={!canContinue || saving || generating}
                  aria-disabled={!canContinue || saving || generating}
                >
                  {saving ? 'A guardar…' : 'Continuar'}
                </Button>
              ) : (
                <Button
                  className="ob-button"
                  onClick={generatePlan}
                  disabled={generating || saving}
                >
                  Gerar o meu plano
                </Button>
              )}
            </div>
          </section>

          {!isCourseStep && (
            <aside className="ob-panel" aria-label={generating || isFinalStep ? 'Resumo do plano' : 'Exemplo do plano de estudos'}>
              {generating || isFinalStep ? (
                <div className="ob-summary-grid">
                  {summaryTickets.map((ticket) => (
                    <Ticket
                      key={ticket.label}
                      label={ticket.label}
                      value={ticket.value}
                      variant={ticket.label === 'Curso' ? 'lilac' : 'default'}
                    />
                  ))}
                </div>
              ) : (
                <>
                  <div className="ob-illustration">
                    <p className="ob-illustration-title">Uma rotina que cabe no teu dia</p>
                    {['Aulas escolhidas para ti', 'Pequenos passos, todos os dias', 'Progresso ao teu ritmo'].map((item, index) => (
                      <div className={`ob-illustration-row ${index < 2 ? 'is-done' : ''}`} key={item}>
                        <span className="ob-illustration-check" aria-hidden="true">{index < 2 ? '✓' : ''}</span>
                        {item}
                      </div>
                    ))}
                  </div>
                  <span className="ob-seal">{answers.foguinho_dias || 7} dias seguidos</span>
                </>
              )}
            </aside>
          )}
        </Card>
      </div>
    </main>
  )
}
