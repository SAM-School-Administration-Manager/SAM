import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { FullPageLoader } from '../components/ui/FullPageLoader'
import type { MembershipRole } from '../lib/types'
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
  to = '/admin',
}: {
  children: ReactNode
  to?: string
}) {
  const { status, user } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname

  if (status === 'loading') {
    return <FullPageLoader label="Checking your session…" />
  }
  if (status === 'authenticated') {
    if (user?.mustChangePassword) {
      return <Navigate to="/onboarding" replace />
    }
    const destination = from && from !== '/login' && from !== '/signup' ? from : to
    return <Navigate to={destination} replace />
  }
  return children
}

export function RequireOnboardingComplete({ children }: { children: ReactNode }) {
  const { user } = useAuth()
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
    return <Navigate to="/onboarding" replace />
  }
  return children
}
