import { useEffect, useState } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuthContext } from '../../contexts/AuthContext.jsx'
import { getOnboardingStatus } from '../../services/onboardingService.js'
import { PageSkeleton } from '../ui/Skeleton.jsx'

export function LearningProfileGuard() {
  const { user } = useAuthContext()
  const [onboardingState, setOnboardingState] = useState({
    userId: null,
    loading: true,
    completed: false,
    failed: false,
  })
  const state = user?.id
    ? onboardingState.userId === user.id
      ? onboardingState
      : { loading: true, completed: false, failed: false }
    : { loading: false, completed: false, failed: false }

  useEffect(() => {
    if (!user?.id) return undefined

    let active = true
    getOnboardingStatus(user.id)
      .then((row) => {
        if (active) {
          setOnboardingState({
            userId: user.id,
            loading: false,
            completed: row?.status === 'completed',
            failed: false,
          })
        }
      })
      .catch((error) => {
        console.error('[LearningProfileGuard] Falha ao verificar onboarding:', error)
        if (active) {
          setOnboardingState({
            userId: user.id,
            loading: false,
            completed: false,
            failed: true,
          })
        }
      })

    return () => {
      active = false
    }
  }, [user?.id])

  if (state.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-8">
        <PageSkeleton />
      </div>
    )
  }

  if (state.failed || !state.completed) {
    return <Navigate to="/onboarding" replace />
  }

  return <Outlet />
}
