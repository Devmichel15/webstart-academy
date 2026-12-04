import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

const AUTH_UID = '11111111-1111-4111-8111-111111111111'

let onboardingStatus
let LearningProfileGuard

function LocationProbe() {
  const location = useLocation()
  return <p data-testid="path">{location.pathname}</p>
}

beforeEach(async () => {
  vi.resetModules()
  onboardingStatus = null

  vi.doMock('../contexts/AuthContext.jsx', () => ({
    useAuthContext: () => ({ user: { id: AUTH_UID } }),
  }))
  vi.doMock('../services/onboardingService.js', () => ({
    getOnboardingStatus: vi.fn(async () => onboardingStatus),
  }))

  LearningProfileGuard = (await import('../components/auth/LearningProfileGuard.jsx')).LearningProfileGuard
})

afterEach(() => cleanup())

function renderGuard(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <LocationProbe />
      <Routes>
        <Route element={<LearningProfileGuard />}>
          <Route path="/" element={<p>dashboard</p>} />
        </Route>
        <Route path="/onboarding" element={<p>onboarding</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('LearningProfileGuard — novo onboarding', () => {
  it('mantém utilizador novo no onboarding quando não existe linha', async () => {
    onboardingStatus = null
    renderGuard()

    await waitFor(() => expect(screen.getByText('onboarding')).toBeTruthy())
    expect(screen.getByTestId('path').textContent).toBe('/onboarding')
  })

  it('redireciona enquanto o onboarding está em progresso', async () => {
    onboardingStatus = { status: 'in_progress', passo_atual: 4 }
    renderGuard()

    await waitFor(() => expect(screen.getByText('onboarding')).toBeTruthy())
  })

  it('deixa passar quando o onboarding está concluído', async () => {
    onboardingStatus = { status: 'completed', passo_atual: 8 }
    renderGuard()

    await waitFor(() => expect(screen.getByText('dashboard')).toBeTruthy())
    expect(screen.getByTestId('path').textContent).toBe('/')
  })

  it('não usa o assessment antigo como substituto do onboarding', async () => {
    onboardingStatus = null
    renderGuard()

    await waitFor(() => expect(screen.getByText('onboarding')).toBeTruthy())
  })

  it('liberta o ecrã de carregamento após verificar o onboarding', async () => {
    onboardingStatus = null
    renderGuard()

    await waitFor(() => expect(screen.getByText('onboarding')).toBeTruthy())
    expect(screen.queryByText(/a carregar/i)).toBeNull()
  })
})
