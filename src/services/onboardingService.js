import { supabase } from '../lib/supabase.js'
import { resolveProfileId } from './userService.js'
import { getSelectableCourses } from '../data/courseCategories.js'

const TEXT_ARRAY_COLUMNS = ['bloqueios']
const SELECTABLE_COURSE_IDS = new Set(getSelectableCourses().map((course) => course.id))

const CHECK_CONSTRAINTS = {
  objetivo: {
    allowed: ['Desenvolvimento Web', 'Dev mobile', 'Cibersegurança'],
    nullable: true,
  },
  nivel: {
    allowed: [
      'Nunca programei antes',
      'Estou iniciando',
      'Já comecei, mas deixei',
      'Já tenho experiência',
    ],
    nullable: true,
  },
  tempo_diario: {
    allowed: ['Até 30 minutos', '1 hora', 'Mais de 1 hora'],
    nullable: true,
  },
  foguinho_dias: {
    allowed: [7, 14, 30, 50],
    nullable: true,
  },
  status: {
    allowed: ['in_progress', 'completed'],
    nullable: false,
  },
}

function normalizeProgress(progress) {
  const normalized = Object.fromEntries(
    Object.entries(progress).map(([column, value]) => [
      column,
      value === '' ? null : value,
    ]),
  )

  for (const column of TEXT_ARRAY_COLUMNS) {
    const value = progress[column]
    normalized[column] = value == null || value === ''
      ? []
      : Array.isArray(value)
        ? value
        : [value]

    if (!normalized[column].every((item) => typeof item === 'string')) {
      throw new Error(`A resposta "${column}" tem de conter apenas texto.`)
    }
  }

  for (const [column, constraint] of Object.entries(CHECK_CONSTRAINTS)) {
    if (!Object.prototype.hasOwnProperty.call(normalized, column)) continue
    const value = normalized[column]
    if (value === null && constraint.nullable) continue
    if (!constraint.allowed.includes(value)) {
      throw new Error(`Valor inválido para "${column}": ${String(value)}.`)
    }
  }

  if (Object.prototype.hasOwnProperty.call(normalized, 'passo_atual')) {
    const value = normalized.passo_atual
    if (!Number.isInteger(value) || value < 1 || value > 9) {
      throw new Error('O passo atual tem de ser um número inteiro entre 1 e 9.')
    }
  }

  if (
    normalized.curso_escolhido != null &&
    !SELECTABLE_COURSE_IDS.has(normalized.curso_escolhido)
  ) {
    throw new Error(`Curso não disponível no catálogo: ${String(normalized.curso_escolhido)}.`)
  }

  return normalized
}

export async function getOnboardingStatus(authUid) {
  if (!authUid) return null
  const profileId = await resolveProfileId(authUid)
  if (!profileId) return null

  const { data, error } = await supabase
    .from('onboarding')
    .select('*')
    .eq('user_id', profileId)
    .maybeSingle()

  if (error) throw error
  return data
}

export async function saveOnboardingProgress(authUid, progress) {
  const profileId = await resolveProfileId(authUid)
  if (!profileId) throw new Error('Perfil não encontrado.')

  const normalizedProgress = normalizeProgress(progress)
  const payload = {
    user_id: profileId,
    ...normalizedProgress,
    timezone: progress.timezone || getBrowserTimezone(),
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await supabase
    .from('onboarding')
    .upsert(payload, { onConflict: 'user_id' })
    .select('*')
    .single()

  if (error) throw error
  return data
}

function getBrowserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Luanda'
  } catch {
    return 'Africa/Luanda'
  }
}
