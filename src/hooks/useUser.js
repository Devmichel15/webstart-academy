import { useEffect, useState } from 'react'
import { useAuth } from './useAuth.js'
import { subscribeToUser } from '../services/userService.js'
import { toUserMessage } from '../utils/errors.js'

export function useUser() {
  const { user, loading: authLoading } = useAuth()
  const [profileState, setProfileState] = useState({
    userId: null,
    profile: null,
    loading: true,
    error: null,
  })

  useEffect(() => {
    if (authLoading || !user?.id) return undefined
    const userId = user.id
    const unsubscribe = subscribeToUser(
      userId,
      (data) => {
        setProfileState({ userId, profile: data, loading: false, error: null })
      },
      (err) => {
        setProfileState({
          userId,
          profile: null,
          loading: false,
          error: toUserMessage(err, 'Erro ao carregar o utilizador.'),
        })
      },
    )

    return unsubscribe
  }, [user?.id, authLoading])

  const hasCurrentProfile = user?.id === profileState.userId

  return {
    user: hasCurrentProfile ? profileState.profile : null,
    loading:
      authLoading ||
      (Boolean(user?.id) && (!hasCurrentProfile || profileState.loading)),
    error: hasCurrentProfile ? profileState.error : null,
  }
}
