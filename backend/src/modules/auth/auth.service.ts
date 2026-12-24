import { Prisma, type MembershipRole, type MembershipStatus, type SchoolStatus } from '@prisma/client'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { normalizeAdmissionNo } from '../../lib/identifiers.js'
import { hashPassword, verifyPassword } from '../../lib/password.js'
import { prisma } from '../../lib/prisma.js'
import { checkSlugAvailability, generateAvailableSlug } from '../../lib/slug.js'
import { hashToken, storeRefreshToken } from '../../lib/tokens.js'
import type {
  AcceptInviteInput,
  ChangePasswordInput,
  LoginInput,
  SignupInput,
} from './auth.schemas.js'

const sessionUserSelect = {
  id: true,
  username: true,
  email: true,
  phone: true,
  name: true,
  platformRole: true,
  mustChangePassword: true,
} as const

type UserRow = {
  id: string
  username: string | null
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
    username: user.username,
    email: user.email,
    phone: user.phone,
    name: user.name,
    platformRole: user.platformRole,
    mustChangePassword: user.mustChangePassword,
  }
}

function serializeSchools(memberships: MembershipRow[], preferredSchoolId?: string) {
  const active = memberships.filter(
    (membership) => membership.status === 'ACTIVE' && membership.school.status === 'ACTIVE',
  )
  const schools = active.map((membership) => ({
    id: membership.school.id,
    name: membership.school.name,
    slug: membership.school.slug,
    role: membership.role,
  }))
  const preferred = preferredSchoolId
    ? schools.find((school) => school.id === preferredSchoolId)
    : undefined
  const ordered = preferred
    ? [preferred, ...schools.filter((school) => school.id !== preferred.id)]
    : schools
  return { schools: ordered, activeSchool: ordered[0] ?? null }
}

type ActiveSchool = { id: string; role: MembershipRole } | null

async function isOnboardingRequired(
  db: Prisma.TransactionClient,
  user: { id: string; mustChangePassword: boolean },
  activeSchool: ActiveSchool,
): Promise<boolean> {
  if (user.mustChangePassword) return true
  if (activeSchool?.role === 'STUDENT') {
    const verified = await db.channelLink.findFirst({
      where: { userId: user.id, schoolId: activeSchool.id, verifiedAt: { not: null } },
      select: { id: true },
    })
    return !verified
  }
  return false
}

const GENERIC_RESET_MESSAGE =
  'If an account exists for that email, password reset instructions will be sent.'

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
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: input.name, email: input.email, passwordHash },
        select: sessionUserSelect,
      })

      const school = await tx.school.create({
        data: {
          name: input.schoolName,
          slug,
          settings: { contactEmail: input.email },
        },
      })

      await tx.membership.create({
        data: { userId: user.id, schoolId: school.id, role: 'SCHOOL_ADMIN' },
      })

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
      const { schools, activeSchool } = serializeSchools(memberships)
      const onboardingRequired = await isOnboardingRequired(tx, user, activeSchool)

      return { user: toPublicUser(user), schools, activeSchool, onboardingRequired, ...tokens }
    })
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
  if (input.email) {
    const user = await prisma.user.findUnique({ where: { email: input.email } })
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password')
    }

    const valid = await verifyPassword(user.passwordHash, input.password)
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password')
    }

    return prisma.$transaction(async (tx) => {
      const tokens = await storeRefreshToken(tx, user.id)
      const memberships = await tx.membership.findMany({
        where: { userId: user.id },
        include: membershipInclude,
        orderBy: { createdAt: 'asc' },
      })
      const { schools, activeSchool } = serializeSchools(memberships)
      const onboardingRequired = await isOnboardingRequired(tx, user, activeSchool)
      return { user: toPublicUser(user), schools, activeSchool, onboardingRequired, ...tokens }
    })
  }

  const school = await prisma.school.findUnique({
    where: { slug: input.schoolSlug! },
    select: { id: true, status: true },
  })
  if (!school || school.status !== 'ACTIVE') {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password')
  }

  const admissionNo = normalizeAdmissionNo(input.identifier!)
  const student = await prisma.studentProfile.findUnique({
    where: { schoolId_admissionNo: { schoolId: school.id, admissionNo } },
    include: { user: true },
  })
  if (!student || student.status !== 'ACTIVE') {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password')
  }

  const valid = await verifyPassword(student.user.passwordHash, input.password)
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password')
  }

  const membership = await prisma.membership.findUnique({
    where: { userId_schoolId: { userId: student.userId, schoolId: school.id } },
    select: { status: true, role: true },
  })
  if (!membership || membership.status !== 'ACTIVE' || membership.role !== 'STUDENT') {
    throw new AppError(403, 'ACCOUNT_INACTIVE', 'This student account is not active for this school')
  }

  const user = student.user
  return prisma.$transaction(async (tx) => {
    const tokens = await storeRefreshToken(tx, user.id)
    const memberships = await tx.membership.findMany({
      where: { userId: user.id, schoolId: school.id },
      include: membershipInclude,
      orderBy: { createdAt: 'asc' },
    })
    const { schools, activeSchool } = serializeSchools(memberships, school.id)
    const onboardingRequired = await isOnboardingRequired(tx, user, activeSchool)
    return { user: toPublicUser(user), schools, activeSchool, onboardingRequired, ...tokens }
  })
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
  const { schools, activeSchool } = serializeSchools(memberships)
  const onboardingRequired = await isOnboardingRequired(prisma, publicUser, activeSchool)
  return { user: toPublicUser(publicUser), schools, activeSchool, onboardingRequired }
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
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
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

export async function forgotPassword(_email: string) {
  // Channel-backed reset delivery lands in Phase 2.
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
      actorUserId: resetToken.userId,
      action: 'auth.password_reset',
      targetType: 'User',
      targetId: resetToken.userId,
    })
  })

  return { message: 'Password reset successfully' }
}

type InviteWithSchool = {
  id: string
  schoolId: string
  email: string
  role: MembershipRole
  expiresAt: Date
  acceptedAt: Date | null
  revokedAt: Date | null
  school: { id: string; name: string; slug: string; status: SchoolStatus }
}

function assertInviteUsable(invite: InviteWithSchool | null): InviteWithSchool {
  if (
    !invite ||
    invite.acceptedAt ||
    invite.revokedAt ||
    invite.expiresAt <= new Date() ||
    invite.school.status !== 'ACTIVE'
  ) {
    throw new AppError(400, 'INVITE_INVALID', 'This invite link is invalid or has expired')
  }
  return invite
}

export async function getInvite(token: string) {
  const invite = await prisma.invite.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { school: { select: { id: true, name: true, slug: true, status: true } } },
  })
  const usable = assertInviteUsable(invite)
  return {
    email: usable.email,
    role: usable.role,
    school: { id: usable.school.id, name: usable.school.name, slug: usable.school.slug },
    expiresAt: usable.expiresAt,
  }
}

export async function acceptInvite(input: AcceptInviteInput) {
  const tokenHash = hashToken(input.token)
  const invite = assertInviteUsable(
    await prisma.invite.findUnique({
      where: { tokenHash },
      include: { school: { select: { id: true, name: true, slug: true, status: true } } },
    }),
  )

  const existingUser = await prisma.user.findUnique({ where: { email: invite.email } })
  let newPasswordHash: string | null = null
  if (existingUser) {
    const valid = await verifyPassword(existingUser.passwordHash, input.password)
    if (!valid) {
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'Enter your existing account password to accept this invite',
      )
    }
    const membership = await prisma.membership.findUnique({
      where: { userId_schoolId: { userId: existingUser.id, schoolId: invite.schoolId } },
      select: { id: true },
    })
    if (membership) {
      throw new AppError(409, 'ALREADY_MEMBER', 'This account already belongs to that school')
    }
  } else {
    newPasswordHash = await hashPassword(input.password)
  }

  return prisma.$transaction(async (tx) => {
    const consumed = await tx.invite.updateMany({
      where: { id: invite.id, acceptedAt: null, revokedAt: null },
      data: { acceptedAt: new Date() },
    })
    if (consumed.count === 0) {
      throw new AppError(400, 'INVITE_INVALID', 'This invite link is invalid or has expired')
    }

    const user = existingUser
      ? existingUser
      : await tx.user.create({
          data: {
            email: invite.email,
            name: input.name,
            passwordHash: newPasswordHash!,
          },
          select: sessionUserSelect,
        })

    await tx.membership.create({
      data: { userId: user.id, schoolId: invite.schoolId, role: invite.role },
    })
    if (invite.role === 'STAFF') {
      await tx.staffProfile.upsert({
        where: { userId_schoolId: { userId: user.id, schoolId: invite.schoolId } },
        create: { userId: user.id, schoolId: invite.schoolId },
        update: {},
      })
    }

    await recordAudit(tx, {
      schoolId: invite.schoolId,
      actorUserId: user.id,
      action: 'staff.invite_accepted',
      targetType: 'Invite',
      targetId: invite.id,
      metadata: { email: invite.email },
    })

    const tokens = await storeRefreshToken(tx, user.id)
    const memberships = await tx.membership.findMany({
      where: { userId: user.id },
      include: membershipInclude,
      orderBy: { createdAt: 'asc' },
    })
    const { schools, activeSchool } = serializeSchools(memberships, invite.schoolId)
    const onboardingRequired = await isOnboardingRequired(tx, user, activeSchool)
    return { user: toPublicUser(user), schools, activeSchool, onboardingRequired, ...tokens }
  })
}
