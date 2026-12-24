import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { FullPageLoader } from '../components/ui/FullPageLoader'
import type { MembershipRole } from '../lib/types'
import { roleHomePath, studentOnboardingPath } from '../lib/routing'
import { useAuth } from '../lib/useAuth'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <FullPageLoader label="Checking your session…" />
  }
  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  return children
}

export function RedirectIfAuthenticated({
  children,
  to,
}: {
  children: ReactNode
  to?: string
}) {
  const { status, user, activeSchool, onboardingRequired } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname

  if (status === 'loading') {
    return <FullPageLoader label="Checking your session…" />
  }
  if (status === 'authenticated') {
    if (activeSchool?.role === 'STUDENT' && onboardingRequired) {
      return <Navigate to={studentOnboardingPath(user)} replace />
    }
    if (user?.mustChangePassword) {
      return <Navigate to="/onboarding" replace />
    }
    const fallback = to ?? roleHomePath(activeSchool, user)
    const destination = from && from !== '/login' && from !== '/signup' ? from : fallback
    return <Navigate to={destination} replace />
  }
  return children
}

export function RequireOnboardingComplete({ children }: { children: ReactNode }) {
  const { user, activeSchool, onboardingRequired } = useAuth()
  if (activeSchool?.role === 'STUDENT' && onboardingRequired) {
    return <Navigate to={studentOnboardingPath(user)} replace />
  }
  if (user?.mustChangePassword) {
    return <Navigate to="/onboarding" replace />
  }
  return children
}

export function RequireRole({
  roles,
  children,
}: {
  roles: MembershipRole[]
  children: ReactNode
}) {
  const { activeSchool, user } = useAuth()

  if (user?.platformRole === 'PLATFORM_ADMIN' && !activeSchool) {
    return <Navigate to="/onboarding" replace />
  }
  if (!activeSchool || !roles.includes(activeSchool.role)) {
    return <Navigate to={roleHomePath(activeSchool, user)} replace />
  }
  return children
}

export function RequireStudentOnboardingStep({
  step,
  children,
}: {
  step: 'password' | 'channel'
  children: ReactNode
}) {
  const { user, activeSchool, onboardingRequired } = useAuth()

  if (activeSchool?.role !== 'STUDENT') {
    return <Navigate to={roleHomePath(activeSchool, user)} replace />
  }
  if (step === 'password') {
    if (!user?.mustChangePassword) {
      return (
        <Navigate
          to={onboardingRequired ? '/student/onboarding/channel' : '/student'}
          replace
        />
      )
    }
    return children
  }
  if (user?.mustChangePassword) {
    return <Navigate to="/student/onboarding/password" replace />
  }
  if (!onboardingRequired) {
    return <Navigate to="/student" replace />
  }
  return children
}
