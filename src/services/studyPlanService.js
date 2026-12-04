import { supabase } from '../lib/supabase.js'
import { resolveProfileId } from './userService.js'
import { generateStudyPlan } from '../utils/studyPlanGenerator.js'
import { getLessonById } from '../data/lessons/index.js'
import { getTrailById } from '../data/trails.js'
import { registerStudyActivity, registerStudyStarted } from './streakService.js'

async function getActivePlanAndDays(profileId) {
  const { data: plan, error } = await supabase
    .from('plano_estudos')
    .select('*')
    .eq('user_id', profileId)
    .in('status', ['active', 'expanding'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (!plan) return { plan: null, days: [] }

  const { data: days, error: daysError } = await supabase
    .from('plano_dias')
    .select('*')
    .eq('plano_id', plan.id)
    .order('numero_dia', { ascending: true })
  if (daysError) throw daysError
  return { plan, days: days || [] }
}

async function markItemComplete(item) {
  if (item.status === 'completed') return { changed: false, streakResult: null }

  const { error } = await supabase
    .from('plano_itens')
    .update({ status: 'completed', concluido_em: new Date().toISOString() })
    .eq('id', item.id)
  if (error) throw error

  const { data: dayItems, error: dayItemsError } = await supabase
    .from('plano_itens')
    .select('id, status')
    .eq('dia_id', item.dia_id)
  if (dayItemsError) throw dayItemsError

  if (dayItems?.length && dayItems.every((dayItem) => dayItem.id === item.id || dayItem.status === 'completed')) {
    const { data: day, error: dayError } = await supabase
      .from('plano_dias')
      .select('plano_id')
      .eq('id', item.dia_id)
      .maybeSingle()
    if (dayError) throw dayError

    const { data: plan, error: planError } = await supabase
      .from('plano_estudos')
      .select('user_id')
      .eq('id', day?.plano_id)
      .maybeSingle()
    if (planError) throw planError
    if (plan?.user_id) {
      return {
        changed: true,
        streakResult: await registerStudyActivity(plan.user_id),
      }
    }
  }

  return { changed: true, streakResult: null }
}

export async function syncCompletedVideoToPlan(authUid, lessonId) {
  const profileId = await resolveProfileId(authUid)
  if (!profileId) throw new Error('Perfil não encontrado.')
  const { plan, days } = await getActivePlanAndDays(profileId)
  if (!plan || days.length === 0) {
    return { inPlan: false, hasActivePlan: Boolean(plan), streakResult: null }
  }

  const { data: items, error } = await supabase
    .from('plano_itens')
    .select('*')
    .in('dia_id', days.map((day) => day.id))
    .eq('aula_id', lessonId)
    .eq('tipo', 'video')
    .limit(1)
  if (error) throw error
  const item = items?.[0]
  if (!item) return { inPlan: false, hasActivePlan: true, streakResult: null }
  const result = await markItemComplete(item)
  return { inPlan: true, hasActivePlan: true, ...result }
}

export async function hasActiveStudyPlan(authUid) {
  const profileId = await resolveProfileId(authUid)
  if (!profileId) throw new Error('Perfil não encontrado.')
  const { plan } = await getActivePlanAndDays(profileId)
  return Boolean(plan)
}

export async function completePlanChallenge(authUid, itemId) {
  const profileId = await resolveProfileId(authUid)
  if (!profileId) throw new Error('Perfil não encontrado.')
  const { data: item, error } = await supabase
    .from('plano_itens')
    .select('*')
    .eq('id', itemId)
    .eq('tipo', 'exercicio')
    .maybeSingle()
  if (error) throw error
  if (!item) throw new Error('Mini-desafio não encontrado.')
  await registerStudyStarted(profileId)
  return markItemComplete(item)
}

export async function getStudyPlan(authUid) {
  const profileId = await resolveProfileId(authUid)
  if (!profileId) return null

  const { data: plan, error } = await supabase
    .from('plano_estudos')
    .select('*')
    .eq('user_id', profileId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw error
  if (!plan) return null

  const { data: days, error: daysError } = await supabase
    .from('plano_dias')
    .select('*')
    .eq('plano_id', plan.id)
    .order('numero_dia', { ascending: true })

  if (daysError) throw daysError

  const dayIds = (days || []).map((day) => day.id)
  if (dayIds.length === 0) return { ...plan, days: [] }

  const { data: items, error: itemsError } = await supabase
    .from('plano_itens')
    .select('*')
    .in('dia_id', dayIds)
    .order('ordem', { ascending: true })

  if (itemsError) throw itemsError

  return {
    ...plan,
    days: (days || []).map((day) => ({
      ...day,
      items: (items || [])
        .filter((item) => item.dia_id === day.id)
        .map((item) => {
          const lesson = getLessonById(item.aula_id)
          if (!lesson) {
            throw new Error(`O plano referencia uma aula que não existe no catálogo: ${item.aula_id}`)
          }
          const itemWithLesson = {
            ...item,
            aula_titulo: item.aula_titulo || lesson.title,
            curso: item.curso || getTrailById(lesson.courseId)?.title || lesson.courseId,
          }
          if (item.tipo !== 'exercicio') return itemWithLesson
          return {
            ...itemWithLesson,
            review_required: true,
            descricao: item.descricao || `Depois da aula "${lesson.title}", escreve num ficheiro a tua explicação prática do que aprendeste e confirma quando terminares.`,
          }
        }),
    })),
  }
}

export async function generateAndSaveStudyPlan(authUid, onboarding) {
  const profileId = await resolveProfileId(authUid)
  if (!profileId) throw new Error('Perfil não encontrado.')

  const generated = generateStudyPlan(onboarding)

  const [
    { data: profile, error: profileError },
    { data: progressRows, error: progressError },
    { data: existingPlans, error: plansError },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('completed_lessons')
      .eq('id', profileId)
      .maybeSingle(),
    supabase
      .from('lesson_progress')
      .select('lesson_id, completed, completed_at')
      .eq('user_id', profileId),
    supabase
      .from('plano_estudos')
      .select('id')
      .eq('user_id', profileId),
  ])

  if (profileError) throw profileError
  if (progressError) throw progressError
  if (plansError) throw plansError

  const completedAtByLesson = new Map(
    (progressRows || [])
      .filter((row) => row.completed)
      .map((row) => [row.lesson_id, row.completed_at]),
  )
  const legacyCompletedLessons = new Set(
    Array.isArray(profile?.completed_lessons)
      ? profile.completed_lessons.filter((lessonId) => typeof lessonId === 'string')
      : [],
  )
  const legacyCompletionTimestamp = new Date().toISOString()

  for (const oldPlan of existingPlans || []) {
    const { error } = await supabase
      .from('plano_estudos')
      .delete()
      .eq('id', oldPlan.id)
    if (error) throw error
  }

  const { data: plan, error: planError } = await supabase
    .from('plano_estudos')
    .insert({
      user_id: profileId,
      foguinho_dias: generated.foguinhoDias,
      status: generated.status,
    })
    .select('*')
    .single()

  if (planError) throw planError

  for (const day of generated.days) {
    const { data: dayRow, error: dayError } = await supabase
      .from('plano_dias')
      .insert({ plano_id: plan.id, numero_dia: day.numeroDia })
      .select('*')
      .single()

    if (dayError) throw dayError

    for (let index = 0; index < day.items.length; index += 1) {
      const item = day.items[index]
      const lessonId = item.type === 'exercicio' ? item.lessonId : item.id
      const lesson = getLessonById(lessonId)
      const completedAt = item.type === 'video'
        ? completedAtByLesson.get(lessonId)
        : null
      const completed =
        item.type === 'video' &&
        (completedAtByLesson.has(lessonId) || legacyCompletedLessons.has(lessonId))

      const { error: itemError } = await supabase
        .from('plano_itens')
        .insert({
          dia_id: dayRow.id,
          aula_id: lessonId,
          aula_titulo: lesson?.title || item.title,
          curso: lesson
            ? getTrailById(lesson.courseId)?.title || lesson.courseId
            : null,
          tipo: item.type,
          ordem: index + 1,
          status: completed ? 'completed' : 'pending',
          concluido_em: completed
            ? completedAt || legacyCompletionTimestamp
            : null,
          descricao: item.task || null,
          review_required: item.reviewRequired === true,
        })

      if (itemError) throw itemError
    }
  }

  return getStudyPlan(authUid)
}
