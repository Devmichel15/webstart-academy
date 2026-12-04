import { supabase } from '../lib/supabase.js'
import { isPushFeatureEnabled } from '../utils/featureFlags.js'
import { computeStreakState } from '../utils/streakRules.js'
import { resolveProfileId } from './userService.js'

export async function registerStudyStarted(userId) {
  if (!isPushFeatureEnabled()) return false

  const profileId = await resolveProfileId(userId)
  if (!profileId) throw new Error('Perfil não encontrado.')
  const { error } = await supabase.rpc('register_study_started', {
    p_user_id: profileId,
  })
  if (error) throw error
  return true
}

export async function registerStudyActivity(userId, now = new Date()) {
  const { data, error } = await supabase.rpc('register_study_activity', {
    p_user_id: userId,
    p_now: now.toISOString(),
  })
  if (error) throw error
  if (!data || data.error) throw new Error(data?.error || 'register_study_activity failed')
  return {
    currentStreak: data.current_streak,
    longestStreak: data.longest_streak,
    lastActivityOn: data.last_activity_on,
    changed: data.changed,
    broke: data.broke,
    bonusXp: data.bonus_xp,
    penaltyXp: data.penalty_xp,
    milestone: data.milestone,
    xp: data.xp,
  }
}

export async function getMyStreak(userId) {
  const profileId = await resolveProfileId(userId)
  if (!profileId) return null
  const columns = isPushFeatureEnabled()
    ? 'current_streak, longest_streak, last_activity_on, last_study_started_at, timezone, freezes_available'
    : 'current_streak, longest_streak, last_activity_on, timezone, freezes_available'
  const { data, error } = await supabase
    .from('user_streaks')
    .select(columns)
    .eq('user_id', profileId)
    .maybeSingle()
  if (error) throw error
  return data ? { ...data, last_study_started_at: data.last_study_started_at || null } : null
}

export { computeStreakState }
