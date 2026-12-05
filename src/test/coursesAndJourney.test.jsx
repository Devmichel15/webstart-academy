import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  isLessonCompleted: vi.fn(),
  getStudyPlan: vi.fn(),
  completePlanChallenge: vi.fn(),
  getMyStreak: vi.fn(),
}))

vi.mock('../hooks/useProgress.js', () => ({
  useProgress: () => ({ isLessonCompleted: mocks.isLessonCompleted, streak: 0 }),
}))

vi.mock('../contexts/AuthContext.jsx', () => ({
  useAuthContext: () => ({ user: { id: 'auth-user' } }),
}))

vi.mock('../components/ui/ThemeToggle', () => ({
  ThemeToggle: () => null,
}))

vi.mock('../services/studyPlanService.js', () => ({
  getStudyPlan: mocks.getStudyPlan,
  completePlanChallenge: mocks.completePlanChallenge,
}))

vi.mock('../services/streakService.js', () => ({
  getMyStreak: mocks.getMyStreak,
}))

import Courses from '../pages/Courses.jsx'
import Journey from '../pages/Journey.jsx'

describe('Cursos e Ofensiva', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.isLessonCompleted.mockReturnValue(false)
    mocks.getMyStreak.mockResolvedValue({ current_streak: 2 })
    mocks.getStudyPlan.mockResolvedValue({
      foguinho_dias: 7,
      status: 'active',
      days: [
        {
          id: 'day-1',
          numero_dia: 1,
          items: [
            { id: 'video-1', aula_id: 'html-vid-intro-1', tipo: 'video', status: 'pending' },
            { id: 'challenge-1', aula_id: 'html-vid-intro-1', tipo: 'exercicio', status: 'pending', descricao: 'Desafio para revisao', review_required: true },
          ],
        },
        { id: 'day-2', numero_dia: 2, items: [] },
      ],
    })
    mocks.completePlanChallenge.mockResolvedValue({ streakResult: null })
  })

  it('mostra filtros de categoria e filtra cursos por categoria', async () => {
    render(<MemoryRouter><Courses /></MemoryRouter>)

    expect(screen.getByRole('heading', { name: 'Cursos' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Todos' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Frontend' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Backend' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Banco de dados' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Web' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mobile' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Banco de dados' }))

    expect(await screen.findByText('SQL Intensivo com PostgreSQL')).toBeTruthy()
    expect(screen.queryByText('HTML5')).toBeNull()
  })

  it('mostra o dia atual, bloqueia dias futuros e grava a confirmacao do desafio', async () => {
    render(<MemoryRouter><Journey /></MemoryRouter>)

    expect(await screen.findByRole('heading', { name: 'Dia 1 de 7' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dia 2, bloqueado' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar desafio concluído' }))

    await waitFor(() => {
      expect(mocks.completePlanChallenge).toHaveBeenCalledWith('auth-user', 'challenge-1')
    })
    expect(screen.getByText('Conteúdo pendente de revisão editorial.')).toBeTruthy()
  })
})
