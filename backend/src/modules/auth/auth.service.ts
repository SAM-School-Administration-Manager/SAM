import crypto from 'node:crypto'
import { Prisma, type MembershipRole, type MembershipStatus, type SchoolStatus } from '@prisma/client'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { createDefaultSitePages } from '../site/site.defaults.js'
import { ensureSchoolSubscription } from '../billing/billing.service.js'
import { DEFAULT_MODULES, getEffectiveModulesForSchools, type Db } from '../../lib/schoolModules.js'
import { AppError } from '../../lib/errors.js'
import { getOnboardingState } from '../../lib/onboarding.js'
import { hashPassword, verifyPassword } from '../../lib/password.js'
import { prisma } from '../../lib/prisma.js'
import { checkSlugAvailability, generateAvailableSlug } from '../../lib/slug.js'
import { hashToken, storeRefreshToken } from '../../lib/tokens.js'
import { buildPasswordResetTemplate } from '../../lib/notifications/templates.js'
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  SignupInput,
  StudentLoginInput,
} from './auth.schemas.js'

const sessionUserSelect = {
  id: true,
  email: true,
  phone: true,
  name: true,
  platformRole: true,
  mustChangePassword: true,
} as const

type UserRow = {
  id: string
  email: string | null
  phone: string | null
  name: string
  platformRole: 'PLATFORM_ADMIN' | null
  mustChangePassword: boolean
}

type MembershipRow = {
  role: MembershipRole
  status: MembershipStatus
  school: { id: string; name: string; slug: string; status: SchoolStatus }
}

const membershipInclude = {
  school: { select: { id: true, name: true, slug: true, status: true } },
} as const

function toPublicUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    name: user.name,
    platformRole: user.platformRole,
    mustChangePassword: user.mustChangePassword,
  }
}

async function serializeSchools(memberships: MembershipRow[], db: Db = prisma) {
  const active = memberships.filter(
    (membership) => membership.status === 'ACTIVE' && membership.school.status === 'ACTIVE',
  )
  const modulesBySchool = await getEffectiveModulesForSchools(
    active.map((membership) => membership.school.id),
    db,
  )
  const schools = active.map((membership) => ({
    id: membership.school.id,
    name: membership.school.name,
    slug: membership.school.slug,
    role: membership.role,
    modules: modulesBySchool.get(membership.school.id) ?? { ...DEFAULT_MODULES },
  }))
  return { schools, activeSchool: schools[0] ?? null }
}

const GENERIC_RESET_MESSAGE =
  'If an account exists, password reset instructions will be sent.'

const RESET_TOKEN_TTL_MINUTES = 30

type ResetTarget = {
  user: { id: string; name: string; email: string | null }
  school: { id: string; name: string; slug: string }
}

async function resolveResetTarget(input: ForgotPasswordInput): Promise<ResetTarget | null> {
  const rawIdentifier = (input.identifier ?? input.email ?? '').trim()
  if (!rawIdentifier) return null

  const school = input.schoolSlug
    ? await prisma.school.findUnique({
        where: { slug: input.schoolSlug },
        select: { id: true, name: true, slug: true, status: true },
      })
    : null
  if (input.schoolSlug && (!school || school.status !== 'ACTIVE')) return null

  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier)
  if (looksLikeEmail) {
    const user = await prisma.user.findUnique({
      where: { email: rawIdentifier.toLowerCase() },
      select: {
        id: true,
        name: true,
        email: true,
        memberships: {
          where: {
            status: 'ACTIVE',
            school: { status: 'ACTIVE' },
            ...(school ? { schoolId: school.id } : {}),
          },
          select: { school: { select: { id: true, name: true, slug: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    })
    if (!user) return null
    const targetSchool = school
      ? user.memberships.length > 0
        ? { id: school.id, name: school.name, slug: school.slug }
        : null
      : (user.memberships[0]?.school ?? null)
    if (!targetSchool) return null
    return {
      user: { id: user.id, name: user.name, email: user.email },
      school: targetSchool,
    }
  }

  const profiles = await prisma.studentProfile.findMany({
    where: {
      admissionNo: { equals: rawIdentifier, mode: 'insensitive' },
      status: 'ACTIVE',
      school: { status: 'ACTIVE' },
      ...(school ? { schoolId: school.id } : {}),
    },
    select: {
      userId: true,
      schoolId: true,
      school: { select: { id: true, name: true, slug: true } },
      user: { select: { name: true, email: true } },
    },
    take: 2,
  })
  if (profiles.length !== 1) return null
  const profile = profiles[0]!
  const membership = await prisma.membership.findUnique({
    where: { userId_schoolId: { userId: profile.userId, schoolId: profile.schoolId } },
    select: { role: true, status: true },
  })
  if (!membership || membership.role !== 'STUDENT' || membership.status !== 'ACTIVE') {
    return null
  }
  return {
    user: { id: profile.userId, name: profile.user.name, email: profile.user.email },
    school: {
      id: profile.school.id,
      name: profile.school.name,
      slug: profile.school.slug,
    },
  }
}

export async function signup(input: SignupInput) {
  const existingUser = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  })
  if (existingUser) {
    throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists')
  }

  let slug: string
  if (input.schoolSlug) {
    const availability = await checkSlugAvailability(prisma, input.schoolSlug)
    if (!availability.available) {
      throw new AppError(
        409,
        'SLUG_TAKEN',
        availability.reason === 'reserved'
          ? 'That school URL is reserved. Please choose another.'
          : 'That school URL is already taken. Please choose another.',
      )
    }
    slug = input.schoolSlug
  } else {
    slug = await generateAvailableSlug(prisma, input.schoolName)
  }

  const passwordHash = await hashPassword(input.password)

  try {
    const session = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: input.name, email: input.email, passwordHash },
        select: sessionUserSelect,
      })

      const school = await tx.school.create({
        data: {
          name: input.schoolName,
          slug,
          settings: { contactEmail: input.email },
          modules: DEFAULT_MODULES as Prisma.InputJsonValue,
        },
      })

      await tx.membership.create({
        data: { userId: user.id, schoolId: school.id, role: 'SCHOOL_ADMIN' },
      })

      await createDefaultSitePages(tx, school.id, school.name)
      await ensureSchoolSubscription(school.id, tx, new Date())

      await recordAudit(tx, {
        schoolId: school.id,
        actorUserId: user.id,
        action: 'auth.signup',
        targetType: 'School',
        targetId: school.id,
        metadata: { slug: school.slug },
      })

      const tokens = await storeRefreshToken(tx, user.id)
      const memberships = await tx.membership.findMany({
        where: { userId: user.id },
        include: membershipInclude,
        orderBy: { createdAt: 'asc' },
      })
      const { schools, activeSchool } = await serializeSchools(memberships, tx)

      return { user: toPublicUser(user), schools, activeSchool, ...tokens }
    })
    return {
      ...session,
      onboarding: await getOnboardingState(session.user.id, session.user.mustChangePassword),
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const target = Array.isArray(error.meta?.target)
        ? error.meta.target.join(',')
        : String(error.meta?.target ?? '')
      if (target.includes('slug')) {
        throw new AppError(409, 'SLUG_TAKEN', 'That school URL is already taken. Please choose another.')
      }
      if (target.includes('email')) {
        throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists')
      }
      throw new AppError(409, 'CONFLICT', 'Account could not be created')
    }
    throw error
  }
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email } })
  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password')
  }

  const valid = await verifyPassword(user.passwordHash, input.password)
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password')
  }

  const session = await prisma.$transaction(async (tx) => {
    const memberships = await tx.membership.findMany({
      where: { userId: user.id },
      include: membershipInclude,
      orderBy: { createdAt: 'asc' },
    })
    const hasActiveSchool = memberships.some(
      (membership) => membership.status === 'ACTIVE' && membership.school.status === 'ACTIVE',
    )
    const hasSuspendedSchool = memberships.some(
      (membership) => membership.school.status === 'SUSPENDED',
    )
    if (user.platformRole !== 'PLATFORM_ADMIN' && !hasActiveSchool && hasSuspendedSchool) {
      throw new AppError(
        403,
        'SCHOOL_SUSPENDED',
        'Your school account has been suspended. Contact SAM for assistance.',
      )
    }
    const tokens = await storeRefreshToken(tx, user.id)
    const { schools, activeSchool } = await serializeSchools(memberships, tx)
    return { user: toPublicUser(user), schools, activeSchool, ...tokens }
  })
  return {
    ...session,
    onboarding: await getOnboardingState(user.id, user.mustChangePassword),
  }
}

export async function studentLogin(input: StudentLoginInput) {
  const invalid = () =>
    new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect admission number or password')

  const school = await prisma.school.findUnique({
    where: { slug: input.schoolSlug },
    select: { id: true, status: true },
  })
  if (!school || school.status !== 'ACTIVE') {
    throw invalid()
  }

  const profile = await prisma.studentProfile.findFirst({
    where: {
      schoolId: school.id,
      admissionNo: { equals: input.admissionNumber, mode: 'insensitive' },
    },
    include: { user: true },
  })
  if (!profile || profile.status !== 'ACTIVE') {
    throw invalid()
  }

  const membership = await prisma.membership.findUnique({
    where: { userId_schoolId: { userId: profile.userId, schoolId: school.id } },
    select: { status: true, role: true },
  })
  if (!membership || membership.status !== 'ACTIVE' || membership.role !== 'STUDENT') {
    throw invalid()
  }

  const valid = await verifyPassword(profile.user.passwordHash, input.password)
  if (!valid) {
    throw invalid()
  }

  const session = await prisma.$transaction(async (tx) => {
    const tokens = await storeRefreshToken(tx, profile.userId)
    const memberships = await tx.membership.findMany({
      where: { userId: profile.userId },
      include: membershipInclude,
      orderBy: { createdAt: 'asc' },
    })
    // Ensure the school the student signed in through is the active school.
    memberships.sort((a, b) => {
      if (a.school.id === school.id) return -1
      if (b.school.id === school.id) return 1
      return 0
    })
    const { schools, activeSchool } = await serializeSchools(memberships, tx)
    return { user: toPublicUser(profile.user), schools, activeSchool, ...tokens }
  })

  return {
    ...session,
    onboarding: await getOnboardingState(profile.userId, profile.user.mustChangePassword),
  }
}

export async function refresh(refreshToken: string) {
  const tokenHash = hashToken(refreshToken)
  const existing = await prisma.refreshToken.findUnique({ where: { tokenHash } })

  if (!existing || existing.revokedAt || existing.expiresAt <= new Date()) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired')
  }

  return prisma.$transaction(async (tx) => {
    const revoked = await tx.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    if (revoked.count === 0) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired')
    }
    return storeRefreshToken(tx, existing.userId)
  })
}

export async function logout(userId: string, refreshToken: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, tokenHash: hashToken(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

export async function me(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...sessionUserSelect,
      memberships: {
        include: membershipInclude,
        orderBy: { createdAt: 'asc' },
      },
    },
  })

  if (!user) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Account no longer exists')
  }

  const { memberships, ...publicUser } = user
  const { schools, activeSchool } = await serializeSchools(memberships)
  return {
    user: toPublicUser(publicUser),
    schools,
    activeSchool,
    onboarding: await getOnboardingState(userId, user.mustChangePassword),
  }
}

export async function changePassword(userId: string, input: ChangePasswordInput) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Account no longer exists')
  }

  const valid = await verifyPassword(user.passwordHash, input.currentPassword)
  if (!valid) {
    throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect')
  }

  const same = await verifyPassword(user.passwordHash, input.newPassword)
  if (same) {
    throw new AppError(400, 'PASSWORD_UNCHANGED', 'New password must be different from your current password')
  }

  const passwordHash = await hashPassword(input.newPassword)

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: false },
    })
    const currentTokenHash = input.refreshToken ? hashToken(input.refreshToken) : undefined
    await tx.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(currentTokenHash ? { tokenHash: { not: currentTokenHash } } : {}),
      },
      data: { revokedAt: new Date() },
    })
    await recordAudit(tx, {
      actorUserId: userId,
      action: 'auth.password_changed',
      targetType: 'User',
      targetId: userId,
    })
  })

  return { message: 'Password updated successfully' }
}

export async function forgotPassword(input: ForgotPasswordInput) {
  const target = await resolveResetTarget(input)
  if (!target) {
    return { message: GENERIC_RESET_MESSAGE }
  }

  const links = await prisma.channelLink.findMany({
    where: {
      userId: target.user.id,
      verifiedAt: { not: null },
      channel: { schoolId: target.school.id, verifiedAt: { not: null } },
    },
    include: { channel: true },
  })
  if (links.length === 0) {
    return { message: GENERIC_RESET_MESSAGE }
  }

  const rawToken = crypto.randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000)
  const baseUrl = env.APP_URL.replace(/\/+$/, '')
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}&school=${encodeURIComponent(target.school.slug)}`

  await prisma.$transaction(async (tx) => {
    const tokenRecord = await tx.passwordResetToken.create({
      data: {
        userId: target.user.id,
        tokenHash: hashToken(rawToken),
        expiresAt,
        channelId: links[0]!.channelId,
        schoolId: target.school.id,
      },
    })

    await tx.outboxMessage.createMany({
      data: links.map((link) => {
        const provider = link.channel.type
        const rendered = buildPasswordResetTemplate({
          schoolName: target.school.name,
          name: target.user.name,
          resetUrl,
          expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
          provider,
          schoolSlug: target.school.slug,
          expiresAt: expiresAt.toISOString(),
        })
        return {
          schoolId: target.school.id,
          kind: 'PASSWORD_RESET',
          recipientUserId: target.user.id,
          channelId: link.channelId,
          provider,
          recipient: link.channel.value,
          subject: rendered.subject,
          body: rendered.text,
          payload: rendered.payload,
          dedupeKey: `password_reset:${tokenRecord.id}:channel:${link.channelId}`,
        }
      }),
      skipDuplicates: true,
    })

    await recordAudit(tx, {
      schoolId: target.school.id,
      actorUserId: target.user.id,
      action: 'auth.password_reset_requested',
      targetType: 'User',
      targetId: target.user.id,
      metadata: { channelCount: links.length },
    })
  })

  return { message: GENERIC_RESET_MESSAGE }
}

export async function resetPassword(token: string, password: string) {
  const tokenHash = hashToken(token)
  const resetToken = await prisma.passwordResetToken.findUnique({ where: { tokenHash } })

  if (!resetToken || resetToken.usedAt || resetToken.expiresAt <= new Date()) {
    throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', 'This password reset link is invalid or has expired')
  }

  const passwordHash = await hashPassword(password)

  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: { id: resetToken.id, usedAt: null },
      data: { usedAt: new Date() },
    })
    if (consumed.count === 0) {
      throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', 'This password reset link is invalid or has expired')
    }
    await tx.user.update({
      where: { id: resetToken.userId },
      data: { passwordHash, mustChangePassword: false },
    })
    await tx.refreshToken.updateMany({
      where: { userId: resetToken.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    await recordAudit(tx, {
      schoolId: resetToken.schoolId,
      actorUserId: resetToken.userId,
      action: 'auth.password_reset',
      targetType: 'User',
      targetId: resetToken.userId,
    })
  })

  return { message: 'Password reset successfully' }
}
