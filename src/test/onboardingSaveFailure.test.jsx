import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

const AUTH_UID = '11111111-1111-4111-8111-111111111111'
const PROFILE_ID = '22222222-2222-4222-8222-222222222222'

describe('erros ao guardar o onboarding', () => {
  it('mantém o passo quando o upsert falha e avança depois de um upsert bem-sucedido', async () => {
    vi.resetModules()
    let upsertError = {
      code: '22P02',
      message: 'malformed array literal',
    }
    const upsertPayloads = []
    const supabase = {
      from(table) {
        if (table !== 'onboarding') throw new Error(`Unexpected table: ${table}`)
        let pending
        return {
          select() {
            return this
          },
          eq() {
            return this
          },
          async maybeSingle() {
            return { data: null, error: null }
          },
          upsert(payload) {
            pending = payload
            upsertPayloads.push(payload)
            return this
          },
          async single() {
            return {
              data: upsertError ? null : { ...pending, user_id: PROFILE_ID },
              error: upsertError,
            }
          },
        }
      },
    }

    vi.doMock('../contexts/AuthContext.jsx', () => ({
      useAuthContext: () => ({ user: { id: AUTH_UID } }),
    }))
    vi.doMock('../lib/supabase.js', () => ({ supabase }))
    vi.doMock('../services/userService.js', () => ({
      resolveProfileId: vi.fn(async () => PROFILE_ID),
    }))
    vi.doMock('../services/learningProfileService.js', () => ({
      getAssessmentStatus: vi.fn(async () => false),
    }))
    vi.doMock('../services/studyPlanService.js', () => ({
      getStudyPlan: vi.fn(async () => null),
      generateAndSaveStudyPlan: vi.fn(),
    }))

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { default: Onboarding } = await import('../pages/Onboarding.jsx')
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <Routes>
          <Route path="/onboarding" element={<Onboarding />} />
        </Routes>
      </MemoryRouter>,
    )

    await user.type(await screen.findByLabelText('O teu nome'), 'Maria')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Não foi possível guardar a tua resposta.',
    )
    expect(screen.getByText('Passo 1 de 9')).toBeTruthy()
    expect(upsertPayloads).toHaveLength(1)
    expect(upsertError.code).toBe('22P02')
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
    expect(consoleError).toHaveBeenCalledWith(JSON.stringify(upsertError, null, 2))

    upsertError = null
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Continuar' }).disabled).toBe(false)
    })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(await screen.findByText('Passo 2 de 9')).toBeTruthy()
    expect(upsertPayloads).toHaveLength(2)
    expect(upsertError).toBeNull()
    consoleError.mockRestore()
  }, 10000)

  it('não exige curso escolhido a utilizadores que já concluíram o onboarding', async () => {
    vi.resetModules()
    vi.doMock('../contexts/AuthContext.jsx', () => ({
      useAuthContext: () => ({ user: { id: AUTH_UID } }),
    }))
    vi.doMock('../services/onboardingService.js', () => ({
      getOnboardingStatus: vi.fn(async () => ({
        status: 'completed',
        passo_atual: 8,
        display_name: 'Maria',
        objetivo: 'Desenvolvimento Web',
        curso_escolhido: null,
        nivel: 'Estou iniciando',
        bloqueios: [],
        tempo_diario: '1 hora',
        hora_estudo: '18:00',
        foguinho_dias: 14,
      })),
      saveOnboardingProgress: vi.fn(),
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

    expect(await screen.findByText('Passo 9 de 9')).toBeTruthy()
    expect(screen.queryByText('Qual curso queres fazer?')).toBeNull()
    expect(screen.getAllByText('Não definido').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Gerar o meu plano' })).toBeTruthy()
  })
})
