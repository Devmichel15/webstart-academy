import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, Code2, Shield, Smartphone } from 'lucide-react'
import { motion } from 'framer-motion'
import { Header } from '../components/layout/Header'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Button } from '../components/ui/Button'
import { useProgress } from '../hooks/useProgress.js'
import { allVideoLessons } from '../data/lessons/index.js'
import { getTrailById, trails } from '../data/trails.js'

const FILTERS = [
  { id: 'all', label: 'Todos', icon: BookOpen },
  { id: 'web', label: 'Web', icon: Code2 },
  { id: 'mobile', label: 'Mobile', icon: Smartphone },
  { id: 'cybersecurity', label: 'Cibersegurança', icon: Shield },
]

const UPCOMING_COURSES = [
  { id: 'mobile', area: 'mobile', title: 'Desenvolvimento Mobile' },
  { id: 'cybersecurity', area: 'cybersecurity', title: 'Cibersegurança' },
]

export default function Courses() {
  const { isLessonCompleted } = useProgress()
  const [area, setArea] = useState('all')

  const catalog = useMemo(() => {
    const groups = new Map()
    for (const lesson of allVideoLessons) {
      if (!groups.has(lesson.courseId)) groups.set(lesson.courseId, [])
      groups.get(lesson.courseId).push(lesson)
    }

    return [...groups.entries()]
      .map(([courseId, lessons]) => {
        const trail = getTrailById(courseId)
        const orderedLessons = [...lessons].sort((a, b) => a.order - b.order)
        const completed = orderedLessons.filter((lesson) => isLessonCompleted(lesson.id)).length
        return {
          id: courseId,
          title: trail?.title || courseId,
          description: trail?.description || 'Aulas em vídeo da Webstart.',
          area: lessons[0]?.area || 'web',
          lessons: orderedLessons,
          completed,
          progress: orderedLessons.length
            ? Math.round((completed / orderedLessons.length) * 100)
            : 0,
          difficulty: trail?.difficulty || lessons[0]?.level || 'beginner',
        }
      })
      .sort((a, b) => (trails.find((trail) => trail.id === a.id)?.order ?? 999) -
        (trails.find((trail) => trail.id === b.id)?.order ?? 999))
  }, [isLessonCompleted])

  const visibleCourses = area === 'all'
    ? catalog
    : catalog.filter((course) => course.area === area)
  const upcoming = area === 'all'
    ? UPCOMING_COURSES
    : UPCOMING_COURSES.filter((course) => course.area === area)

  return (
    <div className="mx-auto max-w-6xl">
      <Header title="Cursos" subtitle="Explora as aulas em vídeo e continua de onde paraste." />

      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filtrar cursos por área">
        {FILTERS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={area === id}
            onClick={() => setArea(id)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-lg border-2 px-4 py-2 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              area === id
                ? 'border-strong bg-brand-500 text-white shadow-hard-sm'
                : 'border-border bg-surface text-primary hover:bg-surface-hover'
            }`}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {visibleCourses.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {visibleCourses.map((course, index) => (
            <motion.article
              key={course.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.035 }}
              className="h-full"
            >
              <Card hover className="flex h-full flex-col">
                <div className="mb-4 flex items-center justify-between">
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-strong bg-lilac-soft text-lilac">
                    <Code2 size={24} aria-hidden="true" />
                  </span>
                  <span className="rounded-full border border-border px-3 py-1 text-xs font-bold text-secondary">
                    Web
                  </span>
                </div>
                <h2 className="text-xl font-black">{course.title}</h2>
                <p className="mt-2 line-clamp-3 text-sm text-secondary">{course.description}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <span className="rounded-full bg-brand-100 px-3 py-1 text-xs font-bold text-primary dark:bg-brand-900/40">
                    {course.difficulty === 'beginner' ? 'Iniciante' : course.difficulty === 'intermediate' ? 'Intermédio' : 'Avançado'}
                  </span>
                  <span className="rounded-full bg-surface-hover px-3 py-1 text-xs font-bold text-secondary">
                    {course.lessons.length} aulas
                  </span>
                </div>
                <div className="mt-auto pt-5">
                  <ProgressBar value={course.progress} label={`${course.completed}/${course.lessons.length} aulas concluídas`} className="mb-4" />
                  <Link to={`/cursos/${course.id}`}>
                    <Button className="w-full">
                      Abrir curso <ArrowRight size={16} />
                    </Button>
                  </Link>
                </div>
              </Card>
            </motion.article>
          ))}
        </div>
      )}

      {upcoming.length > 0 && (
        <section className="mt-8 grid gap-5 sm:grid-cols-2" aria-label="Cursos em breve">
          {upcoming.map((course) => (
            <Card key={course.id} className="flex items-center gap-4 opacity-90">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-border bg-surface-hover text-muted">
                {course.area === 'mobile' ? <Smartphone aria-hidden="true" /> : <Shield aria-hidden="true" />}
              </span>
              <div>
                <h2 className="font-black">{course.title}</h2>
                <p className="text-sm text-secondary">Em breve — o teu interesse foi registado no onboarding.</p>
              </div>
            </Card>
          ))}
        </section>
      )}

      {visibleCourses.length === 0 && upcoming.length === 0 && (
        <p className="rounded-xl border-2 border-border bg-surface p-6 text-secondary">
          Ainda não há cursos nesta área.
        </p>
      )}
    </div>
  )
}
