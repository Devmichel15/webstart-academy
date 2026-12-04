import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const AUTH_UID = '11111111-1111-4111-8111-111111111111'
let onboardingStatus
let LearningProfileGuard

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

function renderGuard() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route element={<LearningProfileGuard />}>
          <Route path="/" element={<p>dashboard</p>} />
        </Route>
        <Route path="/onboarding" element={<p>onboarding</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('guard substituto do assessment antigo', () => {
  it('assessment antigo não substitui onboarding concluído', async () => {
    onboardingStatus = null
    renderGuard()
    await waitFor(() => expect(screen.getByText('onboarding')).toBeTruthy())
  })

  it('onboarding concluído deixa o dashboard passar', async () => {
    onboardingStatus = { status: 'completed', passo_atual: 8 }
    renderGuard()
    await waitFor(() => expect(screen.getByText('dashboard')).toBeTruthy())
  })

  it('onboarding em progresso continua bloqueado', async () => {
    onboardingStatus = { status: 'in_progress', passo_atual: 3 }
    renderGuard()
    await waitFor(() => expect(screen.getByText('onboarding')).toBeTruthy())
  })
})
