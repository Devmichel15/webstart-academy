import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { SelectCard } from '../components/ui/SelectCard.jsx'
import { ONBOARDING_STEPS } from '../data/onboardingSteps.js'

const AUTH_UID = '11111111-1111-4111-8111-111111111111'

describe('UI acessível do onboarding', () => {
  it('deriva o total de passos do array e desativa continuar sem resposta', async () => {
    vi.resetModules()
    vi.doMock('../contexts/AuthContext.jsx', () => ({
      useAuthContext: () => ({ user: { id: AUTH_UID } }),
    }))
    vi.doMock('../services/onboardingService.js', () => ({
      getOnboardingStatus: vi.fn(async () => null),
      saveOnboardingProgress: vi.fn(async () => ({})),
    }))
    vi.doMock('../services/learningProfileService.js', () => ({
      getAssessmentStatus: vi.fn(async () => false),
    }))
    vi.doMock('../services/studyPlanService.js', () => ({
      getStudyPlan: vi.fn(async () => null),
      generateAndSaveStudyPlan: vi.fn(),
    }))

    const { default: Onboarding } = await import('../pages/Onboarding.jsx')
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <Routes>
          <Route path="/onboarding" element={<Onboarding />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText(`Passo 1 de ${ONBOARDING_STEPS.length}`)).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuemax')).toBe(
      String(ONBOARDING_STEPS.length),
    )
    expect(screen.getByRole('button', { name: 'Continuar' }).disabled).toBe(true)
  })

  it('permite navegação por setas e expõe o estado radio selecionado', async () => {
    function DemoRadioGroup() {
      const [selected, setSelected] = useState('')
      const values = ['html', 'javascript']
      return (
        <div role="radiogroup" aria-label="Curso">
          {values.map((value, index) => (
            <SelectCard
              key={value}
              value={value}
              label={value}
              selected={selected === value}
              first={index === 0}
              groupHasSelection={Boolean(selected)}
              onSelect={setSelected}
            />
          ))}
        </div>
      )
    }

    const user = userEvent.setup()
    render(<DemoRadioGroup />)
    const html = screen.getByRole('radio', { name: 'html' })
    const javascript = screen.getByRole('radio', { name: 'javascript' })

    expect(html.getAttribute('aria-checked')).toBe('false')
    html.focus()
    await user.keyboard('{ArrowDown}')

    expect(document.activeElement).toBe(javascript)
    expect(javascript.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('✓')).toBeTruthy()
  })

  it('desativa voltar durante a geração do plano', async () => {
    vi.resetModules()
    vi.doMock('../contexts/AuthContext.jsx', () => ({
      useAuthContext: () => ({ user: { id: AUTH_UID } }),
    }))
    vi.doMock('../services/onboardingService.js', () => ({
      getOnboardingStatus: vi.fn(async () => ({
        status: 'in_progress',
        passo_atual: 9,
        display_name: 'Maria',
        objetivo: 'Desenvolvimento Web',
        curso_escolhido: 'react',
        nivel: 'Estou iniciando',
        bloqueios: ['Falta de tempo'],
        tempo_diario: '1 hora',
        hora_estudo: '18:00',
        foguinho_dias: 14,
      })),
      saveOnboardingProgress: vi.fn(async () => ({ status: 'in_progress' })),
    }))
    vi.doMock('../services/learningProfileService.js', () => ({
      getAssessmentStatus: vi.fn(async () => false),
    }))
    vi.doMock('../services/studyPlanService.js', () => ({
      getStudyPlan: vi.fn(async () => null),
      generateAndSaveStudyPlan: vi.fn(async () => ({
        status: 'active',
        foguinho_dias: 14,
        days: [{
          id: 'day-1',
          numero_dia: 1,
          items: [
            {
              id: 'video-1',
              tipo: 'video',
              aula_id: 'react-setup',
              aula_titulo: 'Introdução ao React',
            },
            {
              id: 'exercise-1',
              tipo: 'exercicio',
              aula_titulo: 'Exercício de projeto',
              descricao: 'Cria um pequeno componente React.',
            },
          ],
        }],
      })),
    }))

    const { default: Onboarding } = await import('../pages/Onboarding.jsx')
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <Routes>
          <Route path="/onboarding" element={<Onboarding />} />
        </Routes>
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole('button', { name: 'Gerar o meu plano' }))
    const back = await screen.findByRole('button', { name: 'Voltar' })
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'A montar o teu plano' })).toBeTruthy()
      expect(back.disabled).toBe(true)
    })
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Olá, Maria. Começa hoje.' })).toBeTruthy()
    }, { timeout: 10000 })
    expect(screen.getByText('Aula 01 · Introdução ao React')).toBeTruthy()
    expect(screen.getByText('18:00 · até 1 h')).toBeTruthy()
    expect(screen.getByText('Cria um pequeno componente React.')).toBeTruthy()
    expect(screen.queryByText(/a confirmar/i)).toBeNull()
  }, 15000)
})
