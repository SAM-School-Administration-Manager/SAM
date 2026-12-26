import crypto from 'node:crypto'
import type { Invite, Prisma } from '@prisma/client'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { sendEmail } from '../../lib/email.js'
import { AppError } from '../../lib/errors.js'
import { buildInviteTemplate } from '../../lib/notifications/templates.js'
import { getOnboardingState } from '../../lib/onboarding.js'
import { hashPassword } from '../../lib/password.js'
import { normalizePhone } from '../../lib/phone.js'
import { prisma } from '../../lib/prisma.js'
import { hashToken, storeRefreshToken } from '../../lib/tokens.js'
import type {
  AcceptInviteInput,
  CreateAssignmentInput,
  CreateInviteInput,
  UpdateStaffInput,
  UpdateStaffStatusInput,
} from './staff.schemas.js'

const INVITE_TTL_DAYS_DEFAULT = 7

function devInviteLink(rawToken: string): string {
  const base = env.APP_URL.replace(/\/+$/, '')
  return `${base}/accept-invite?token=${encodeURIComponent(rawToken)}`
}

function newInviteToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(32).toString('base64url')
  return { raw, hash: hashToken(raw) }
}

function inviteExpiry(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000)
}

function inviteStatus(invite: Invite): 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED' {
  if (invite.acceptedAt) return 'ACCEPTED'
  if (invite.revokedAt) return 'REVOKED'
  if (invite.expiresAt <= new Date()) return 'EXPIRED'
  return 'PENDING'
}

function serializeInvite(invite: Invite) {
  return {
    id: invite.id,
    email: invite.email,
    role: invite.role,
    status: inviteStatus(invite),
    expiresAt: invite.expiresAt,
    acceptedAt: invite.acceptedAt,
    revokedAt: invite.revokedAt,
    resendCount: invite.resendCount,
    createdAt: invite.createdAt,
  }
}

async function sendInviteEmail(input: {
  email: string
  schoolName: string
  rawToken: string
  expiresAt: Date
}) {
  const link = devInviteLink(input.rawToken)
  const rendered = buildInviteTemplate({
    schoolName: input.schoolName,
    link,
    expiresAt: input.expiresAt.toISOString(),
  })
  await sendEmail({
    to: input.email,
    subject: rendered.subject ?? `You're invited to ${input.schoolName} on SAM`,
    text: rendered.text,
  })
}

export async function listStaff(schoolId: string) {
  const memberships = await prisma.membership.findMany({
    where: { schoolId, role: 'STAFF' },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          username: true,
          staffProfile: { select: { id: true, phone: true } },
          teachingAssignments: {
            where: { schoolId },
            select: { id: true, classArmId: true, subjectId: true },
          },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  })

  return memberships.map((membership) => ({
    id: membership.id,
    userId: membership.userId,
    name: membership.user.name,
    email: membership.user.email,
    phone: membership.user.phone ?? membership.user.staffProfile?.phone ?? null,
    status: membership.status,
    membershipStatus: membership.status,
    joinedAt: membership.createdAt,
    assignmentCount: membership.user.teachingAssignments.length,
  }))
}

export async function listInvites(schoolId: string) {
  const invites = await prisma.invite.findMany({
    where: { schoolId },
    orderBy: { createdAt: 'desc' },
  })
  return invites.map(serializeInvite)
}

export async function createInvite(
  schoolId: string,
  actorUserId: string,
  input: CreateInviteInput,
) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, name: true, slug: true },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }

  const existingMember = await prisma.membership.findFirst({
    where: { schoolId, user: { email: input.email } },
    select: { id: true },
  })
  if (existingMember) {
    throw new AppError(409, 'ALREADY_MEMBER', 'This email is already a member of this school')
  }

  const pending = await prisma.invite.findFirst({
    where: { schoolId, email: input.email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true },
  })
  if (pending) {
    throw new AppError(409, 'INVITE_PENDING', 'An active invitation already exists for this email')
  }

  const token = newInviteToken()
  const expiresAt = inviteExpiry(input.expiresInDays ?? INVITE_TTL_DAYS_DEFAULT)

  const invite = await prisma.invite.create({
    data: {
      schoolId,
      email: input.email,
      role: 'STAFF',
      tokenHash: token.hash,
      invitedById: actorUserId,
      expiresAt,
    },
  })

  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'staff.invite_created',
    targetType: 'Invite',
    targetId: invite.id,
    metadata: { email: invite.email, role: invite.role },
  })

  await sendInviteEmail({
    email: invite.email,
    schoolName: school.name,
    rawToken: token.raw,
    expiresAt: invite.expiresAt,
  })

  return {
    invite: serializeInvite(invite),
    ...(env.NODE_ENV !== 'production'
      ? { inviteUrl: devInviteLink(token.raw), devToken: token.raw }
      : {}),
  }
}

export async function resendInvite(
  schoolId: string,
  actorUserId: string,
  inviteId: string,
) {
  const invite = await prisma.invite.findFirst({
    where: { id: inviteId, schoolId },
    include: { school: { select: { name: true } } },
  })
  if (!invite) {
    throw new AppError(404, 'INVITE_NOT_FOUND', 'Invite not found')
  }
  if (invite.acceptedAt) {
    throw new AppError(409, 'INVITE_ACCEPTED', 'This invitation has already been accepted')
  }

  const token = newInviteToken()
  const expiresAt = inviteExpiry(INVITE_TTL_DAYS_DEFAULT)

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.invite.update({
      where: { id: invite.id },
      data: {
        tokenHash: token.hash,
        expiresAt,
        revokedAt: null,
        resendCount: { increment: 1 },
      },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'staff.invite_resent',
      targetType: 'Invite',
      targetId: invite.id,
      metadata: { email: invite.email, resendCount: next.resendCount },
    })
    return next
  })

  await sendInviteEmail({
    email: invite.email,
    schoolName: invite.school.name,
    rawToken: token.raw,
    expiresAt: updated.expiresAt,
  })

  return {
    invite: serializeInvite(updated),
    ...(env.NODE_ENV !== 'production'
      ? { inviteUrl: devInviteLink(token.raw), devToken: token.raw }
      : {}),
  }
}

export async function revokeInvite(
  schoolId: string,
  actorUserId: string,
  inviteId: string,
) {
  const invite = await prisma.invite.findFirst({ where: { id: inviteId, schoolId } })
  if (!invite) {
    throw new AppError(404, 'INVITE_NOT_FOUND', 'Invite not found')
  }
  if (invite.acceptedAt) {
    throw new AppError(409, 'INVITE_ACCEPTED', 'This invitation has already been accepted')
  }
  if (invite.revokedAt) {
    return serializeInvite(invite)
  }

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.invite.update({
      where: { id: invite.id },
      data: { revokedAt: new Date() },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'staff.invite_revoked',
      targetType: 'Invite',
      targetId: invite.id,
      metadata: { email: invite.email },
    })
    return next
  })

  return serializeInvite(updated)
}

function inviteIsUsable(invite: Invite): boolean {
  return !invite.acceptedAt && !invite.revokedAt && invite.expiresAt > new Date()
}

export async function getInvitePreview(rawToken: string) {
  const invite = await prisma.invite.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { school: { select: { id: true, name: true, slug: true } } },
  })
  if (!invite || !inviteIsUsable(invite)) {
    throw new AppError(404, 'INVITE_INVALID', 'This invitation is invalid, expired or has been revoked')
  }
  return {
    email: invite.email,
    role: invite.role,
    expiresAt: invite.expiresAt,
    school: {
      id: invite.school.id,
      name: invite.school.name,
      slug: invite.school.slug,
    },
  }
}

export async function acceptInvite(rawToken: string, input: AcceptInviteInput) {
  const invite = await prisma.invite.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { school: true },
  })
  if (!invite || !inviteIsUsable(invite)) {
    throw new AppError(404, 'INVITE_INVALID', 'This invitation is invalid, expired or has been revoked')
  }
  if (invite.school.status !== 'ACTIVE') {
    throw new AppError(403, 'SCHOOL_INACTIVE', 'This school is not currently accepting members')
  }

  const passwordHash = await hashPassword(input.password)

  const accepted = await prisma.$transaction(async (tx) => {
    let user = await tx.user.findUnique({ where: { email: invite.email } })

    if (user) {
      const existingMembership = await tx.membership.findUnique({
        where: { userId_schoolId: { userId: user.id, schoolId: invite.schoolId } },
      })
      if (existingMembership) {
        throw new AppError(409, 'ALREADY_MEMBER', 'This account is already a member of this school')
      }
      user = await tx.user.update({
        where: { id: user.id },
        data: { name: input.name, passwordHash },
      })
      await tx.staffProfile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, schoolId: invite.schoolId },
        update: { schoolId: invite.schoolId },
      })
    } else {
      user = await tx.user.create({
        data: {
          email: invite.email,
          name: input.name,
          passwordHash,
          mustChangePassword: false,
        },
      })
      await tx.staffProfile.create({
        data: { userId: user.id, schoolId: invite.schoolId },
      })
    }

    await tx.membership.create({
      data: { userId: user.id, schoolId: invite.schoolId, role: invite.role, status: 'ACTIVE' },
    })

    await tx.invite.update({
      where: { id: invite.id },
      data: { acceptedAt: new Date() },
    })

    await recordAudit(tx, {
      schoolId: invite.schoolId,
      actorUserId: user.id,
      action: 'staff.invite_accepted',
      targetType: 'Invite',
      targetId: invite.id,
      metadata: { email: invite.email, role: invite.role },
    })

    const tokens = await storeRefreshToken(tx, user.id)
    const memberships = await tx.membership.findMany({
      where: { userId: user.id },
      include: { school: { select: { id: true, name: true, slug: true, status: true } } },
      orderBy: { createdAt: 'asc' },
    })
    memberships.sort((a, b) => {
      if (a.school.id === invite.schoolId) return -1
      if (b.school.id === invite.schoolId) return 1
      return 0
    })
    const schools = memberships
      .filter(
        (membership) => membership.status === 'ACTIVE' && membership.school.status === 'ACTIVE',
      )
      .map((membership) => ({
        id: membership.school.id,
        name: membership.school.name,
        slug: membership.school.slug,
        role: membership.role,
      }))
    return { user, schools, activeSchool: schools[0] ?? null, ...tokens }
  })

  const onboarding = await getOnboardingState(accepted.user.id, accepted.user.mustChangePassword)

  return {
    user: {
      id: accepted.user.id,
      email: accepted.user.email,
      phone: accepted.user.phone,
      name: accepted.user.name,
      platformRole: accepted.user.platformRole,
      mustChangePassword: accepted.user.mustChangePassword,
    },
    schools: accepted.schools,
    activeSchool: accepted.activeSchool,
    school: {
      id: invite.schoolId,
      name: invite.school.name,
      slug: invite.school.slug,
      role: invite.role,
    },
    onboarding,
    accessToken: accepted.accessToken,
    refreshToken: accepted.refreshToken,
  }
}

export async function updateStaff(
  schoolId: string,
  actorUserId: string,
  staffUserId: string,
  input: UpdateStaffInput,
) {
  const membership = await prisma.membership.findFirst({
    where: { schoolId, userId: staffUserId, role: 'STAFF' },
    include: { user: { include: { staffProfile: true } } },
  })
  if (!membership) {
    throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found')
  }

  let phone: string | null | undefined
  if (input.phone !== undefined) {
    const trimmed = input.phone.trim()
    if (!trimmed) {
      phone = null
    } else {
      const normalized = normalizePhone(trimmed)
      if (!normalized) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
          { path: 'phone', message: 'Enter a valid phone number (e.g. 08012345678 or +2348012345678)' },
        ])
      }
      phone = normalized
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: staffUserId },
      data: { ...(phone !== undefined ? { phone } : {}) },
    })
    await tx.staffProfile.upsert({
      where: { userId: staffUserId },
      create: { userId: staffUserId, schoolId, ...(phone !== undefined ? { phone } : {}) },
      update: { ...(phone !== undefined ? { phone } : {}) },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'staff.updated',
      targetType: 'User',
      targetId: staffUserId,
      metadata: { fields: Object.keys(input) },
    })
    return tx.membership.findUniqueOrThrow({
      where: { id: membership.id },
      include: { user: { select: { id: true, name: true, email: true, phone: true } } },
    })
  })

  return {
    userId: updated.user.id,
    name: updated.user.name,
    email: updated.user.email,
    phone: updated.user.phone,
    status: updated.status,
  }
}

export async function setStaffStatus(
  schoolId: string,
  actorUserId: string,
  staffUserId: string,
  input: UpdateStaffStatusInput,
) {
  const membership = await prisma.membership.findFirst({
    where: { schoolId, userId: staffUserId, role: 'STAFF' },
  })
  if (!membership) {
    throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found')
  }
  if (membership.status === input.status) {
    return { userId: staffUserId, status: membership.status }
  }

  await prisma.$transaction(async (tx) => {
    await tx.membership.update({
      where: { id: membership.id },
      data: { status: input.status },
    })
    if (input.status === 'SUSPENDED') {
      await tx.refreshToken.updateMany({
        where: { userId: staffUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
    }
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: input.status === 'ACTIVE' ? 'staff.reactivated' : 'staff.suspended',
      targetType: 'User',
      targetId: staffUserId,
    })
  })

  return { userId: staffUserId, status: input.status }
}

const assignmentInclude = {
  classArm: { select: { id: true, level: true, arm: true } },
  subject: { select: { id: true, name: true, code: true } },
  staffUser: { select: { id: true, name: true, email: true } },
} as const

type AssignmentWithRelations = Prisma.TeachingAssignmentGetPayload<{
  include: typeof assignmentInclude
}>

function serializeAssignment(assignment: AssignmentWithRelations) {
  return {
    id: assignment.id,
    staffUserId: assignment.staffUserId,
    staffName: assignment.staffUser.name,
    staffEmail: assignment.staffUser.email,
    classArmId: assignment.classArmId,
    classLabel: assignment.classArm.arm
      ? `${assignment.classArm.level} ${assignment.classArm.arm}`
      : assignment.classArm.level,
    subjectId: assignment.subjectId,
    subjectName: assignment.subject.name,
    subjectCode: assignment.subject.code,
    createdAt: assignment.createdAt,
  }
}

export async function listAssignments(schoolId: string) {
  const assignments = await prisma.teachingAssignment.findMany({
    where: { schoolId },
    include: assignmentInclude,
    orderBy: { createdAt: 'asc' },
  })
  return assignments.map(serializeAssignment)
}

export async function createAssignment(
  schoolId: string,
  actorUserId: string,
  input: CreateAssignmentInput,
) {
  const [staffMembership, classArm, subject] = await Promise.all([
    prisma.membership.findFirst({
      where: { schoolId, userId: input.staffUserId, role: 'STAFF', status: 'ACTIVE' },
      select: { id: true },
    }),
    prisma.classArm.findFirst({ where: { id: input.classArmId, schoolId }, select: { id: true } }),
    prisma.subject.findFirst({ where: { id: input.subjectId, schoolId }, select: { id: true } }),
  ])

  const details: Array<{ path: string; message: string }> = []
  if (!staffMembership) details.push({ path: 'staffUserId', message: 'Select an active staff member' })
  if (!classArm) details.push({ path: 'classArmId', message: 'Class not found in this school' })
  if (!subject) details.push({ path: 'subjectId', message: 'Subject not found in this school' })
  if (details.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details)
  }

  const existing = await prisma.teachingAssignment.findUnique({
    where: {
      staffUserId_classArmId_subjectId: {
        staffUserId: input.staffUserId,
        classArmId: input.classArmId,
        subjectId: input.subjectId,
      },
    },
    select: { id: true },
  })
  if (existing) {
    throw new AppError(409, 'ASSIGNMENT_EXISTS', 'This teaching assignment already exists')
  }

  const created = await prisma.$transaction(async (tx) => {
    const assignment = await tx.teachingAssignment.create({
      data: {
        schoolId,
        staffUserId: input.staffUserId,
        classArmId: input.classArmId,
        subjectId: input.subjectId,
      },
      include: assignmentInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'staff.assignment_created',
      targetType: 'TeachingAssignment',
      targetId: assignment.id,
      metadata: {
        staffUserId: input.staffUserId,
        classArmId: input.classArmId,
        subjectId: input.subjectId,
      },
    })
    return assignment
  })

  return serializeAssignment(created)
}

export async function deleteAssignment(
  schoolId: string,
  actorUserId: string,
  assignmentId: string,
) {
  const existing = await prisma.teachingAssignment.findFirst({
    where: { id: assignmentId, schoolId },
  })
  if (!existing) {
    throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', 'Teaching assignment not found')
  }
  await prisma.$transaction(async (tx) => {
    await tx.teachingAssignment.delete({ where: { id: existing.id } })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'staff.assignment_removed',
      targetType: 'TeachingAssignment',
      targetId: existing.id,
      metadata: {
        staffUserId: existing.staffUserId,
        classArmId: existing.classArmId,
        subjectId: existing.subjectId,
      },
    })
  })
}
