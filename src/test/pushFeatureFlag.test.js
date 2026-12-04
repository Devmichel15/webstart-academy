import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockSupabase, loadStreakService } from './harness.js'
import { makeProfile } from './fakeSupabase.js'

const USER_ID = '11111111-1111-4111-8111-111111111111'

let fake

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('VITE_ENABLE_PUSH', 'false')
  fake = mockSupabase()
  fake.db.profiles.push(makeProfile({ id: USER_ID }))
  fake.db.user_streaks.push({
    user_id: USER_ID,
    current_streak: 3,
    longest_streak: 3,
    last_activity_on: '2026-12-03',
    timezone: 'Africa/Luanda',
    freezes_available: 0,
  })
})

afterEach(() => vi.unstubAllEnvs())

describe('compatibilidade sem migração 037 e Edge Functions push', () => {
  it('não chama register_study_started quando a feature push está desativada', async () => {
    const rpcSpy = vi.spyOn(fake, 'rpc')
    const streakService = await loadStreakService()

    await expect(streakService.registerStudyStarted(USER_ID)).resolves.toBe(false)
    expect(rpcSpy).not.toHaveBeenCalled()
  })

  it('não seleciona last_study_started_at antes de a migração 037 existir', async () => {
    const selectCalls = []
    const originalFrom = fake.from.bind(fake)
    fake.from = (table) => {
      const query = originalFrom(table)
      if (table === 'user_streaks') {
        const originalSelect = query.select.bind(query)
        query.select = (columns) => {
          selectCalls.push(columns)
          return originalSelect(columns)
        }
      }
      return query
    }

    const streakService = await loadStreakService()
    const streak = await streakService.getMyStreak(USER_ID)

    expect(streak.last_study_started_at).toBeNull()
    expect(selectCalls).toEqual([
      'current_streak, longest_streak, last_activity_on, timezone, freezes_available',
    ])
  })
})
