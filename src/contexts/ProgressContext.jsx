import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { allLessons, allVideoLessons } from '../data/lessons/index.js'
import { trails } from '../data/trails.js'
import { useAuthContext } from './AuthContext.jsx'
import {
  completeLesson as completeLessonService,
  completeExercise as completeExerciseService,
  completeProject as completeProjectService,
  completeQuiz as completeQuizService,
  getCourseProgressPercent,
  isLessonCompleted as isLessonCompletedService,
  subscribeToUserProgress,
  visitLesson as visitLessonService,
} from '../services/progressService.js'
import { subscribeToUser, ensureUsername } from '../services/userService.js'
import { getMyStreak } from '../services/streakService.js'
import {
  computeTrailStatus,
  getAccessibleTrails,
  getJourneyProgress,
  getRecommendedTrail,
} from '../services/trailProgressService.js'
import { getLevelFromXp, XP_LESSON } from '../utils/xp.js'
import {
  DEFAULT_LESSON_DURATION_MINUTES,
  durationToMinutes,
} from '../utils/duration.js'
import {
  calculateTrailCompletionRate,
  calculateAverageStartedTrailProgress,
  getStartedTrailsCount,
} from '../utils/progressMetrics.js'
import { useToast } from './ToastContext.jsx'
import {
  getLegacyUidFromAuth,
  isLegacyReadEnabled,
  mergeCompletions,
  readLegacyCompletions,
} from '../lib/data/legacyMerge.js'
import { toUserMessage } from '../utils/errors.js'

const ProgressContext = createContext(null)

const defaultProfile = {
  xp: 0,
  level: 1,
  streak: 0,
  completedLessons: [],
  completedCourses: [],
  currentLesson: null,
  currentCourse: null,
  totalStudyTime: 0,
  name: '',
  photoURL: '',
  email: '',
}

export function ProgressProvider({ children }) {
  const { user } = useAuthContext()
  const { showSuccess, showError } = useToast()
  const [storedProfile, setProfile] = useState(defaultProfile)
  const [storedProgressRecords, setProgressRecords] = useState([])
  const [loadingState, setLoading] = useState(true)
  // Os dados carregados pertencem a um userId; ao mudar de utilizador, expomos
  // os valores por omissão até a subscrição devolver o perfil correspondente.
  const [loadedUserId, setLoadedUserId] = useState(null)
  const [progressUserId, setProgressUserId] = useState(null)
  const [storedError, setError] = useState(null)
  const [errorUserId, setErrorUserId] = useState(null)
  const [legacyCompletions, setLegacyCompletions] = useState(null)
  const [longestStreak, setLongestStreak] = useState(0)

  const profileLoaded = Boolean(user?.id && loadedUserId === user.id)
  const profile = profileLoaded ? storedProfile : defaultProfile
  const progressRecords = user?.id && progressUserId === user.id ? storedProgressRecords : []
  const loading = Boolean(user?.id && (!profileLoaded || loadingState))
  const error = user?.id && errorUserId === user.id ? storedError : null

  useEffect(() => {
    if (!user) return undefined

    const unsubUser = subscribeToUser(
      user.id,
      async (data) => {
        try {
          if (data && !data.username) {
            ensureUsername(user.id).catch((err) =>
              console.error('[ProgressContext] ensureUsername error:', err),
            )
          }
          setProfile(data || defaultProfile)
          setLoadedUserId(user.id)
        } catch (err) {
          setError(toUserMessage(err, 'Erro ao carregar o teu perfil.'))
          setErrorUserId(user.id)
          setLoadedUserId(user.id)
        } finally {
          setLoading(false)
        }
      },
      (err) => {
        setError(toUserMessage(err, 'Erro ao carregar o teu perfil.'))
        setErrorUserId(user.id)
        setLoadedUserId(user.id)
        setLoading(false)
      },
    )

    const unsubProgress = subscribeToUserProgress(
      user.id,
      (records) => {
        setProgressRecords(records)
        setProgressUserId(user.id)
      },
      (err) => {
        setError(toUserMessage(err, 'Erro ao carregar o teu progresso.'))
        setErrorUserId(user.id)
      },
    )

    return () => {
      unsubUser()
      unsubProgress()
    }
  }, [user])

  useEffect(() => {
    if (!user) return undefined
    let active = true
    getMyStreak(user.id)
      .then((row) => {
        if (active) setLongestStreak(row?.longest_streak || 0)
      })
      .catch((err) => {
        console.error('[ProgressContext] Falha ao carregar o recorde de ofensiva:', err)
      })
    return () => {
      active = false
    }
  }, [user])

  useEffect(() => {
    if (!user || !isLegacyReadEnabled()) return undefined

    const legacyUid = getLegacyUidFromAuth(user)
    if (!legacyUid) return undefined

    let cancelled = false
    readLegacyCompletions(legacyUid)
      .then((data) => {
        if (!cancelled && data) setLegacyCompletions({ forUid: user.id, completions: data })
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [user])

  const effectiveLegacy = user && legacyCompletions?.forUid === user.id ? legacyCompletions.completions : null
  const mergedCompletions = mergeCompletions(
    {
      completedLessons: profile.completedLessons || [],
      completedCourses: profile.completedCourses || [],
      completedQuizzes: profile.completedQuizzes || [],
    },
    effectiveLegacy,
  )
  const completedLessons = mergedCompletions.completedLessons
  const completedCourses = mergedCompletions.completedCourses
  const completedQuizzes = mergedCompletions.completedQuizzes
  const allCombinedLessons = [...allLessons, ...allVideoLessons]
  const accessibleIds = new Set(getAccessibleTrails().map((t) => t.id))
  const accessibleLessons = allCombinedLessons.filter((l) => accessibleIds.has(l.courseId))
  const totalLessons = accessibleLessons.length
  const completedCount = accessibleLessons.filter((l) => completedLessons.includes(l.id)).length
  const progressPercent = totalLessons ? Math.round((completedCount / totalLessons) * 100) : 0
  const level = profile.level || getLevelFromXp(profile.xp || 0)

  const remainingMinutes = accessibleLessons
    .filter((lesson) => !completedLessons.includes(lesson.id))
    .reduce(
      (sum, lesson) =>
        sum + durationToMinutes(lesson.duration, DEFAULT_LESSON_DURATION_MINUTES),
      0,
    )

  const recommendedLesson = accessibleLessons.find((lesson) => !completedLessons.includes(lesson.id))

  const lastLesson = profile.currentLesson
    ? allCombinedLessons.find((lesson) => lesson.id === profile.currentLesson)
    : null

  const completeLesson = useCallback(async (lessonId) => {
    if (!user) return null

    try {
      const result = await completeLessonService(user.id, lessonId)
      if (result.alreadyCompleted) return result

      showSuccess(`Aula concluída! +${result.xpEarned || XP_LESSON} XP`)
      if (result.streakResult?.longestStreak) {
        setLongestStreak(result.streakResult.longestStreak)
      }
      if (result.streakResult?.bonusXp) {
        showSuccess(`Bónus de streak! +${result.streakResult.bonusXp} XP`)
      }
      if (result.streakResult?.broke) {
        showError(`Streak reiniciado. -${result.streakResult.penaltyXp} XP`)
      }
      if (result.moduleComplete) {
        showSuccess('Módulo concluído! +200 XP de bónus')
      }
      if (result.courseComplete) {
        showSuccess('Curso concluído! +1000 XP de bónus!')
      }
      return result
    } catch (err) {
      const isLessonFkMissing =
        err?.code === '23503' &&
        /lesson_progress_lesson_id_fkey/.test(String(err?.message || ''))
      if (isLessonFkMissing) {
        // Aula existe no catálogo estático do front mas não na tabela
        // `lessons` da BD (seed da migration não executada). Não bloquear
        // a navegação: o utilizador avança e o admin executa a seed.
        console.error(
          '[completeLesson] lesson_id ausente na tabela lessons da BD:',
          lessonId,
          err,
        )
        showError(toUserMessage(err, 'Erro ao salvar progresso.'))
        return { alreadyCompleted: false, xpEarned: 0, progressSaved: false }
      }
      console.error('[completeLesson error]', err.code, err.message, err)
      showError(toUserMessage(err, 'Erro ao salvar progresso.'))
      return null
    }
  }, [user, showSuccess, showError])

  const completeExercise = useCallback(async (exerciseTitle, details = {}) => {
    if (!user) return null
    try {
      const result = await completeExerciseService(user.id, exerciseTitle, details)
      if (result.streakResult?.longestStreak) {
        setLongestStreak(result.streakResult.longestStreak)
      }
      showSuccess(`Exercício concluído! +${result.xpEarned} XP`)
      return result
    } catch (err) {
      showError(toUserMessage(err, 'Erro ao salvar exercício.'))
      return null
    }
  }, [user, showSuccess, showError])

  const completeProject = useCallback(async (projectTitle) => {
    if (!user) return null
    try {
      const result = await completeProjectService(user.id, projectTitle)
      showSuccess(`Projeto concluído! +${result.xpEarned} XP`)
      return result
    } catch (err) {
      showError(toUserMessage(err, 'Erro ao salvar projeto.'))
      return null
    }
  }, [user, showSuccess, showError])

  const completeQuiz = useCallback(async (moduleId, score, totalQuestions) => {
    if (!user) return null
    try {
      const result = await completeQuizService(user.id, moduleId, score, totalQuestions)
      showSuccess('Quiz concluído!')
      if (result.moduleComplete) {
        showSuccess('Módulo concluído! +200 XP de bónus')
      }
      if (result.courseComplete) {
        showSuccess('Curso concluído! +1000 XP de bónus!')
      }
      return result
    } catch (err) {
      showError(toUserMessage(err, 'Erro ao salvar quiz.'))
      return null
    }
  }, [user, showSuccess, showError])

  const visitLesson = useCallback(async (lessonId) => {
    if (!user) return
    const lesson = allCombinedLessons.find((item) => item.id === lessonId)
    if (!lesson) return

    try {
      await visitLessonService(user.id, lesson)
    } catch (err) {
      // Chamada automática de "abertura de aula" (mount de Lesson/VideoLesson):
      // se o perfil ainda não foi criado (corrida com createUserProfile), não
      // deve disparar toasts em série antes de qualquer ação do utilizador.
      console.warn('[ProgressContext] visitLesson skipped:', err?.message || err)
    }
  }, [user])

  const isLessonCompleted = useCallback(
    (lessonId) => isLessonCompletedService(completedLessons, lessonId),
    [completedLessons],
  )

  const getCourseProgress = useCallback(
    (courseId) => getCourseProgressPercent(completedLessons, completedQuizzes, courseId),
    [completedLessons, completedQuizzes],
  )

  const studyHours = Math.round(((profile.totalStudyTime || 0) / 60) * 10) / 10

  const journeyProgress = useMemo(
    () => getJourneyProgress(completedCourses, completedLessons, completedQuizzes),
    [completedCourses, completedLessons, completedQuizzes],
  )

  const trailCompletionRate = useMemo(
    () => calculateTrailCompletionRate(completedCourses),
    [completedCourses],
  )

  const averageStartedTrailProgress = useMemo(
    () => calculateAverageStartedTrailProgress(completedLessons, completedQuizzes),
    [completedLessons, completedQuizzes],
  )

  const startedTrailsCount = useMemo(
    () => getStartedTrailsCount(completedLessons, completedQuizzes),
    [completedLessons, completedQuizzes],
  )

  const trailStatuses = useMemo(() => {
    const map = {}
    for (const trail of trails) {
      map[trail.id] = computeTrailStatus(trail.id, completedLessons, completedCourses, completedQuizzes)
    }
    return map
  }, [completedLessons, completedCourses, completedQuizzes])

  const getTrailStatus = useCallback(
    (trailId) => trailStatuses[trailId] || 'available',
    [trailStatuses],
  )

  const recommendedTrail = useMemo(
    () => getRecommendedTrail(completedCourses, completedLessons),
    [completedCourses, completedLessons],
  )

  const value = useMemo(
    () => ({
      ...profile,
      xp: profile.xp || 0,
      streak: profile.streak || 0,
      longestStreak,
      level,
      totalLessons,
      completedCount,
      progressPercent,
      remainingMinutes,
      recommendedLesson,
      lastLesson,
      completedCourses,
      completedQuizzes,
      studyHours,
      progressRecords,
      loading,
      profileLoaded,
      error,
      completeLesson,
      completeExercise,
      completeProject,
      completeQuiz,
      visitLesson,
      isLessonCompleted,
      getCourseProgress,
      journeyProgress,
      getTrailStatus,
      recommendedTrail,
      trails,
      trailCompletionRate,
      averageStartedTrailProgress,
      startedTrailsCount,
    }),
    [
      profile,
      legacyCompletions,
      longestStreak,
      level,
      totalLessons,
      completedCount,
      progressPercent,
      remainingMinutes,
      recommendedLesson,
      lastLesson,
      completedCourses,
      completedQuizzes,
      studyHours,
      progressRecords,
      loading,
      profileLoaded,
      error,
      completeLesson,
      completeExercise,
      completeProject,
      visitLesson,
      isLessonCompleted,
      getCourseProgress,
      journeyProgress,
      getTrailStatus,
      recommendedTrail,
      trailCompletionRate,
      averageStartedTrailProgress,
      startedTrailsCount,
    ],
  )

  return (
    <ProgressContext.Provider value={value}>
      {children}
    </ProgressContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useProgressContext() {
  const context = useContext(ProgressContext)
  if (!context) throw new Error('useProgressContext must be used within ProgressProvider')
  return context
}
