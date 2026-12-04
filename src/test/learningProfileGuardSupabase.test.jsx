import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { mockSupabase } from './harness.js'
import { makeProfile } from './fakeSupabase.js'

const AUTH_UID = '11111111-1111-4111-8111-111111111111'
let fake
let Guard

function Path() {
  const { pathname } = useLocation()
  return <p data-testid="path">{pathname}</p>
}

function AppTree() {
  return (
    <MemoryRouter initialEntries={['/privado']}>
      <Path />
      <Routes>
        <Route element={<Guard />}>
          <Route path="/privado" element={<p>Área protegida</p>} />
        </Route>
        <Route path="/onboarding" element={<p>Onboarding</p>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(async () => {
  vi.resetModules()
  fake = mockSupabase()
  vi.doMock('../contexts/AuthContext.jsx', () => ({
    useAuthContext: () => ({ user: { id: AUTH_UID } }),
  }))
  fake.db.profiles.push(makeProfile({
    id: AUTH_UID,
    auth_user_id: AUTH_UID,
    email: 'guard@webstart.test',
    name: 'Aluna',
  }))
  fake.setSession({ id: AUTH_UID, email: 'guard@webstart.test' })
  Guard = (await import('../components/auth/LearningProfileGuard.jsx')).LearningProfileGuard
})

afterEach(() => cleanup())

function renderGuard() {
  render(<AppTree />)
}

describe('LearningProfileGuard real + fake Supabase', () => {
  it('redireciona quando ainda não existe onboarding', async () => {
    renderGuard()
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/onboarding'))
  })

  it('redireciona quando o onboarding está em curso', async () => {
    fake.db.onboarding.push({
      user_id: AUTH_UID,
      status: 'in_progress',
      passo_atual: 5,
    })
    renderGuard()
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/onboarding'))
  })

  it('deixa passar quando o onboarding está concluído', async () => {
    fake.db.onboarding.push({
      user_id: AUTH_UID,
      status: 'completed',
      passo_atual: 8,
    })
    renderGuard()
    await waitFor(() => expect(screen.getByText('Área protegida')).toBeTruthy())
    expect(screen.getByTestId('path').textContent).toBe('/privado')
  })
})
