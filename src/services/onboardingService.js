import { supabase } from '../lib/supabase.js'
import { resolveProfileId } from './userService.js'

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

  const payload = {
    user_id: profileId,
    ...progress,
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
