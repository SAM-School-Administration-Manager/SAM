import type { NextFunction, Request, RequestHandler, Response } from 'express'
import type { MembershipRole } from '@prisma/client'
import { AppError } from '../lib/errors.js'
import { getOnboardingState } from '../lib/onboarding.js'
import { prisma } from '../lib/prisma.js'
import { resolveModules, type ModuleKey } from '../lib/schoolModules.js'
import { verifyAccessToken } from '../lib/jwt.js'
import {
  isSubscriptionReadOnly,
  syncSubscriptionState,
} from '../modules/billing/billing.service.js'

const READ_ONLY_MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function isBillingPath(req: Request, schoolId: string): boolean {
  const originalUrl = req.originalUrl || ''
  if (originalUrl.startsWith(`/api/schools/${schoolId}/billing`)) return true
  const baseUrl = req.baseUrl || ''
  return baseUrl.includes(`/schools/${schoolId}/billing`)
}

const authUserSelect = {
  id: true,
  email: true,
  phone: true,
  name: true,
  platformRole: true,
  mustChangePassword: true,
} as const

type RequireAuthOptions = {
  allowOnboardingIncomplete?: boolean
}

function createRequireAuth(options: RequireAuthOptions = {}): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization
    if (!header || !header.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required')
    }

    const token = header.slice('Bearer '.length).trim()
    if (!token) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required')
    }

    const { userId } = verifyAccessToken(token)
    const user = await prisma.user.findUnique({ where: { id: userId }, select: authUserSelect })
    if (!user) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Account no longer exists')
    }

    req.authUser = user

    if (!options.allowOnboardingIncomplete) {
      const onboarding = await getOnboardingState(user.id, user.mustChangePassword)
      if (onboarding.required) {
        throw new AppError(403, 'ONBOARDING_REQUIRED', 'Complete onboarding before continuing')
      }
    }

    next()
  }
}

export const requireAuth: RequestHandler = createRequireAuth()

/** Only for endpoints allowed while a user is still onboarding. */
export const requireAuthAllowIncomplete: RequestHandler = createRequireAuth({
  allowOnboardingIncomplete: true,
})

export function requireMembership(options: { param?: string } = {}): RequestHandler {
  const paramName = options.param ?? 'schoolId'

  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required')
    }

    const rawSchoolId = req.params[paramName]
    const schoolId = Array.isArray(rawSchoolId) ? rawSchoolId[0] : rawSchoolId
    if (!schoolId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'School identifier is required')
    }

    const membership = await prisma.membership.findUnique({
      where: { userId_schoolId: { userId: req.authUser.id, schoolId } },
      include: { school: { select: { status: true, modules: true } } },
    })

    if (!membership || membership.status !== 'ACTIVE' || membership.school.status !== 'ACTIVE') {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this school')
    }

    req.membership = {
      id: membership.id,
      schoolId: membership.schoolId,
      role: membership.role,
      status: membership.status,
    }
    req.schoolModules = resolveModules(membership.school.modules)

    const subscription = await syncSubscriptionState(schoolId)
    if (
      isSubscriptionReadOnly(subscription) &&
      READ_ONLY_MUTATING_METHODS.has(req.method) &&
      !isBillingPath(req, schoolId)
    ) {
      throw new AppError(
        403,
        'SUBSCRIPTION_READ_ONLY',
        'Your school account is in read-only mode because billing is past due. Pay or update billing to resume changes.',
        {
          status: subscription.status,
          graceEndsAt: subscription.graceEndsAt,
          billingUrl: '/admin/billing',
        },
      )
    }
    next()
  }
}

export function requireModule(...modules: ModuleKey[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.membership || !req.schoolModules) {
      throw new AppError(403, 'FORBIDDEN', 'School access is required')
    }
    const disabled = modules.filter((module) => !req.schoolModules![module])
    if (disabled.length > 0) {
      const labels: Record<ModuleKey, string> = {
        results: 'Results',
        fees: 'Fees',
        announcements: 'Announcements',
        admissions: 'Admissions',
        timetable: 'Timetable',
        website: 'Website',
      }
      throw new AppError(
        403,
        'MODULE_DISABLED',
        `${labels[disabled[0]!]} is disabled for this school`,
        { modules: disabled },
      )
    }
    next()
  }
}

export function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.authUser) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required')
  }
  if (req.authUser.platformRole !== 'PLATFORM_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'Platform administrator access is required')
  }
  next()
}

export function requireRole(...roles: MembershipRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required')
    }
    if (!req.membership) {
      throw new AppError(403, 'FORBIDDEN', 'School access is required')
    }
    if (!roles.includes(req.membership.role)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action')
    }
    next()
  }
}

export function requireOnboardingComplete(req: Request, _res: Response, next: NextFunction): void {
  if (!req.authUser) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required')
  }
  if (req.authUser.mustChangePassword) {
    throw new AppError(403, 'ONBOARDING_REQUIRED', 'Complete onboarding before continuing')
  }
  next()
}
