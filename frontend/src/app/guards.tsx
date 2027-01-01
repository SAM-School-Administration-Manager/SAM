import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { FullPageLoader } from '../components/ui/FullPageLoader'
import type { MembershipRole, OnboardingState, SchoolModules, SchoolSummary } from '../lib/types'
import { useAuth } from '../lib/useAuth'

export function homeForRole(role: MembershipRole | undefined): string {
  if (role === 'STUDENT') return '/student'
  if (role === 'STAFF') return '/staff'
  if (role === 'SCHOOL_ADMIN') return '/admin'
  return '/onboarding'
}

function resolveOnboarding(
  onboarding: OnboardingState | null | undefined,
  mustChangePassword: boolean,
  activeSchool: SchoolSummary | null,
): OnboardingState {
  if (onboarding) return onboarding
  const isStudent = activeSchool?.role === 'STUDENT'
  return {
    required: mustChangePassword || isStudent,
    mustChangePassword,
    requiresChannel: isStudent,
    hasVerifiedChannel: !isStudent,
  }
}

export function onboardingRedirectFor(state: {
  mustChangePassword: boolean
  isStudent: boolean
  hasVerifiedChannel: boolean
}): string {
  if (state.isStudent) {
    if (state.mustChangePassword) return '/student/onboarding/password'
    if (!state.hasVerifiedChannel) return '/student/onboarding/channel'
    return '/student'
  }
  if (state.mustChangePassword) return '/onboarding'
  return '/admin'
}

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
  const { status, user, activeSchool, onboarding: rawOnboarding } = useAuth()
  const location = useLocation()
  const onboarding = resolveOnboarding(rawOnboarding, Boolean(user?.mustChangePassword), activeSchool)
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname

  if (status === 'loading') {
    return <FullPageLoader label="Checking your session…" />
  }
  if (status === 'authenticated') {
    if (user?.platformRole === 'PLATFORM_ADMIN' && !activeSchool) {
      const destination =
        from && (from === '/platform' || from.startsWith('/platform/')) ? from : '/platform'
      return <Navigate to={destination} replace />
    }
    if (!activeSchool) {
      return <Navigate to="/onboarding" replace />
    }
    if (onboarding.required || onboarding.mustChangePassword) {
      return (
        <Navigate
          to={onboardingRedirectFor({
            mustChangePassword: onboarding.mustChangePassword,
            isStudent: activeSchool.role === 'STUDENT',
            hasVerifiedChannel: onboarding.hasVerifiedChannel,
          })}
          replace
        />
      )
    }
    if (activeSchool.role === 'STUDENT') {
      if (!onboarding.hasVerifiedChannel) {
        return <Navigate to="/student/onboarding/channel" replace />
      }
    }
    const roleHome = to ?? homeForRole(activeSchool.role)
    const prefix = roleHome === '/admin' ? '/admin' : roleHome === '/staff' ? '/staff' : '/student'
    const destination =
      from && (from === prefix || from.startsWith(`${prefix}/`)) ? from : roleHome
    return <Navigate to={destination} replace />
  }
  return children
}

export function RequireOnboardingComplete({ children }: { children: ReactNode }) {
  const { user, activeSchool, onboarding: rawOnboarding } = useAuth()
  const onboarding = resolveOnboarding(rawOnboarding, Boolean(user?.mustChangePassword), activeSchool)
  const isStudent = activeSchool?.role === 'STUDENT'

  if (!activeSchool) {
    if (onboarding.mustChangePassword) return <Navigate to="/onboarding" replace />
    return children
  }

  if (onboarding.required || onboarding.mustChangePassword) {
    return (
      <Navigate
        to={onboardingRedirectFor({
          mustChangePassword: onboarding.mustChangePassword,
          isStudent,
          hasVerifiedChannel: onboarding.hasVerifiedChannel,
        })}
        replace
      />
    )
  }
  if (isStudent && !onboarding.hasVerifiedChannel) {
    return <Navigate to="/student/onboarding/channel" replace />
  }
  return children
}

export function RequireNotStudent({ children }: { children: ReactNode }) {
  const { activeSchool } = useAuth()
  if (activeSchool?.role === 'STUDENT') {
    return <Navigate to="/student" replace />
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
  const { user, activeSchool, onboarding: rawOnboarding } = useAuth()
  const onboarding = resolveOnboarding(rawOnboarding, Boolean(user?.mustChangePassword), activeSchool)

  if (activeSchool?.role !== 'STUDENT') {
    if (!activeSchool) return <Navigate to="/onboarding" replace />
    if (onboarding.mustChangePassword) return <Navigate to="/onboarding" replace />
    return <Navigate to={homeForRole(activeSchool.role)} replace />
  }

  const mustChange = onboarding.mustChangePassword || Boolean(user?.mustChangePassword)
  if (step === 'password') {
    if (!mustChange) {
      return (
        <Navigate
          to={onboarding.hasVerifiedChannel ? '/student' : '/student/onboarding/channel'}
          replace
        />
      )
    }
    return children
  }

  if (mustChange) {
    return <Navigate to="/student/onboarding/password" replace />
  }
  if (onboarding.hasVerifiedChannel) {
    return <Navigate to="/student" replace />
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
  const { activeSchool, user, onboarding: rawOnboarding } = useAuth()
  const onboarding = resolveOnboarding(rawOnboarding, Boolean(user?.mustChangePassword), activeSchool)

  if (user?.platformRole === 'PLATFORM_ADMIN' && !activeSchool) {
    return <Navigate to="/platform" replace />
  }
  if (!activeSchool || !roles.includes(activeSchool.role)) {
    if (activeSchool && (onboarding.required || onboarding.mustChangePassword)) {
      return (
        <Navigate
          to={onboardingRedirectFor({
            mustChangePassword: onboarding.mustChangePassword,
            isStudent: activeSchool.role === 'STUDENT',
            hasVerifiedChannel: onboarding.hasVerifiedChannel,
          })}
          replace
        />
      )
    }
    return <Navigate to={homeForRole(activeSchool?.role)} replace />
  }
  return children
}

export function RequireModule({
  module,
  children,
}: {
  module: keyof SchoolModules
  children: ReactNode
}) {
  const { activeSchool } = useAuth()
  if (activeSchool?.modules && !activeSchool.modules[module]) {
    return <Navigate to={homeForRole(activeSchool.role)} replace />
  }
  return children
}

export function RequirePlatformAdmin({ children }: { children: ReactNode }) {
  const { status, user, activeSchool } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <FullPageLoader label="Checking your session…" />
  }
  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (user?.platformRole !== 'PLATFORM_ADMIN') {
    if (activeSchool) {
      return <Navigate to={homeForRole(activeSchool.role)} replace />
    }
    return <Navigate to="/onboarding" replace />
  }
  return children
}
