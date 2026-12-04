import { describe, expect, it } from 'vitest'
import { generateStudyPlan, getPlanVideosPerDay } from '../utils/studyPlanGenerator.js'
import { allVideoLessons } from '../data/lessons/index.js'

describe('gerador determinístico do plano de estudos', () => {
  it('gera 7 dias de Web com vídeo e mini-desafio em cada dia', () => {
    const plan = generateStudyPlan({
      objetivo: 'Desenvolvimento Web',
      nivel: 'Nunca programei antes',
      tempo_diario: 'Até 30 minutos',
      foguinho_dias: 7,
    })

    expect(plan.days).toHaveLength(7)
    for (const day of plan.days) {
      expect(day.items.some((item) => item.type === 'video')).toBe(true)
      expect(day.items.some((item) => item.type === 'exercicio')).toBe(true)
    }
  })

  it('usa exclusivamente IDs existentes no catálogo estático', () => {
    const plan = generateStudyPlan({
      objetivo: 'Desenvolvimento Web',
      nivel: 'Nunca programei antes',
      tempo_diario: '1 hora',
      foguinho_dias: 14,
    })
    const knownIds = new Set(allVideoLessons.map((lesson) => lesson.id))
    const videoItems = plan.days.flatMap((day) => day.items).filter((item) => item.type === 'video')

    expect(videoItems.every((item) => knownIds.has(item.id))).toBe(true)
  })

  it('não repete aulas num plano mais longo quando há catálogo suficiente', () => {
    const plan = generateStudyPlan({
      objetivo: 'Desenvolvimento Web',
      nivel: 'Nunca programei antes',
      tempo_diario: 'Mais de 1 hora',
      foguinho_dias: 30,
    })
    const videoIds = plan.days
      .flatMap((day) => day.items)
      .filter((item) => item.type === 'video')
      .map((item) => item.id)

    expect(new Set(videoIds).size).toBe(videoIds.length)
  })

  it('marca em expansão quando o catálogo não cobre os dias', () => {
    const plan = generateStudyPlan({
      objetivo: 'Desenvolvimento Web',
      nivel: 'Já tenho experiência',
      tempo_diario: 'Mais de 1 hora',
      foguinho_dias: 50,
    })
    expect(plan.status).toBe('expanding')
  })

  it('define a quantidade de vídeos pelo tempo diário', () => {
    expect(getPlanVideosPerDay('Até 30 minutos')).toBe(1)
    expect(getPlanVideosPerDay('1 hora')).toBe(2)
    expect(getPlanVideosPerDay('Mais de 1 hora')).toBe(3)
  })
})
