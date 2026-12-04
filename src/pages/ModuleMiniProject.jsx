import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { SEO } from '../components/seo/SEO'
import { Header } from '../components/layout/Header'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { CodeLab } from '../components/lab/CodeLab'
import { getModuleData } from '../data/trails.js'
import { useProgress } from '../hooks/useProgress.js'
import { useState } from 'react'

export default function ModuleMiniProject() {
  const { courseId, moduleId } = useParams()
  const mod = getModuleData(moduleId)
  const [showRubric, setShowRubric] = useState(false)
  const [done, setDone] = useState(false)
  const { completeProject } = useProgress()

  if (!mod || !mod.miniProject) {
    return (
      <div className="text-center">
        <h1 className="text-2xl font-black">Mini Projeto não encontrado</h1>
        <Link to={`/cursos/${courseId}/modulo/${moduleId}`} className="mt-4 inline-block font-bold text-brand-600 underline">
          Voltar ao módulo
        </Link>
      </div>
    )
  }

  const project = mod.miniProject

  const handleComplete = async () => {
    setDone(true)
    await completeProject(project.title)
  }

  return (
    <>
    <SEO title={mod ? `Mini Projeto: ${mod.title}` : 'Mini Projeto'} description={`Desenvolva um mini projeto prático de ${mod ? mod.title : 'desenvolvimento web'} para consolidar seus conhecimentos.`} url={`/cursos/${courseId}/modulo/${moduleId}/mini-projeto`} />
    <div>
      <Link to={`/cursos/${courseId}/modulo/${moduleId}`} className="mb-4 inline-flex items-center gap-1 text-sm font-bold text-brand-600 hover:underline">
        <ArrowLeft size={16} />
        Voltar para {mod.title}
      </Link>

      <Header title={project.title} subtitle={project.description} />

      <Card className="mb-6">
        <div className="mb-6">
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-accent">Contexto</h3>
          <p className="leading-relaxed text-primary">{project.context}</p>
        </div>

        <div className="mb-6">
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-accent">Requisitos</h3>
          <ul className="space-y-2">
            {project.requirements.map((req, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--accent)]" />
                {req}
              </li>
            ))}
          </ul>
        </div>

        {project.hint && (
          <div className="mb-4 rounded-lg border-2 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            <p className="font-bold">Dica:</p>
            <p>{project.hint}</p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setShowRubric((v) => !v)}>
            {showRubric ? 'Ocultar' : 'Ver'} critérios de avaliação
          </Button>
          {!done && (
            <Button size="sm" onClick={handleComplete}>
              Concluir projeto (+300 XP)
            </Button>
          )}
          {done && <span className="self-center text-sm font-bold text-brand-600">Projeto concluído!</span>}
        </div>

        {showRubric && project.rubric && (
          <div className="mt-4 rounded-lg border-2 border-accent/40 bg-accent-soft p-4">
            <h4 className="mb-2 font-bold text-primary">Critérios de Avaliação</h4>
            <ul className="space-y-1">
              {project.rubric.map((item, i) => (
                <li key={i} className="flex items-center gap-2 text-sm text-secondary">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Card>
        <CodeLab initialHtml={project.starterHtml} initialCss={project.starterCss} />
      </Card>
    </div>
    </>
  )
}
