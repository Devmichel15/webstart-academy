import { allVideoLessons } from '../data/lessons/index.js'
import { getSelectableCourses } from '../data/courseCategories.js'
import { DEFAULT_LESSON_DURATION_MINUTES, durationToMinutes } from './duration.js'

export const WEB_COURSE_ORDER = [
  'fundamentos-web',
  'html',
  'css',
  'javascript',
  'git-github',
  'react',
]

export function getPlanVideosPerDay(tempoDiario) {
  if (tempoDiario === 'Até 30 minutos') return 1
  if (tempoDiario === '1 hora') return 2
  return 3
}

export function getBeginnerStartIndex(nivel) {
  if (nivel === 'Já tenho experiência') return 3
  if (nivel === 'Já comecei, mas deixei') return 2
  if (nivel === 'Estou iniciando') return 1
  return 0
}

function uniqueVideos() {
  const seen = new Set()
  return allVideoLessons.filter((lesson) => {
    if (seen.has(lesson.id)) return false
    seen.add(lesson.id)
    return true
  })
}

export function generateStudyPlan(onboarding) {
  const durationDays = Number(onboarding.foguinho_dias)
  const videosPerDay = getPlanVideosPerDay(onboarding.tempo_diario)
  const startIndex = getBeginnerStartIndex(onboarding.nivel)
  const selectedCourseId = onboarding.curso_escolhido || null
  const orderedCourses = selectedCourseId
    ? [selectedCourseId]
    : WEB_COURSE_ORDER.slice(startIndex)
  if (
    selectedCourseId &&
    !getSelectableCourses().some((course) => course.id === selectedCourseId)
  ) {
    throw new Error(`Curso não disponível no catálogo: ${selectedCourseId}.`)
  }

  const available = uniqueVideos()
  const selectedCatalog = orderedCourses.flatMap((courseId) =>
    available
      .filter((lesson) => lesson.courseId === courseId)
      .sort((a, b) => a.order - b.order),
  )

  const plannedVideoIds = []
  for (let day = 1; day <= durationDays && plannedVideoIds.length < selectedCatalog.length; day += 1) {
    for (let slot = 0; slot < videosPerDay && plannedVideoIds.length < selectedCatalog.length; slot += 1) {
      plannedVideoIds.push(selectedCatalog[plannedVideoIds.length].id)
    }
  }

  const days = []
  let cursor = 0
  for (let day = 1; day <= durationDays; day += 1) {
    const videos = []
    for (let slot = 0; slot < videosPerDay && cursor < plannedVideoIds.length; slot += 1) {
      const lesson = selectedCatalog.find((item) => item.id === plannedVideoIds[cursor])
      cursor += 1
      if (lesson) {
        videos.push({
          id: lesson.id,
          title: lesson.title,
          courseId: lesson.courseId,
          durationMinutes:
            lesson.durationMinutes ||
            durationToMinutes(lesson.duration, DEFAULT_LESSON_DURATION_MINUTES),
          type: 'video',
        })
      }
    }

    if (durationDays === 7) {
      const lesson = videos[0]
      if (lesson) {
        days.push({
          numeroDia: day,
          items: [
            ...videos,
            {
              id: `desafio-web-dia-${day}`,
              title: `Mini-desafio prático — revisão necessária`,
              task: `Depois da aula "${lesson.title}", escreve num ficheiro a tua explicação prática do que aprendeste e confirma quando terminares.`,
              lessonId: lesson.id,
              type: 'exercicio',
              reviewRequired: true,
            },
          ],
        })
      } else {
        days.push({ numeroDia: day, items: [] })
      }
    } else {
      days.push({ numeroDia: day, items: videos })
    }
  }

  return {
    foguinhoDias: durationDays,
    status: selectedCatalog.length < durationDays * videosPerDay ? 'expanding' : 'active',
    lacuna: selectedCatalog.length < durationDays * videosPerDay,
    diasComConteudo: days.filter((day) => day.items.length > 0).length,
    days,
  }
}
