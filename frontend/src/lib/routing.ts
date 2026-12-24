import type { AuthUser, SchoolSummary } from './types'

export function roleHomePath(
  activeSchool: SchoolSummary | null,
  user: AuthUser | null,
): string {
  if (!activeSchool) return '/onboarding'
  if (activeSchool.role === 'STUDENT') return '/student'
  if (activeSchool.role === 'STAFF') return '/staff'
  if (activeSchool.role === 'SCHOOL_ADMIN') return '/admin'
  return user?.platformRole === 'PLATFORM_ADMIN' ? '/onboarding' : '/onboarding'
}

export function studentOnboardingPath(user: AuthUser | null): string {
  return user?.mustChangePassword
    ? '/student/onboarding/password'
    : '/student/onboarding/channel'
}
