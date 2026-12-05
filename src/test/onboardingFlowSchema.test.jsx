import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { getSelectableCourses } from '../data/courseCategories.js'

const AUTH_UID = '11111111-1111-4111-8111-111111111111'
const PROFILE_ID = '22222222-2222-4222-8222-222222222222'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const migration035 = readFileSync(
  resolve(root, 'supabase', 'migrations', '035_onboarding_study_plan.sql'),
  'utf8',
)
const migration040 = readFileSync(
  resolve(root, 'supabase', 'migrations', '040_onboarding_course_selection.sql'),
  'utf8',
)

function parseOnboardingColumns() {
  const table = migration035.match(
    /create\s+table\s+if\s+not\s+exists\s+public\.onboarding\s*\(([\s\S]*?)\n\);/i,
  )
  if (!table) throw new Error('Could not find onboarding table in migration 035')

  const columns = {}
  for (const line of table[1].split(/\r?\n/)) {
    const match = line.trim().match(
      /^([a-z_]\w*)\s+(uuid|text\[\]|text|integer|timestamptz)(?=\s)(.*)$/i,
    )
    if (!match) continue
    columns[match[1]] = {
      type: match[2].toLowerCase(),
      notNull: /\bnot\s+null\b|\bprimary\s+key\b/i.test(match[3]),
      hasDefault: /\bdefault\b/i.test(match[3]),
    }
  }

  const timezone = migration035.match(
    /add\s+column\s+if\s+not\s+exists\s+timezone\s+(text)\s+([^;]+);/i,
  )
  if (!timezone) throw new Error('Could not find onboarding.timezone in migration 035')
  columns.timezone = {
    type: timezone[1].toLowerCase(),
    notNull: /\bnot\s+null\b/i.test(timezone[2]),
    hasDefault: /\bdefault\b/i.test(timezone[2]),
  }
  const selectedCourse = migration040.match(
    /add\s+column\s+if\s+not\s+exists\s+curso_escolhido\s+(text)\s*;/i,
  )
  if (!selectedCourse) throw new Error('Could not find onboarding.curso_escolhido in migration 040')
  columns.curso_escolhido = {
    type: selectedCourse[1].toLowerCase(),
    notNull: false,
    hasDefault: false,
  }
  return columns
}

const onboardingColumns = parseOnboardingColumns()

function getAllowedValues(column, type) {
  const pattern = new RegExp(
    `\\b${column}\\s+${type}\\b[^\\n]*?\\bcheck\\s*\\(\\s*(?:${column}\\s+is\\s+null\\s+or\\s+)?${column}\\s+in\\s*\\(([^)]*)\\)`,
    'i',
  )
  const match = migration035.match(pattern)
  if (!match) throw new Error(`Could not find ${column} check constraint in migration 035`)
  if (type === 'integer') return match[1].split(',').map((value) => Number(value.trim()))
  return [...match[1].matchAll(/'((?:''|[^'])*)'/g)].map(([, value]) =>
    value.replace(/''/g, "'"),
  )
}

function schemaErrors(payload) {
  const errors = []
  for (const [column, definition] of Object.entries(onboardingColumns)) {
    const hasColumn = Object.prototype.hasOwnProperty.call(payload, column)
    if (definition.notNull && !definition.hasDefault && !hasColumn) {
      errors.push(`${column} is required`)
    }
    if (!hasColumn) continue

    const value = payload[column]
    if (value === null) {
      if (definition.notNull) errors.push(`${column} cannot be null`)
      continue
    }

    const validType = {
      uuid: (entry) => typeof entry === 'string' && /^[0-9a-f-]{36}$/i.test(entry),
      text: (entry) => typeof entry === 'string',
      'text[]': (entry) => Array.isArray(entry) && entry.every((item) => typeof item === 'string'),
      integer: Number.isInteger,
      timestamptz: (entry) => typeof entry === 'string' && !Number.isNaN(Date.parse(entry)),
    }[definition.type](value)
    if (!validType) errors.push(`${column} does not match ${definition.type}`)
  }

  for (const column of ['objetivo', 'nivel', 'tempo_diario', 'status']) {
    const value = payload[column]
    if (value !== null && value !== undefined && !getAllowedValues(column, 'text').includes(value)) {
      errors.push(`${column} violates its CHECK constraint`)
    }
  }
  const streak = payload.foguinho_dias
  if (streak !== null && streak !== undefined && !getAllowedValues('foguinho_dias', 'integer').includes(streak)) {
    errors.push('foguinho_dias violates its CHECK constraint')
  }
  if (
    payload.curso_escolhido !== null
    && payload.curso_escolhido !== undefined
    && !getSelectableCourses().some((course) => course.id === payload.curso_escolhido)
  ) {
    errors.push('curso_escolhido is not in the selectable catalog')
  }
  const step = payload.passo_atual
  const stepCheck = migration040.match(
    /\bcheck\s*\(\s*passo_atual\s+between\s+(\d+)\s+and\s+(\d+)\s*\)/i,
  )
  if (!stepCheck) throw new Error('Could not find passo_atual check constraint in migration 040')
  if (!Number.isInteger(step) || step < Number(stepCheck[1]) || step > Number(stepCheck[2])) {
    errors.push('passo_atual violates its CHECK constraint')
  }
  return errors
}

function snapshot(value) {
  return {
    ...value,
    bloqueios: Array.isArray(value.bloqueios) ? [...value.bloqueios] : value.bloqueios,
  }
}

describe('fluxo real do onboarding e schema das migrações 035 e 040', () => {
  it('envia cada upsert dos nove passos com tipos e valores aceites pelo schema', async () => {
    vi.resetModules()
    const authRef = { current: { id: AUTH_UID } }
    const serviceArguments = []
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
            pending = snapshot(payload)
            upsertPayloads.push(pending)
            return this
          },
          async single() {
            return { data: pending, error: null }
          },
        }
      },
    }

    vi.doMock('../contexts/AuthContext.jsx', () => ({
      useAuthContext: () => ({ user: authRef.current }),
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
      generateAndSaveStudyPlan: vi.fn(async () => ({ days: [], foguinho_dias: 14 })),
    }))
    vi.doMock('../services/onboardingService.js', async () => {
      const actual = await vi.importActual('../services/onboardingService.js')
      return {
        ...actual,
        saveOnboardingProgress: async (uid, progress) => {
          serviceArguments.push(snapshot(progress))
          return actual.saveOnboardingProgress(uid, progress)
        },
      }
    })

    const { default: Onboarding } = await import('../pages/Onboarding.jsx')
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <Routes>
          <Route path="/onboarding" element={<Onboarding />} />
        </Routes>
      </MemoryRouter>,
    )

    const nameInput = await screen.findByLabelText('O teu nome')
    await user.type(nameInput, 'Maria')
    await user.tab()
    const continueButton = screen.getByRole('button', { name: 'Continuar' })
    await waitFor(() => expect(continueButton.disabled).toBe(false))
    await user.click(continueButton)

    async function selectAndContinue(option, nextQuestion) {
      await user.click(await screen.findByRole('radio', { name: option }))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Continuar' }).disabled).toBe(false))
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await screen.findByText(nextQuestion)
    }

    await selectAndContinue('Desenvolvimento Web', 'Qual curso queres fazer?')
    await selectAndContinue(/^ReactJS para Iniciantes,/, 'Qual é o teu nível hoje?')
    await selectAndContinue('Estou iniciando', 'O que mais te impede de estudar?')

    await user.click(screen.getByRole('checkbox', { name: 'Há conteúdo demais e confundo-me' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continuar' }).disabled).toBe(false))
    await user.click(screen.getByRole('checkbox', { name: 'Falta de disciplina' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continuar' }).disabled).toBe(false))
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByText('Quanto tempo tens por dia?')

    await selectAndContinue('1 hora', 'Quando preferes estudar?')
    await selectAndContinue('18:00', 'Escolhe o teu foguinho')
    await selectAndContinue('14 dias', 'O teu plano está pronto para nascer')
    expect(screen.getAllByText('Bloqueios').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Há conteúdo demais e confundo-me/).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Gerar o meu plano' }))
    await waitFor(
      () => expect(upsertPayloads.some((payload) => payload.status === 'completed')).toBe(true),
      { timeout: 5000 },
    )

    expect(serviceArguments.length).toBeGreaterThan(0)
    expect(upsertPayloads).toHaveLength(serviceArguments.length)
    expect(upsertPayloads[0]).toMatchObject({
      display_name: 'Maria',
      passo_atual: 2,
    })
    expect(upsertPayloads[1]).toMatchObject({
      objetivo: 'Desenvolvimento Web',
      passo_atual: 3,
      bloqueios: [],
    })
    expect(upsertPayloads[2]).toMatchObject({
      curso_escolhido: 'react',
      passo_atual: 4,
      bloqueios: [],
    })
    expect(upsertPayloads[3]).toMatchObject({
      nivel: 'Estou iniciando',
      passo_atual: 5,
      bloqueios: [],
    })
    for (const progress of serviceArguments) {
      expect(Array.isArray(progress.bloqueios)).toBe(true)
      expect(progress.bloqueios.every((value) => typeof value === 'string')).toBe(true)
      expect(progress.foguinho_dias === null || typeof progress.foguinho_dias === 'number').toBe(true)
      expect(Number.isInteger(progress.passo_atual)).toBe(true)
      expect(progress.passo_atual).toBeGreaterThanOrEqual(1)
      expect(progress.passo_atual).toBeLessThanOrEqual(9)
      expect(progress.hora_estudo === null || typeof progress.hora_estudo === 'string').toBe(true)
    }
    for (const [index, payload] of upsertPayloads.entries()) {
      expect(schemaErrors(payload), `upsert ${index + 1}`).toEqual([])
    }
    expect(new Set(upsertPayloads.map((payload) => payload.passo_atual))).toEqual(
      new Set([2, 3, 4, 5, 6, 7, 8, 9]),
    )
    expect(upsertPayloads.some((payload) =>
      payload.bloqueios.length === 2
      && payload.bloqueios.includes('Há conteúdo demais e confundo-me')
      && payload.bloqueios.includes('Falta de disciplina'),
    )).toBe(true)
  }, 60000)
})
