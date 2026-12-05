import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, BookOpen, Code2, Cpu, Database, FileJson, GraduationCap, Palette, Server, Shield, Smartphone } from 'lucide-react'
import { Header } from '../components/layout/Header'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { useProgress } from '../hooks/useProgress.js'
import { allVideoLessons } from '../data/lessons/index.js'
import { getTrailById, trails } from '../data/trails.js'
import { getCourseCategory } from '../data/courseCategories.js'

const FILTERS = [
  { id: 'all', label: 'Todos', icon: BookOpen },
  { id: 'frontend', label: 'Frontend', icon: Code2 },
  { id: 'backend', label: 'Backend', icon: Server },
  { id: 'banco-de-dados', label: 'Banco de dados', icon: Database },
]

const UPCOMING_COURSES = [
  { id: 'mobile', category: 'mobile', title: 'Desenvolvimento Mobile', description: 'Em breve — o teu interesse foi registado no onboarding.' },
  { id: 'cybersecurity', category: 'cybersecurity', title: 'Cibersegurança', description: 'Em breve — o teu interesse foi registado no onboarding.' },
]

const courseIcons = {
  html: Code2,
  css: Palette,
  'fundamentos-web': Cpu,
  javascript: FileJson,
  'git-github': GraduationCap,
  react: Code2,
  php: Server,
  python: Server,
  'java-spring': Server,
}

export default function Courses() {
  const { isLessonCompleted } = useProgress()
  const [category, setCategory] = useState('all')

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
          category: getCourseCategory(courseId),
          lessons: orderedLessons,
          completed,
          progress: orderedLessons.length
            ? Math.round((completed / orderedLessons.length) * 100)
            : 0,
          difficulty: trail?.difficulty || lessons[0]?.level || 'beginner',
          estimatedHours: trail?.estimatedHours,
          status: trail?.status || 'available',
        }
      })
      .sort((a, b) => (trails.find((trail) => trail.id === a.id)?.order ?? 999) -
        (trails.find((trail) => trail.id === b.id)?.order ?? 999))
  }, [isLessonCompleted])

  const visibleCourses = category === 'all'
    ? catalog
    : catalog.filter((course) => course.category === category)
  const upcoming = category === 'all' ? UPCOMING_COURSES : []

  return (
    <div>
      <Header
        title="Cursos"
        subtitle="Explora as aulas em vídeo e continua de onde paraste."
      />

      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filtrar cursos por categoria">
        {FILTERS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={category === id}
            onClick={() => setCategory(id)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-lg border-2 px-4 py-2 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              category === id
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
        <div className="grid gap-6 lg:grid-cols-2">
          {visibleCourses.map((course, cIndex) => {
            const Icon = courseIcons[course.id] || Code2
            const totalLessons = course.lessons.length

            return (
              <motion.div
                key={course.id}
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: cIndex * 0.05 }}
              >
                <Card hover className="h-full">
                  <div className="mb-4 flex items-start justify-between">
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl border-3 border-brand-800 bg-brand-500 text-white shadow-[4px_4px_0_0_#064e3b] dark:border-brand-400">
                      <Icon size={28} />
                    </div>
                    <div className="flex gap-1">
                      {course.status === 'building' && (
                        <span className="rounded-lg border-2 border-yellow-500 px-2 py-1 text-xs font-bold text-yellow-600 dark:border-yellow-400 dark:text-yellow-300">
                          Em construção
                        </span>
                      )}
                      {course.status === 'soon' && (
                        <span className="rounded-lg border-2 border-gray-400 px-2 py-1 text-xs font-bold text-gray-500 dark:border-gray-500 dark:text-gray-400">
                          Em breve
                        </span>
                      )}
                      {course.status === 'available' && totalLessons > 0 && (
                        <span className="rounded-lg border-2 border-brand-800 px-2 py-1 text-xs font-bold dark:border-brand-400">
                          {totalLessons} aulas
                        </span>
                      )}
                    </div>
                  </div>

                  <h2 className="mb-2 text-2xl font-black">{course.title}</h2>
                  <p className="mb-4 text-brand-700 dark:text-brand-300">{course.description}</p>

                  <div className="mb-4 flex flex-wrap gap-1">
                    <Badge>{course.difficulty === 'beginner' ? 'Iniciante' : course.difficulty}</Badge>
                    {course.estimatedHours ? <Badge variant="success">{course.estimatedHours}h</Badge> : null}
                  </div>

                  {course.status === 'available' && totalLessons > 0 && (
                    <ProgressBar value={course.progress} label={`${course.completed}/${totalLessons} aulas`} className="mb-4" />
                  )}

                  {course.status === 'soon' ? (
                    <Button disabled className="w-full opacity-60">
                      Em breve
                    </Button>
                  ) : (
                    <Link to={`/cursos/${course.id}`}>
                      <Button>
                        {course.status === 'building' ? 'Ver detalhes' : 'Explorar trilha'}
                        <ArrowRight size={16} />
                      </Button>
                    </Link>
                  )}
                </Card>
              </motion.div>
            )
          })}
        </div>
      )}

      {upcoming.length > 0 && (
        <section className="mt-8 grid gap-6 lg:grid-cols-2" aria-label="Cursos em breve">
          {upcoming.map((course) => {
            const Icon = course.category === 'mobile' ? Smartphone : Shield
            return (
              <Card key={course.id} className="h-full opacity-90">
                <div className="mb-4 flex items-start justify-between">
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl border-3 border-brand-800 bg-brand-500 text-white shadow-[4px_4px_0_0_#064e3b] dark:border-brand-400">
                    <Icon size={28} />
                  </div>
                  <span className="rounded-lg border-2 border-gray-400 px-2 py-1 text-xs font-bold text-gray-500 dark:border-gray-500 dark:text-gray-400">
                    Em breve
                  </span>
                </div>
                <h2 className="mb-2 text-2xl font-black">{course.title}</h2>
                <p className="mb-4 text-brand-700 dark:text-brand-300">{course.description}</p>
                <Button disabled className="w-full opacity-60">
                  Em breve
                </Button>
              </Card>
            )
          })}
        </section>
      )}

      {visibleCourses.length === 0 && upcoming.length === 0 && (
        <p className="rounded-xl border-2 border-border bg-surface p-6 text-secondary">
          Ainda não há cursos nesta categoria.
        </p>
      )}
    </div>
  )
}
