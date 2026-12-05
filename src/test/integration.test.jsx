import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockSupabase } from './harness.js'
import { makeAuthUser, makeProfile } from './fakeSupabase.js'
import { generateStudyPlan } from '../utils/studyPlanGenerator.js'

const AUTH_UID = '11111111-1111-4111-8111-111111111111'
const EMAIL = 'maria@webstart.test'
const PASSWORD = 'senha123'

let fake

beforeEach(() => {
  vi.resetModules()
  fake = mockSupabase({
    authUsers: [makeAuthUser({
      id: AUTH_UID,
      email: EMAIL,
      password: PASSWORD,
      name: 'Maria Silva',
    })],
  })
  fake.db.profiles.push(makeProfile({
    id: AUTH_UID,
    name: 'Maria Silva',
    email: EMAIL,
  }))
})

afterEach(() => vi.clearAllMocks())

describe('integração do novo onboarding e plano', () => {
  it('persiste respostas e retoma no passo certo', async () => {
    const onboardingService = await import('../services/onboardingService.js')
    await onboardingService.saveOnboardingProgress(AUTH_UID, {
      display_name: 'Maria',
      objetivo: 'Desenvolvimento Web',
      passo_atual: 3,
      status: 'in_progress',
    })

    const row = await onboardingService.getOnboardingStatus(AUTH_UID)
    expect(row.display_name).toBe('Maria')
    expect(row.objetivo).toBe('Desenvolvimento Web')
    expect(row.passo_atual).toBe(3)
  })

  it('grava null para respostas de texto ainda não respondidas', async () => {
    const onboardingService = await import('../services/onboardingService.js')
    await onboardingService.saveOnboardingProgress(AUTH_UID, {
      display_name: 'Maria',
      objetivo: '',
      nivel: '',
      bloqueios: 'Há conteúdo demais e confundo-me',
      tempo_diario: '',
      hora_estudo: '',
      foguinho_dias: null,
      status: 'in_progress',
      passo_atual: 1,
      completed_at: null,
    })

    const row = await onboardingService.getOnboardingStatus(AUTH_UID)
    expect(row.objetivo).toBeNull()
    expect(row.nivel).toBeNull()
    expect(row.bloqueios).toEqual(['Há conteúdo demais e confundo-me'])
    expect(row.tempo_diario).toBeNull()
    expect(row.hora_estudo).toBeNull()
    expect(row.foguinho_dias).toBeNull()
  })

  it('mantém bloqueios como array para string, array e respostas vazias', async () => {
    const onboardingService = await import('../services/onboardingService.js')
    const cases = [
      ['Não sei por onde começar', ['Não sei por onde começar']],
      [['Falta de tempo', 'Falta de disciplina'], ['Falta de tempo', 'Falta de disciplina']],
      ['', []],
      [null, []],
    ]

    for (const [bloqueios, expected] of cases) {
      await onboardingService.saveOnboardingProgress(AUTH_UID, {
        bloqueios,
        status: 'in_progress',
        passo_atual: 1,
      })
      const row = await onboardingService.getOnboardingStatus(AUTH_UID)
      expect(Array.isArray(row.bloqueios)).toBe(true)
      expect(row.bloqueios).toEqual(expected)
    }
  })

  it('rejeita respostas que não respeitam o CHECK de nivel antes do upsert', async () => {
    const onboardingService = await import('../services/onboardingService.js')
    await expect(onboardingService.saveOnboardingProgress(AUTH_UID, {
      nivel: 'Não sei por onde começar',
      status: 'in_progress',
      passo_atual: 3,
    })).rejects.toThrow('Valor inválido para "nivel"')
  })

  it('grava um curso válido e preserva null para onboarding antigo', async () => {
    const onboardingService = await import('../services/onboardingService.js')
    await onboardingService.saveOnboardingProgress(AUTH_UID, {
      curso_escolhido: 'react',
      status: 'in_progress',
      passo_atual: 4,
    })

    let row = await onboardingService.getOnboardingStatus(AUTH_UID)
    expect(row.curso_escolhido).toBe('react')

    await expect(onboardingService.saveOnboardingProgress(AUTH_UID, {
      curso_escolhido: 'mobile',
      status: 'in_progress',
      passo_atual: 4,
    })).rejects.toThrow('Curso não disponível no catálogo: mobile.')

    await onboardingService.saveOnboardingProgress(AUTH_UID, {
      curso_escolhido: null,
      status: 'completed',
      passo_atual: 9,
    })
    row = await onboardingService.getOnboardingStatus(AUTH_UID)
    expect(row.curso_escolhido).toBeNull()
    expect(row.status).toBe('completed')
  })

  it('guarda um plano persistido com dias e itens', async () => {
    const planService = await import('../services/studyPlanService.js')
    const onboardingService = await import('../services/onboardingService.js')

    await onboardingService.saveOnboardingProgress(AUTH_UID, {
      status: 'completed',
      passo_atual: 8,
      completed_at: new Date().toISOString(),
      display_name: 'Maria',
      objetivo: 'Desenvolvimento Web',
      nivel: 'Nunca programei antes',
      bloqueios: ['Falta de tempo'],
      tempo_diario: 'Até 30 minutos',
      hora_estudo: '18:00',
      foguinho_dias: 7,
    })

    await planService.generateAndSaveStudyPlan(AUTH_UID, {
      display_name: 'Maria',
      objetivo: 'Desenvolvimento Web',
      nivel: 'Nunca programei antes',
      tempo_diario: 'Até 30 minutos',
      foguinho_dias: 7,
    })

    const plan = await planService.getStudyPlan(AUTH_UID)
    expect(plan).toBeTruthy()
    expect(plan.foguinho_dias).toBe(7)
    expect(plan.days).toHaveLength(7)
  })

  it('cria vídeos concluídos a partir do progresso moderno e legado, preservando a data', async () => {
    const answers = {
      display_name: 'Maria',
      objetivo: 'Desenvolvimento Web',
      nivel: 'Nunca programei antes',
      tempo_diario: 'Até 30 minutos',
      foguinho_dias: 7,
    }
    const generated = generateStudyPlan(answers)
    const videoItems = generated.days
      .flatMap((day) => day.items)
      .filter((item) => item.type === 'video')
    const progressLessonId = videoItems[0].id
    const legacyLessonId = videoItems[1].id
    const completedAt = '2025-11-08T14:32:10.000Z'

    fake.db.lesson_progress.push({
      user_id: AUTH_UID,
      lesson_id: progressLessonId,
      completed: true,
      completed_at: completedAt,
    })
    fake.db.profiles[0].completed_lessons = [legacyLessonId]

    const planService = await import('../services/studyPlanService.js')
    const plan = await planService.generateAndSaveStudyPlan(AUTH_UID, answers)
    const items = plan.days.flatMap((day) => day.items)
    const progressItem = items.find((item) => item.aula_id === progressLessonId)
    const legacyItem = items.find((item) => item.aula_id === legacyLessonId)

    expect(progressItem).toMatchObject({
      status: 'completed',
      concluido_em: completedAt,
    })
    expect(legacyItem.status).toBe('completed')
    expect(legacyItem.concluido_em).toBeTruthy()
    expect(items.filter((item) => item.tipo === 'exercicio').every(
      (item) => item.status === 'pending',
    )).toBe(true)
  })

  it('não usa o assessment antigo como onboarding concluído', async () => {
    fake.db.learning_profiles.push({
      user_id: AUTH_UID,
      completed: true,
      assessment: { answeredAt: new Date().toISOString() },
      roadmap: {},
      metadata: { completed: true },
    })
    const onboardingService = await import('../services/onboardingService.js')
    expect(await onboardingService.getOnboardingStatus(AUTH_UID)).toBeNull()
  })
})
