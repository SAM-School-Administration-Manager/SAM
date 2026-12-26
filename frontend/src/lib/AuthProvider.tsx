import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiFetch, setSessionExpiredHandler } from './api'
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context'
import { clearTokens, getRefreshToken, setTokens } from './tokenStore'
import type {
  AuthUser,
  InviteAcceptResult,
  MePayload,
  OnboardingState,
  SchoolSummary,
  SessionPayload,
  SignupInput,
  StudentLoginInput,
} from './types'

type AuthState = {
  status: AuthStatus
  user: AuthUser | null
  schools: SchoolSummary[]
  activeSchool: SchoolSummary | null
  onboarding: OnboardingState | null
}

const UNAUTHENTICATED: AuthState = {
  status: 'unauthenticated',
  user: null,
  schools: [],
  activeSchool: null,
  onboarding: null,
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<AuthState>(() =>
    getRefreshToken()
      ? {
          status: 'loading',
          user: null,
          schools: [],
          activeSchool: null,
          onboarding: null,
        }
      : UNAUTHENTICATED,
  )

  const applySession = useCallback((payload: SessionPayload) => {
    setTokens({ accessToken: payload.accessToken, refreshToken: payload.refreshToken })
    setState({
      status: 'authenticated',
      user: payload.user,
      schools: payload.schools,
      activeSchool: payload.activeSchool,
      onboarding: payload.onboarding,
    })
  }, [])

  const clearSession = useCallback(() => {
    clearTokens()
    setState(UNAUTHENTICATED)
    queryClient.clear()
  }, [queryClient])

  useEffect(() => {
    setSessionExpiredHandler(clearSession)
    return () => setSessionExpiredHandler(null)
  }, [clearSession])

  useEffect(() => {
    if (!getRefreshToken()) return

    let cancelled = false
    apiFetch<MePayload>('/auth/me')
      .then((data) => {
        if (cancelled) return
        setState({
          status: 'authenticated',
          user: data.user,
          schools: data.schools,
          activeSchool: data.activeSchool,
          onboarding: data.onboarding,
        })
      })
      .catch(() => {
        if (cancelled) return
        clearTokens()
        setState(UNAUTHENTICATED)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(
    async (input: { email: string; password: string }) => {
      const payload = await apiFetch<SessionPayload>('/auth/login', {
        method: 'POST',
        body: input,
        auth: false,
      })
      applySession(payload)
      return payload
    },
    [applySession],
  )

  const studentLogin = useCallback(
    async (input: StudentLoginInput) => {
      const payload = await apiFetch<SessionPayload>('/auth/student-login', {
        method: 'POST',
        body: input,
        auth: false,
      })
      applySession(payload)
      return payload
    },
    [applySession],
  )

  const acceptInvite = useCallback(
    async (token: string, input: { name: string; password: string }) => {
      const payload = await apiFetch<InviteAcceptResult>(
        `/invites/${encodeURIComponent(token)}/accept`,
        {
          method: 'POST',
          body: input,
          auth: false,
        },
      )
      applySession(payload)
      return payload
    },
    [applySession],
  )

  const signup = useCallback(
    async (input: SignupInput) => {
      const payload = await apiFetch<SessionPayload>('/auth/signup', {
        method: 'POST',
        body: input,
        auth: false,
      })
      applySession(payload)
      return payload
    },
    [applySession],
  )

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken()
    try {
      if (refreshToken) {
        await apiFetch<undefined>('/auth/logout', {
          method: 'POST',
          body: { refreshToken },
        })
      }
    } catch {
      // Clearing the local session still logs the user out of this device.
    }
    clearSession()
  }, [clearSession])

  const reloadMe = useCallback(async () => {
    const data = await apiFetch<MePayload>('/auth/me')
    setState({
      status: 'authenticated',
      user: data.user,
      schools: data.schools,
      activeSchool: data.activeSchool,
      onboarding: data.onboarding,
    })
  }, [])

  const changePassword = useCallback(
    async (input: { currentPassword: string; newPassword: string }) => {
      const refreshToken = getRefreshToken()
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: {
          currentPassword: input.currentPassword,
          newPassword: input.newPassword,
          ...(refreshToken ? { refreshToken } : {}),
        },
      })
      await reloadMe()
    },
    [reloadMe],
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      user: state.user,
      schools: state.schools,
      activeSchool: state.activeSchool,
      onboarding: state.onboarding,
      login,
      studentLogin,
      acceptInvite,
      signup,
      logout,
      reloadMe,
      changePassword,
    }),
    [
      state,
      login,
      studentLogin,
      acceptInvite,
      signup,
      logout,
      reloadMe,
      changePassword,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
