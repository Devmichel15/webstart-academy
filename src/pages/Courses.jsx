import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, BookOpen, Code2, Cpu, Database, FileJson, GraduationCap, Palette, Server, Shield, Smartphone } from 'lucide-react'
import { Header } from '../components/layout/Header'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { FilterChips } from '../components/ui/Tabs.jsx'
import { EmptyState } from '../components/ui/EmptyState.jsx'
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
  { id: 'cybersecurity', category: 'cybersecurity', title: 'Ciberseguran?a', description: 'Em breve — o teu interesse foi registado no onboarding.' },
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
          description: trail?.description || 'Aulas em v?deo da Webstart.',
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
        subtitle="Explora as aulas em v?deo e continua de onde paraste."
      />

      <FilterChips
        items={FILTERS}
        value={category}
        onChange={setCategory}
        ariaLabel="Filtrar cursos por categoria"
        className="mb-6"
      />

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
                className="h-full motion-reduce:transform-none"
              >
                <Card hover className="flex h-full flex-col">
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-border-strong bg-brand-100 text-brand-800 shadow-[3px_3px_0_0_var(--shadow-color)] dark:bg-brand-900/40 dark:text-brand-200">
                      <Icon size={28} strokeWidth={2} aria-hidden="true" />
                    </div>
                    <div className="flex gap-1">
                      {course.status === 'building' && <Badge variant="warning">Em constru??o</Badge>}
                      {course.status === 'soon' && <Badge variant="muted">Em breve</Badge>}
                      {course.status === 'available' && totalLessons > 0 && <Badge variant="default">{totalLessons} aulas</Badge>}
                    </div>
                  </div>

                  <h2 className="mb-2 text-2xl font-black">{course.title}</h2>
                  <p className="mb-4 line-clamp-3 text-secondary">{course.description}</p>

                  <div className="mb-4 flex flex-wrap gap-1">
                    <Badge variant="brand">{({ beginner: 'Iniciante', intermediate: 'Interm?dio', advanced: 'Avan?ado' })[course.difficulty] || course.difficulty}</Badge>
                    {course.estimatedHours ? <Badge variant="muted">{course.estimatedHours}h</Badge> : null}
                  </div>

                  {course.status === 'available' && totalLessons > 0 && (
                    <ProgressBar value={course.progress} label={`${course.completed}/${totalLessons} aulas`} className="mb-4" />
                  )}

                  <div className="mt-auto pt-2">
                    {course.status === 'soon' ? (
                      <Button disabled variant="secondary" className="w-full">
                        Em breve
                      </Button>
                    ) : (
                      <Link to={`/cursos/${course.id}`} className="block">
                        <Button className="w-full">
                          {course.status === 'building' ? 'Ver detalhes' : course.progress >= 100 ? 'Rever' : course.progress > 0 ? 'Continuar' : 'Come?ar'}
                          <ArrowRight size={16} aria-hidden="true" />
                        </Button>
                      </Link>
                    )}
                  </div>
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
              <Card key={course.id} className="flex h-full flex-col opacity-90">
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-border-strong bg-surface-hover text-muted shadow-[3px_3px_0_0_var(--shadow-color)]">
                    <Icon size={28} strokeWidth={2} aria-hidden="true" />
                  </div>
                  <Badge variant="muted">Em breve</Badge>
                </div>
                <h2 className="mb-2 text-2xl font-black">{course.title}</h2>
                <p className="mb-4 line-clamp-3 text-secondary">{course.description}</p>
                <div className="mt-auto pt-2">
                  <Button disabled variant="secondary" className="w-full">Em breve</Button>
                </div>
              </Card>
            )
          })}
        </section>
      )}

      {visibleCourses.length === 0 && upcoming.length === 0 && (
        <EmptyState
          title="Sem cursos nesta categoria"
          description="Ainda n?o h? cursos nesta categoria. Escolhe outra categoria para continuar a explorar."
        />
      )}
    </div>
  )
}
