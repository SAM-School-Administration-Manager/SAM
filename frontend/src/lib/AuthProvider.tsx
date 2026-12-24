import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiFetch, setSessionExpiredHandler } from './api'
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context'
import { clearTokens, getRefreshToken, setTokens } from './tokenStore'
import type {
  AcceptInviteInput,
  AuthUser,
  LoginInput,
  MePayload,
  SchoolSummary,
  SessionPayload,
  SignupInput,
} from './types'

type AuthState = {
  status: AuthStatus
  user: AuthUser | null
  schools: SchoolSummary[]
  activeSchool: SchoolSummary | null
  onboardingRequired: boolean
}

const UNAUTHENTICATED: AuthState = {
  status: 'unauthenticated',
  user: null,
  schools: [],
  activeSchool: null,
  onboardingRequired: false,
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<AuthState>(() =>
    getRefreshToken()
      ? { status: 'loading', user: null, schools: [], activeSchool: null, onboardingRequired: false }
      : UNAUTHENTICATED,
  )

  const applySession = useCallback((payload: SessionPayload) => {
    setTokens({ accessToken: payload.accessToken, refreshToken: payload.refreshToken })
    setState({
      status: 'authenticated',
      user: payload.user,
      schools: payload.schools,
      activeSchool: payload.activeSchool,
      onboardingRequired: Boolean(payload.onboardingRequired),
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
          onboardingRequired: Boolean(data.onboardingRequired),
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
    async (input: LoginInput) => {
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

  const acceptInvite = useCallback(
    async (input: AcceptInviteInput) => {
      const payload = await apiFetch<SessionPayload>('/auth/accept-invite', {
        method: 'POST',
        body: input,
        auth: false,
      })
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
      onboardingRequired: Boolean(data.onboardingRequired),
    })
  }, [])

  const changePassword = useCallback(
    async (input: { currentPassword: string; newPassword: string }) => {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: input,
      })
      const email = state.user?.email
      if (email) {
        try {
          const payload = await apiFetch<SessionPayload>('/auth/login', {
            method: 'POST',
            body: { email, password: input.newPassword },
            auth: false,
          })
          applySession(payload)
          return
        } catch {
          // Fall through to refreshing the current profile.
        }
      }
      await reloadMe()
    },
    [applySession, reloadMe, state.user],
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      user: state.user,
      schools: state.schools,
      activeSchool: state.activeSchool,
      onboardingRequired: state.onboardingRequired,
      login,
      signup,
      acceptInvite,
      logout,
      reloadMe,
      changePassword,
    }),
    [state, login, signup, acceptInvite, logout, reloadMe, changePassword],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
