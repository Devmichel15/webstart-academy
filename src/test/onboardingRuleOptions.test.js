import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ONBOARDING_RULE_OPTIONS } from '../utils/onboardingRuleOptions.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const migration035 = readFileSync(
  resolve(root, 'supabase', 'migrations', '035_onboarding_study_plan.sql'),
  'utf8',
)

function getAllowedValues(column, type) {
  const pattern = new RegExp(
    `\\b${column}\\s+${type}\\s+check\\s*\\(\\s*${column}\\s+is\\s+null\\s+or\\s+${column}\\s+in\\s*\\(([^)]*)\\)\\s*\\)`,
    'i',
  )
  const match = migration035.match(pattern)
  if (!match) throw new Error(`Could not find ${column} check constraint in migration 035`)

  if (type === 'integer') {
    return match[1].split(',').map((value) => Number(value.trim()))
  }
  return [...match[1].matchAll(/'((?:''|[^'])*)'/g)].map(([, value]) =>
    value.replace(/''/g, "'"),
  )
}

describe('opções do onboarding e constraints da 035', () => {
  it('mantém os valores apresentados no ecrã alinhados com os CHECK da base de dados', () => {
    expect(ONBOARDING_RULE_OPTIONS.objetivo).toEqual(getAllowedValues('objetivo', 'text'))
    expect(ONBOARDING_RULE_OPTIONS.nivel).toEqual(getAllowedValues('nivel', 'text'))
    expect(ONBOARDING_RULE_OPTIONS.tempo_diario).toEqual(getAllowedValues('tempo_diario', 'text'))
    expect(ONBOARDING_RULE_OPTIONS.foguinho_dias).toEqual(getAllowedValues('foguinho_dias', 'integer'))
  })
})
