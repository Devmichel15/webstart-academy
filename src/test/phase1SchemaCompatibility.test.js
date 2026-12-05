import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const migrationDirectory = resolve(root, 'supabase', 'migrations')

function readPhase1Migrations() {
  const files = readdirSync(migrationDirectory)
    .map((name) => {
      const match = name.match(/^(\d{3})_.*\.sql$/)
      return match ? { name, version: Number(match[1]) } : null
    })
    .filter((migration) => migration && (migration.version <= 36 || migration.version === 38 || migration.version === 40))
    .sort((left, right) => left.version - right.version)

  return files.map((migration) => ({
    ...migration,
    sql: readFileSync(resolve(migrationDirectory, migration.name), 'utf8'),
  }))
}

function addCreateTableColumns(sql, schema) {
  const pattern = /create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z_]\w*)\s*\(([\s\S]*?)\)\s*;/gi
  for (const [, table, body] of sql.matchAll(pattern)) {
    const columns = schema.get(table) || new Set()
    for (const line of body.split(/\r?\n/)) {
      const match = line.trim().match(/^([a-z_]\w*)\s+/i)
      if (match && !['constraint', 'primary', 'unique', 'foreign', 'check', 'exclude'].includes(match[1].toLowerCase())) {
        columns.add(match[1])
      }
    }
    schema.set(table, columns)
  }
}

function addAlterTableColumns(sql, schema) {
  const alterPattern = /alter\s+table\s+(?:only\s+)?public\.([a-z_]\w*)\b([\s\S]*?);/gi
  const addColumnPattern = /\badd\s+column\s+(?:if\s+not\s+exists\s+)?([a-z_]\w*)\b/gi

  for (const [, table, body] of sql.matchAll(alterPattern)) {
    const columns = schema.get(table) || new Set()
    for (const [, column] of body.matchAll(addColumnPattern)) {
      columns.add(column)
    }
    schema.set(table, columns)
  }
}

function schemaFromMigrations(migrations) {
  const schema = new Map()
  for (const migration of migrations) {
    addCreateTableColumns(migration.sql, schema)
    addAlterTableColumns(migration.sql, schema)
  }
  return schema
}

function extractObjectBody(source, anchor) {
  const anchorIndex = source.indexOf(anchor)
  if (anchorIndex < 0) throw new Error(`Could not find source anchor: ${anchor}`)
  const start = source.indexOf('{', anchorIndex + anchor.length)
  if (start < 0) throw new Error(`Could not find object after: ${anchor}`)

  let depth = 0
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    if (source[index] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(start + 1, index)
    }
  }
  throw new Error(`Unclosed object after: ${anchor}`)
}

function objectKeys(body) {
  return [...body.matchAll(/^\s*([a-z_$][\w$]*)\s*:/gim)].map(([, key]) => key)
}

function insertKeysForTable(source, table) {
  const tablePattern = new RegExp(`\\.from\\(['"]${table}['"]\\)`)
  const tableMatch = tablePattern.exec(source)
  if (!tableMatch) throw new Error(`Could not find .from('${table}')`)

  const insertIndex = source.indexOf('.insert(', tableMatch.index)
  if (insertIndex < 0) throw new Error(`Could not find insert for ${table}`)
  return objectKeys(extractObjectBody(source.slice(insertIndex), '.insert('))
}

describe('compatibilidade do schema da Fase 1', () => {
  it('inclui todas as colunas escritas pelos serviços sem depender da 037', () => {
    const migrations = readPhase1Migrations()
    expect(migrations.map(({ version }) => version)).toEqual([
      ...Array.from({ length: 36 }, (_, index) => index + 1),
      38,
      40,
    ])

    const schema = schemaFromMigrations(migrations)
    const onboardingService = readFileSync(
      resolve(root, 'src', 'services', 'onboardingService.js'),
      'utf8',
    )
    const onboardingPage = readFileSync(
      resolve(root, 'src', 'pages', 'Onboarding.jsx'),
      'utf8',
    )
    const studyPlanService = readFileSync(
      resolve(root, 'src', 'services', 'studyPlanService.js'),
      'utf8',
    )

    const onboardingWrites = new Set([
      ...objectKeys(extractObjectBody(onboardingService, 'const payload =')),
      ...objectKeys(extractObjectBody(onboardingPage, 'const [answers, setAnswers] = useState(')),
    ])
    for (const match of onboardingPage.matchAll(/saveOnboardingProgress\([^,]+,\s*\{/g)) {
      for (const column of objectKeys(extractObjectBody(onboardingPage.slice(match.index), 'saveOnboardingProgress('))) {
        onboardingWrites.add(column)
      }
    }

    const planGeneration = studyPlanService.slice(
      studyPlanService.indexOf('export async function generateAndSaveStudyPlan'),
    )
    const writes = new Map([
      ['onboarding', onboardingWrites],
      ...['plano_estudos', 'plano_dias', 'plano_itens'].map((table) => [
        table,
        new Set(insertKeysForTable(planGeneration, table)),
      ]),
    ])

    for (const [table, columns] of writes) {
      const schemaColumns = schema.get(table) || new Set()
      const missing = [...columns].filter((column) => !schemaColumns.has(column))
      expect(missing, `${table} is missing written columns: ${missing.join(', ')}`).toEqual([])
    }
  })
})
