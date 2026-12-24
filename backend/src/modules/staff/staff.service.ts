import crypto from 'node:crypto'
import { Prisma } from '@prisma/client'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { sendEmail } from '../../lib/providers.js'
import { hashToken } from '../../lib/tokens.js'
import type { CreateAssignmentInput, CreateInviteInput } from './staff.schemas.js'

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000

function inviteStatus(invite: {
  acceptedAt: Date | null
  revokedAt: Date | null
  expiresAt: Date
}): 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED' {
  if (invite.acceptedAt) return 'ACCEPTED'
  if (invite.revokedAt) return 'REVOKED'
  if (invite.expiresAt <= new Date()) return 'EXPIRED'
  return 'PENDING'
}

const inviteInclude = {
  invitedBy: { select: { id: true, name: true } },
} as const

function serializeInvite(invite: {
  id: string
  email: string
  role: string
  expiresAt: Date
  acceptedAt: Date | null
  revokedAt: Date | null
  createdAt: Date
  invitedBy: { id: string; name: string } | null
}) {
  return {
    id: invite.id,
    email: invite.email,
    role: invite.role,
    status: inviteStatus(invite),
    expiresAt: invite.expiresAt,
    acceptedAt: invite.acceptedAt,
    revokedAt: invite.revokedAt,
    createdAt: invite.createdAt,
    invitedBy: invite.invitedBy,
  }
}

function inviteUrl(token: string): string {
  return `${env.APP_URL.replace(/\/$/, '')}/accept-invite?token=${token}`
}

async function sendInviteEmail(
  email: string,
  schoolName: string,
  inviterName: string,
  token: string,
): Promise<string> {
  const url = inviteUrl(token)
  await sendEmail({
    to: email,
    subject: `You're invited to join ${schoolName} on SAM`,
    body: `${inviterName} invited you to join ${schoolName} as a teacher on SAM. Accept your invite: ${url}`,
  })
  return url
}

export async function listInvites(schoolId: string) {
  const invites = await prisma.invite.findMany({
    where: { schoolId },
    include: inviteInclude,
    orderBy: { createdAt: 'desc' },
  })
  return invites.map(serializeInvite)
}

export async function createInvite(schoolId: string, actorUserId: string, input: CreateInviteInput) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { name: true },
  })
  if (!school) throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')

  const existingMember = await prisma.membership.findFirst({
    where: { schoolId, user: { email: input.email } },
    select: { id: true },
  })
  if (existingMember) {
    throw new AppError(409, 'ALREADY_MEMBER', 'A staff or student with that email already exists in this school')
  }

  const pending = await prisma.invite.findFirst({
    where: {
      schoolId,
      email: input.email,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  })
  if (pending) {
    throw new AppError(409, 'INVITE_PENDING', 'An active invite already exists for that email')
  }

  const token = crypto.randomBytes(32).toString('base64url')
  const invite = await prisma.$transaction(async (tx) => {
    const created = await tx.invite.create({
      data: {
        schoolId,
        email: input.email,
        role: 'STAFF',
        tokenHash: hashToken(token),
        invitedById: actorUserId,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
      include: inviteInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'staff.invite_sent',
      targetType: 'Invite',
      targetId: created.id,
      metadata: { email: input.email },
    })
    return created
  })

  const actor = await prisma.user.findUnique({
    where: { id: actorUserId },
    select: { name: true },
  })
  const url = await sendInviteEmail(input.email, school.name, actor?.name ?? 'A school admin', token)

  return {
    invite: serializeInvite(invite),
    ...(env.NODE_ENV !== 'production' ? { devInviteUrl: url, devToken: token } : {}),
  }
}

export async function resendInvite(schoolId: string, actorUserId: string, inviteId: string) {
  const invite = await prisma.invite.findFirst({ where: { id: inviteId, schoolId } })
  if (!invite) throw new AppError(404, 'INVITE_NOT_FOUND', 'Invite not found')
  if (invite.acceptedAt) throw new AppError(409, 'INVITE_ACCEPTED', 'This invite was already accepted')
  if (invite.revokedAt) throw new AppError(409, 'INVITE_REVOKED', 'This invite was revoked')

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { name: true },
  })
  if (!school) throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')

  const token = crypto.randomBytes(32).toString('base64url')
  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.invite.update({
      where: { id: invite.id },
      data: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITE_TTL_MS) },
      include: inviteInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'staff.invite_resent',
      targetType: 'Invite',
      targetId: invite.id,
      metadata: { email: invite.email },
    })
    return next
  })

  const actor = await prisma.user.findUnique({
    where: { id: actorUserId },
    select: { name: true },
  })
  const url = await sendInviteEmail(invite.email, school.name, actor?.name ?? 'A school admin', token)

  return {
    invite: serializeInvite(updated),
    ...(env.NODE_ENV !== 'production' ? { devInviteUrl: url, devToken: token } : {}),
  }
}

export async function revokeInvite(schoolId: string, actorUserId: string, inviteId: string) {
  const invite = await prisma.invite.findFirst({ where: { id: inviteId, schoolId } })
  if (!invite) throw new AppError(404, 'INVITE_NOT_FOUND', 'Invite not found')
  if (invite.acceptedAt) throw new AppError(409, 'INVITE_ACCEPTED', 'This invite was already accepted')

  return prisma.$transaction(async (tx) => {
    const updated = await tx.invite.update({
      where: { id: invite.id },
      data: { revokedAt: invite.revokedAt ?? new Date() },
      include: inviteInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'staff.invite_revoked',
      targetType: 'Invite',
      targetId: invite.id,
      metadata: { email: invite.email },
    })
    return serializeInvite(updated)
  })
}

export async function listStaff(schoolId: string) {
  const [memberships, profiles, assignments] = await Promise.all([
    prisma.membership.findMany({
      where: { schoolId, role: 'STAFF' },
      include: { user: { select: { id: true, name: true, email: true, phone: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.staffProfile.findMany({ where: { schoolId } }),
    prisma.teachingAssignment.findMany({
      where: { schoolId },
      include: {
        classArm: { select: { id: true, level: true, arm: true } },
        subject: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  const profileByUser = new Map(profiles.map((profile) => [profile.userId, profile]))
  const assignmentsByUser = new Map<string, typeof assignments>()
  for (const assignment of assignments) {
    const list = assignmentsByUser.get(assignment.staffUserId) ?? []
    list.push(assignment)
    assignmentsByUser.set(assignment.staffUserId, list)
  }

  return memberships.map((membership) => {
    const profile = profileByUser.get(membership.userId)
    const staffAssignments = assignmentsByUser.get(membership.userId) ?? []
    return {
      userId: membership.userId,
      name: membership.user.name,
      email: membership.user.email,
      phone: membership.user.phone,
      status: membership.status,
      profile: profile
        ? { phone: profile.phone, qualifications: profile.qualifications }
        : null,
      assignments: staffAssignments.map((assignment) => ({
        id: assignment.id,
        classArm: {
          id: assignment.classArm.id,
          level: assignment.classArm.level,
          arm: assignment.classArm.arm,
          label: `${assignment.classArm.level} ${assignment.classArm.arm}`,
        },
        subject: assignment.subject,
      })),
    }
  })
}

export async function getMyStaffProfile(schoolId: string, userId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_schoolId: { userId, schoolId } },
    select: { role: true, status: true },
  })
  if (!membership || membership.role !== 'STAFF' || membership.status !== 'ACTIVE') {
    throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found in this school')
  }

  const [user, profile, assignments] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, name: true, email: true, phone: true },
    }),
    prisma.staffProfile.findUnique({
      where: { userId_schoolId: { userId, schoolId } },
    }),
    prisma.teachingAssignment.findMany({
      where: { schoolId, staffUserId: userId },
      include: {
        classArm: { select: { id: true, level: true, arm: true } },
        subject: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    profile: profile ? { phone: profile.phone, qualifications: profile.qualifications } : null,
    assignments: assignments.map((assignment) => ({
      id: assignment.id,
      classArm: {
        id: assignment.classArm.id,
        level: assignment.classArm.level,
        arm: assignment.classArm.arm,
        label: `${assignment.classArm.level} ${assignment.classArm.arm}`,
      },
      subject: assignment.subject,
    })),
  }
}

export async function createAssignment(
  schoolId: string,
  actorUserId: string,
  staffUserId: string,
  input: CreateAssignmentInput,
) {
  const membership = await prisma.membership.findUnique({
    where: { userId_schoolId: { userId: staffUserId, schoolId } },
    select: { role: true, status: true },
  })
  if (!membership || membership.role !== 'STAFF' || membership.status !== 'ACTIVE') {
    throw new AppError(404, 'STAFF_NOT_FOUND', 'Active staff member not found in this school')
  }

  const [classArm, subject] = await Promise.all([
    prisma.classArm.findFirst({ where: { id: input.classArmId, schoolId }, select: { id: true } }),
    prisma.subject.findFirst({ where: { id: input.subjectId, schoolId }, select: { id: true } }),
  ])
  if (!classArm) throw new AppError(404, 'CLASS_ARM_NOT_FOUND', 'Class arm not found')
  if (!subject) throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Subject not found')

  try {
    const assignment = await prisma.$transaction(async (tx) => {
      const created = await tx.teachingAssignment.create({
        data: { schoolId, staffUserId, classArmId: input.classArmId, subjectId: input.subjectId },
        include: {
          classArm: { select: { id: true, level: true, arm: true } },
          subject: { select: { id: true, name: true, code: true } },
        },
      })
      await recordAudit(tx, {
        schoolId,
        actorUserId,
        action: 'staff.assignment_created',
        targetType: 'TeachingAssignment',
        targetId: created.id,
        metadata: { staffUserId },
      })
      return created
    })
    return {
      id: assignment.id,
      staffUserId: assignment.staffUserId,
      classArm: {
        id: assignment.classArm.id,
        level: assignment.classArm.level,
        arm: assignment.classArm.arm,
        label: `${assignment.classArm.level} ${assignment.classArm.arm}`,
      },
      subject: assignment.subject,
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'ASSIGNMENT_EXISTS', 'That teaching assignment already exists')
    }
    throw error
  }
}

export async function deleteAssignment(
  schoolId: string,
  actorUserId: string,
  assignmentId: string,
): Promise<void> {
  const assignment = await prisma.teachingAssignment.findFirst({
    where: { id: assignmentId, schoolId },
    select: { id: true, staffUserId: true },
  })
  if (!assignment) {
    throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', 'Teaching assignment not found')
  }
  await prisma.$transaction(async (tx) => {
    await tx.teachingAssignment.delete({ where: { id: assignment.id } })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'staff.assignment_removed',
      targetType: 'TeachingAssignment',
      targetId: assignment.id,
      metadata: { staffUserId: assignment.staffUserId },
    })
  })
}
