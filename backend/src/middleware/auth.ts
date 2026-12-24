import type { NextFunction, Request, RequestHandler, Response } from 'express'
import type { MembershipRole } from '@prisma/client'
import { AppError } from '../lib/errors.js'
import { prisma } from '../lib/prisma.js'
import { verifyAccessToken } from '../lib/jwt.js'

const authUserSelect = {
  id: true,
  username: true,
  email: true,
  phone: true,
  name: true,
  platformRole: true,
  mustChangePassword: true,
} as const

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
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
  next()
}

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
      include: { school: { select: { status: true } } },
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
    next()
  }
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

export async function requireOnboardingComplete(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.authUser) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required')
  }
  if (req.authUser.mustChangePassword) {
    throw new AppError(403, 'ONBOARDING_REQUIRED', 'Complete onboarding before continuing')
  }
  if (req.membership?.role === 'STUDENT') {
    const verifiedChannel = await prisma.channelLink.findFirst({
      where: {
        userId: req.authUser.id,
        schoolId: req.membership.schoolId,
        verifiedAt: { not: null },
      },
      select: { id: true },
    })
    if (!verifiedChannel) {
      throw new AppError(403, 'ONBOARDING_REQUIRED', 'Complete onboarding before continuing')
    }
  }
  next()
}
