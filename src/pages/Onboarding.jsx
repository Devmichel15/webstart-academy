import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, Check, LoaderCircle, MessageCircleMore, Sparkles } from 'lucide-react'
import { SEO } from '../components/seo/SEO'
import { Button } from '../components/ui/Button'
import { useAuthContext } from '../contexts/AuthContext.jsx'
import { getAssessmentStatus } from '../services/learningProfileService.js'
import { getOnboardingStatus, saveOnboardingProgress } from '../services/onboardingService.js'
import { generateAndSaveStudyPlan, getStudyPlan } from '../services/studyPlanService.js'
import { getLessonById } from '../data/lessons/index.js'
import { getSelectableCourses } from '../data/courseCategories.js'
import { ONBOARDING_RULE_OPTIONS } from '../utils/onboardingRuleOptions.js'

const STEPS = [
  { title: 'Como queres que te chamemos?', description: 'Dá um nome à tua nova rotina de estudos.' },
  { title: 'O que queres aprender?', description: 'Escolhe a direção principal do teu plano.' },
  { title: 'Qual curso queres fazer?', description: 'Escolhe o teu curso principal.' },
  { title: 'Qual é o teu nível hoje?', description: 'Vamos ajustar o ponto de partida.' },
  { title: 'O que mais te impede de estudar?', description: 'Escolhe todas as opções que se aplicam.' },
  { title: 'Quanto tempo tens por dia?', description: 'Um plano possível é melhor que um plano perfeito.' },
  { title: 'Quando preferes estudar?', description: 'Usaremos esta hora nos lembretes.' },
  { title: 'Escolhe o teu foguinho', description: 'Estudar um pouco todos os dias sem falhar.' },
  { title: 'O teu plano está pronto para nascer', description: 'Confirma as escolhas antes de gerar.' },
]

const selectableCourses = getSelectableCourses()
const asOptions = (values) => values.map((value) => ({ value, label: value }))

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

const LOADING_STEPS = [
  'A analisar o teu objetivo',
  'A escolher aulas existentes',
  'A organizar os teus dias',
]

export default function Onboarding() {
  const { user } = useAuthContext()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [loadingStep, setLoadingStep] = useState(0)
  const [plan, setPlan] = useState(null)
  const [hasExistingAccount, setHasExistingAccount] = useState(false)
  const [wasOnboardingCompleted, setWasOnboardingCompleted] = useState(false)
  const [saveError, setSaveError] = useState('')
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

  useEffect(() => {
    let active = true
    if (!user?.id) return undefined

    Promise.all([
      getOnboardingStatus(user.id),
      getAssessmentStatus(user.id).catch(() => false),
      getStudyPlan(user.id).catch(() => null),
    ]).then(([row, assessmentCompleted, existingPlan]) => {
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
          setStep(STEPS.length)
        } else if (!row.curso_escolhido) {
          setStep(3)
        } else {
          setStep(Math.min(Math.max(row.passo_atual || 1, 1), STEPS.length))
        }
      }
      setHasExistingAccount(Boolean(assessmentCompleted))
      setLoading(false)
    }).catch(() => {
      if (active) setLoading(false)
    })

    return () => { active = false }
  }, [user?.id, navigate])

  useEffect(() => {
    if (!generating) return undefined
    const timers = LOADING_STEPS.map((_, index) =>
      window.setTimeout(() => setLoadingStep(index), index * 650),
    )
    return () => timers.forEach(window.clearTimeout)
  }, [generating])

  const current = STEPS[step - 1]
  const question = QUESTIONS[step]
  const selectedCourse = selectableCourses.find((course) => course.id === answers.curso_escolhido)
  const progress = (step / STEPS.length) * 100

  const canContinue = useMemo(() => {
    if (step === 1) return answers.display_name.trim().length >= 2
    if (!question) return false
    if (question.multiple) return answers[question.column].length > 0
    return Boolean(answers[question.column])
  }, [step, answers, question])

  async function persist(nextAnswers, nextStep) {
    if (!user?.id) return false
    setSaveError('')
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
  }

  async function nameChange(event) {
    const nextAnswers = { ...answers, display_name: event.target.value }
    setAnswers(nextAnswers)
    setSaveError('')
  }

  async function continueStep() {
    if (!canContinue) return
    const nextStep = Math.min(step + 1, STEPS.length)
    const saved = await persist(answers, nextStep)
    if (!saved) return
    setStep(nextStep)
  }

  async function generatePlan() {
    if (!user?.id) return
    if (!answers.curso_escolhido && !wasOnboardingCompleted) {
      setStep(3)
      setSaveError('Escolhe um curso principal para continuares.')
      return
    }
    setGenerating(true)
    setLoadingStep(0)
    setSaveError('')
    try {
      const saved = await persist({ ...answers }, STEPS.length)
      if (!saved) return
      await new Promise((resolve) => window.setTimeout(resolve, 2100))

      const completed = await saveOnboardingProgress(user.id, {
        ...answers,
        status: 'completed',
        passo_atual: STEPS.length,
        completed_at: new Date().toISOString(),
      })
      if (!completed) throw new Error('Não foi possível concluir o onboarding.')
      const savedPlan = await generateAndSaveStudyPlan(user.id, answers)
      setPlan(savedPlan)
    } catch (error) {
      console.error(JSON.stringify(error, null, 2))
      setSaveError('Não foi possível guardar a tua resposta. Verifica a ligação e tenta novamente.')
    } finally {
      setGenerating(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <LoaderCircle className="animate-spin text-accent" aria-label="A carregar" />
      </div>
    )
  }

  if (plan) {
    const planDays = plan.days || []
    return (
      <main className="min-h-screen bg-canvas px-4 py-8 text-primary sm:px-6">
        <SEO title="Meu plano" description="Plano de estudos personalizado da Webstart." />
        <div className="mx-auto max-w-4xl">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
            <p className="mb-2 text-sm font-bold uppercase tracking-widest text-secondary">Plano gerado</p>
            <h1 className="text-3xl font-black sm:text-5xl">Olá, {answers.display_name}</h1>
            <p className="mt-3 text-secondary">
              Tens um plano de {plan.foguinho_dias} dias para {selectedCourse?.title || 'Desenvolvimento Web'}.
            </p>
          </motion.div>
          <div className="mt-8 space-y-3">
            {planDays.map((day, index) => {
              const items = day.items || []
              return (
                <motion.section
                  key={day.id || day.numero_dia}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.08 }}
                  className="rounded-xl border-3 border-strong bg-surface p-4 shadow-hard-sm"
                >
                  <h2 className="font-black">Dia {day.numero_dia}</h2>
                  {items.length === 0 ? (
                    <p className="mt-2 text-sm text-secondary">Sem aula disponível nesta etapa.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {items.map((item) => {
                        const lesson = item.tipo === 'video' ? getLessonById(item.aula_id) : null
                        return (
                          <li key={item.id} className="rounded-lg bg-surface-hover px-3 py-2 text-sm">
                            {item.tipo === 'exercicio'
                              ? 'Mini-desafio prático — a confirmar'
                              : lesson?.title || item.aula_id}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </motion.section>
              )
            })}
          </div>
          {plan.status === 'expanding' && (
            <p className="mt-5 rounded-lg border-2 border-border-strong bg-accent-soft p-3 text-sm text-secondary">
              Este plano está marcado como em expansão: o catálogo atual ainda não cobre todos os dias sem repetir aulas.
            </p>
          )}
          <Button className="mt-8 w-full sm:w-auto" onClick={() => navigate('/')}>
            Começar a estudar
          </Button>
        </div>
      </main>
    )
  }

  return (
    <>
      <SEO title="Novo onboarding" description="Constrói o teu plano de estudos personalizado." />
      <main className="grid min-h-screen bg-canvas lg:grid-cols-[minmax(280px,38%)_1fr]">
        <aside className="border-b-3 border-strong bg-surface p-5 sm:p-8 lg:border-b-0 lg:border-r-3">
          <div className="mx-auto max-w-md lg:mx-0">
            <p className="text-sm font-bold text-secondary">Passo {step} de {STEPS.length}</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-accent-soft" aria-label={`Progresso: ${Math.round(progress)}%`}>
              <motion.div className="h-full rounded-full bg-accent" animate={{ width: `${progress}%` }} />
            </div>
            <h1 className="mt-8 text-3xl font-black leading-tight sm:text-4xl">{current.title}</h1>
            <p className="mt-3 text-secondary">{current.description}</p>
            {step > 1 && (
              <button type="button" disabled={saving} onClick={() => setStep((value) => Math.max(value - 1, 1))} className="mt-8 inline-flex items-center gap-2 text-sm font-bold text-secondary hover:text-primary disabled:opacity-50">
                <ArrowLeft size={16} /> Voltar
              </button>
            )}
          </div>
        </aside>

        <section className="flex min-h-[560px] items-center p-4 sm:p-8" aria-live="polite">
          <div className="mx-auto w-full max-w-xl">
            {generating ? (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-xl border-3 border-strong bg-surface p-6 shadow-hard">
                <Sparkles className="mb-5 text-accent" />
                <h2 className="text-2xl font-black">A montar o teu plano</h2>
                <ul className="mt-5 space-y-3">
                  {LOADING_STEPS.map((label, index) => (
                    <li key={label} className={`flex items-center gap-3 rounded-lg px-3 py-2 ${index <= loadingStep ? 'bg-accent-soft text-primary' : 'text-muted'}`}>
                      {index < loadingStep ? <Check size={18} /> : index === loadingStep ? <LoaderCircle size={18} className="animate-spin" /> : <span className="h-4 w-4 rounded-full border-2 border-current" />}
                      <span className="font-bold">{label}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            ) : (
              <motion.div key={step} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-strong bg-accent-soft text-accent">
                    <MessageCircleMore size={19} />
                  </div>
                  <div className="rounded-xl border-2 border-strong bg-surface px-4 py-3 shadow-hard-sm">
                    {step === 1
                      ? <p>{hasExistingAccount ? 'Já tens conta na Webstart. Temos uma novidade: vamos montar o teu plano de estudos.' : 'Olá! Vamos montar o teu plano de estudos.'}</p>
                      : <p>{current.description}</p>}
                  </div>
                </div>

                {step === 1 && (
                  <div className="ml-13">
                    <label className="mb-2 block text-sm font-bold" htmlFor="display-name">Como te chamamos</label>
                    <input
                      id="display-name"
                      value={answers.display_name}
                      onChange={nameChange}
                      disabled={saving}
                      placeholder="O teu nome"
                      className="w-full rounded-lg border-3 border-strong bg-surface px-4 py-3 text-primary outline-none focus:ring-4 focus:ring-accent-soft"
                    />
                  </div>
                )}

                {step >= 2 && step <= 8 && (
                  <div className="ml-13 flex flex-wrap gap-2">
                    {question.options.map((option) => {
                      const selected = question.multiple
                        ? answers[question.column].includes(option.value)
                        : answers[question.column] === option.value
                      return (
                        <button
                          key={String(option.value)}
                          type="button"
                          disabled={saving}
                          onClick={() => choose(step, option.value)}
                          aria-pressed={selected}
                          className={`rounded-lg border-3 px-4 py-3 text-left text-sm font-bold transition ${
                            selected
                              ? 'border-strong bg-accent text-white shadow-hard-sm'
                              : 'border-strong bg-surface text-primary shadow-hard-sm hover:bg-surface-hover'
                          }`}
                        >
                          {option.label}
                          {step === 2 && option.value === 'Dev mobile' && <span className="ml-2 text-xs opacity-80">Em breve</span>}
                          {step === 2 && option.value === 'Cibersegurança' && <span className="ml-2 text-xs opacity-80">Em breve</span>}
                        </button>
                      )
                    })}
                  </div>
                )}

                {saveError && (
                  <p role="alert" className="ml-13 rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">
                    {saveError}
                  </p>
                )}

                {step === STEPS.length && (
                  <div className="ml-13 space-y-2 rounded-xl border-3 border-strong bg-surface p-4 shadow-hard-sm">
                    <p><strong>Nome:</strong> {answers.display_name}</p>
                    <p><strong>Objetivo:</strong> {answers.objetivo}</p>
                    <p><strong>Curso principal:</strong> {selectedCourse?.title || 'Não definido'}</p>
                    {answers.objetivo !== 'Desenvolvimento Web' && (
                      <p className="text-sm text-secondary">Mobile e Cibersegurança estão em breve. Enquanto isso, geraremos um plano de Desenvolvimento Web.</p>
                    )}
                    <p><strong>Nível:</strong> {answers.nivel}</p>
                    <p><strong>Tempo diário:</strong> {answers.tempo_diario}</p>
                    <p><strong>Hora:</strong> {answers.hora_estudo}</p>
                    <p><strong>Foguinho:</strong> {answers.foguinho_dias} dias</p>
                  </div>
                )}

                {step < STEPS.length && (
                  <div className="ml-13 flex justify-end">
                    <Button onClick={continueStep} disabled={!canContinue || saving}>
                      {saving ? 'A guardar…' : 'Continuar'}
                    </Button>
                  </div>
                )}
                {step === STEPS.length && (
                  <div className="ml-13 flex justify-end">
                    <Button onClick={generatePlan}>Gerar o meu plano</Button>
                  </div>
                )}
              </motion.div>
            )}
          </div>
        </section>
      </main>
    </>
  )
}
