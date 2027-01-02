import type { AnnouncementStatus, MembershipRole } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import {
  buildAnnouncementTemplate,
  buildMgtCopyTemplate,
} from '../../lib/notifications/templates.js'
import { channelPreferenceKey } from '../../lib/notifications/mapping.js'
import { prisma } from '../../lib/prisma.js'
import type {
  CreateAnnouncementInput,
  FeedQuery,
  ListAnnouncementsQuery,
  UpdateAnnouncementInput,
} from './announcements.schemas.js'

export type AnnouncementActor = {
  userId: string
  role: MembershipRole
}

const announcementInclude = {
  author: { select: { id: true, name: true, email: true } },
  session: { select: { id: true, name: true, type: true } },
  classArm: { select: { id: true, sessionId: true, level: true, arm: true } },
} as const

type AnnouncementWithRelations = Prisma.AnnouncementGetPayload<{
  include: typeof announcementInclude
}>

export type DeliveryCounts = {
  queued: number
  sent: number
  failed: number
  total: number
}

function formatClassLabel(level: string, arm: string): string {
  return arm ? `${level} ${arm}` : level
}

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is string => typeof entry === 'string')
}

function normalizeEmails(values: string[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => value.trim().toLowerCase())
        .filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)),
    ),
  )
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value
  return `${value.slice(0, Math.max(0, max - 1))}…`
}

function validationError(path: string, message: string) {
  return new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [{ path, message }])
}

function serializeAnnouncement(
  announcement: AnnouncementWithRelations,
  delivery?: DeliveryCounts,
) {
  const classLabel = announcement.classArm
    ? formatClassLabel(announcement.classArm.level, announcement.classArm.arm)
    : null
  return {
    id: announcement.id,
    schoolId: announcement.schoolId,
    authorId: announcement.authorId,
    author: announcement.author,
    authorName: announcement.author.name,
    authorEmail: announcement.author.email,
    scope: announcement.scope,
    sessionId: announcement.sessionId,
    session: announcement.session,
    classArmId: announcement.classArmId,
    classArm: announcement.classArm
      ? {
          id: announcement.classArm.id,
          level: announcement.classArm.level,
          arm: announcement.classArm.arm,
          label: classLabel,
        }
      : null,
    classLabel,
    subject: announcement.subject,
    title: announcement.title,
    body: announcement.body,
    attachments: announcement.attachments,
    status: announcement.status,
    publishedAt: announcement.publishedAt,
    isPublic: announcement.isPublic,
    createdAt: announcement.createdAt,
    updatedAt: announcement.updatedAt,
    ...(delivery ? { delivery } : {}),
  }
}

function emptyCounts(): DeliveryCounts {
  return { queued: 0, sent: 0, failed: 0, total: 0 }
}

async function getDeliveryCountsByAnnouncement(
  schoolId: string,
  announcementIds: string[],
): Promise<Map<string, DeliveryCounts>> {
  const result = new Map<string, DeliveryCounts>()
  if (announcementIds.length === 0) return result

  const grouped = await prisma.outboxMessage.groupBy({
    by: ['announcementId', 'status'],
    where: { schoolId, announcementId: { in: announcementIds } },
    _count: { _all: true },
  })

  for (const row of grouped) {
    if (!row.announcementId) continue
    const counts = result.get(row.announcementId) ?? emptyCounts()
    const count = row._count._all
    if (row.status === 'QUEUED') counts.queued += count
    else if (row.status === 'SENT') counts.sent += count
    else counts.failed += count
    counts.total += count
    result.set(row.announcementId, counts)
  }
  return result
}

async function validateTarget(
  schoolId: string,
  actor: AnnouncementActor,
  scope: 'SCHOOL' | 'CLASS' | 'STAFF',
  sessionIdInput: string | null | undefined,
  classArmId: string | null | undefined,
): Promise<{ sessionId: string | null; classArmId: string | null }> {
  if (scope === 'STAFF') {
    return { sessionId: null, classArmId: null }
  }
  if (!sessionIdInput) {
    throw validationError('sessionId', 'Select a session for student announcements')
  }
  const session = await prisma.academicSession.findFirst({
    where: { id: sessionIdInput, schoolId },
    select: { id: true },
  })
  if (!session) {
    throw validationError('sessionId', 'Session not found in this school')
  }

  if (scope === 'SCHOOL') {
    return { sessionId: session.id, classArmId: null }
  }
  if (!classArmId) {
    throw validationError('classArmId', 'Select a class for class announcements')
  }

  const classArm = await prisma.classArm.findFirst({
    where: { id: classArmId, schoolId },
    select: { id: true, sessionId: true },
  })
  if (!classArm) {
    throw validationError('classArmId', 'Class not found in this school')
  }
  if (classArm.sessionId !== session.id) {
    throw validationError('classArmId', 'Class does not belong to the selected session')
  }

  if (actor.role === 'STAFF') {
    const assignment = await prisma.teachingAssignment.findFirst({
      where: { schoolId, staffUserId: actor.userId, classArmId: classArm.id },
      select: { id: true },
    })
    if (!assignment) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You can only post announcements to classes assigned to you',
      )
    }
  }

  return { sessionId: session.id, classArmId: classArm.id }
}

export async function listAnnouncements(schoolId: string, query: ListAnnouncementsQuery) {
  const where: Prisma.AnnouncementWhereInput = {
    schoolId,
    ...(query.scope ? { scope: query.scope } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.sessionId ? { sessionId: query.sessionId } : {}),
    ...(query.classArmId ? { classArmId: query.classArmId } : {}),
    ...(query.authorId ? { authorId: query.authorId } : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: 'insensitive' } },
            { body: { contains: query.search, mode: 'insensitive' } },
            { subject: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [total, announcements] = await Promise.all([
    prisma.announcement.count({ where }),
    prisma.announcement.findMany({
      where,
      include: announcementInclude,
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ])

  const deliveryCounts = await getDeliveryCountsByAnnouncement(
    schoolId,
    announcements.map((announcement) => announcement.id),
  )

  return {
    announcements: announcements.map((announcement) =>
      serializeAnnouncement(announcement, deliveryCounts.get(announcement.id) ?? emptyCounts()),
    ),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
  }
}

export async function listMyAnnouncements(schoolId: string, actor: AnnouncementActor) {
  const announcements = await prisma.announcement.findMany({
    where: { schoolId, authorId: actor.userId },
    include: announcementInclude,
    orderBy: [{ createdAt: 'desc' }],
  })
  const deliveryCounts = await getDeliveryCountsByAnnouncement(
    schoolId,
    announcements.map((announcement) => announcement.id),
  )
  return announcements.map((announcement) =>
    serializeAnnouncement(announcement, deliveryCounts.get(announcement.id) ?? emptyCounts()),
  )
}

export async function listAssignedClasses(schoolId: string, actor: AnnouncementActor) {
  if (actor.role === 'STUDENT') {
    throw new AppError(403, 'FORBIDDEN', 'Only staff and admins can post announcements')
  }

  if (actor.role === 'SCHOOL_ADMIN') {
    const classes = await prisma.classArm.findMany({
      where: { schoolId },
      include: { session: { select: { id: true, name: true, type: true } } },
      orderBy: [{ level: 'asc' }, { arm: 'asc' }],
    })
    return classes.map((classArm) => ({
      id: classArm.id,
      sessionId: classArm.sessionId,
      session: classArm.session,
      level: classArm.level,
      arm: classArm.arm,
      label: formatClassLabel(classArm.level, classArm.arm),
    }))
  }

  const assignments = await prisma.teachingAssignment.findMany({
    where: { schoolId, staffUserId: actor.userId },
    include: { classArm: { include: { session: { select: { id: true, name: true, type: true } } } } },
    distinct: ['classArmId'],
  })
  return assignments
    .map((assignment) => assignment.classArm)
    .sort((a, b) => `${a.level} ${a.arm}`.localeCompare(`${b.level} ${b.arm}`))
    .map((classArm) => ({
      id: classArm.id,
      sessionId: classArm.sessionId,
      session: classArm.session,
      level: classArm.level,
      arm: classArm.arm,
      label: formatClassLabel(classArm.level, classArm.arm),
    }))
}

export async function listFeed(schoolId: string, actor: AnnouncementActor, query: FeedQuery) {
  let audienceFilter: Prisma.AnnouncementWhereInput = {}

  if (actor.role === 'STUDENT') {
    const profile = await prisma.studentProfile.findUnique({
      where: { userId: actor.userId },
      select: {
        schoolId: true,
        enrollments: { select: { sessionId: true, classArmId: true } },
      },
    })
    const enrollments = profile?.schoolId === schoolId ? profile.enrollments : []
    audienceFilter = {
      OR: enrollments.flatMap((enrollment) => [
        { scope: 'SCHOOL' as const, sessionId: enrollment.sessionId },
        {
          scope: 'CLASS' as const,
          sessionId: enrollment.sessionId,
          classArmId: enrollment.classArmId,
        },
      ]),
    }
    if (enrollments.length === 0) {
      return {
        announcements: [],
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
          totalPages: 1,
        },
      }
    }
  } else if (actor.role === 'STAFF') {
    const assignments = await prisma.teachingAssignment.findMany({
      where: { schoolId, staffUserId: actor.userId },
      select: { classArmId: true },
      distinct: ['classArmId'],
    })
    const classArmIds = assignments.map((assignment) => assignment.classArmId)
    audienceFilter = {
      OR: [
        { scope: 'SCHOOL' },
        { scope: 'STAFF' },
        { scope: 'CLASS', authorId: actor.userId },
        ...(classArmIds.length > 0 ? [{ scope: 'CLASS' as const, classArmId: { in: classArmIds } }] : []),
      ],
    }
  }

  const where: Prisma.AnnouncementWhereInput = {
    schoolId,
    status: 'PUBLISHED',
    ...audienceFilter,
  }

  const [total, announcements] = await Promise.all([
    prisma.announcement.count({ where }),
    prisma.announcement.findMany({
      where,
      include: announcementInclude,
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ])

  const announcementIds = announcements.map((announcement) => announcement.id)
  const notifications =
    announcementIds.length > 0
      ? await prisma.notification.findMany({
          where: {
            userId: actor.userId,
            schoolId,
            announcementId: { in: announcementIds },
          },
          select: { id: true, announcementId: true, readAt: true },
        })
      : []
  const notificationByAnnouncement = new Map(
    notifications
      .filter((notification) => notification.announcementId)
      .map((notification) => [notification.announcementId!, notification]),
  )

  return {
    announcements: announcements.map((announcement) => {
      const notification = notificationByAnnouncement.get(announcement.id)
      return {
        ...serializeAnnouncement(announcement),
        notificationId: notification?.id ?? null,
        read: Boolean(notification?.readAt),
        readAt: notification?.readAt ?? null,
      }
    }),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
  }
}

export async function createAnnouncement(
  schoolId: string,
  actor: AnnouncementActor,
  input: CreateAnnouncementInput,
) {
  if (actor.role === 'STUDENT') {
    throw new AppError(403, 'FORBIDDEN', 'Only staff and admins can post announcements')
  }
  if (actor.role === 'STAFF' && input.scope !== 'CLASS') {
    throw new AppError(403, 'FORBIDDEN', 'Teachers can only post class announcements')
  }

  const target = await validateTarget(
    schoolId,
    actor,
    input.scope,
    input.sessionId,
    input.classArmId,
  )

  const created = await prisma.$transaction(async (tx) => {
    const announcement = await tx.announcement.create({
      data: {
        schoolId,
        authorId: actor.userId,
        scope: input.scope,
        sessionId: target.sessionId,
        classArmId: target.classArmId,
        subject: input.subject ?? null,
        title: input.title,
        body: input.body,
        attachments: (input.attachments ?? undefined) as Prisma.InputJsonValue | undefined,
        isPublic: input.isPublic ?? false,
        status: 'DRAFT',
      },
      include: announcementInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId: actor.userId,
      action: 'announcement.created',
      targetType: 'Announcement',
      targetId: announcement.id,
      metadata: {
        scope: announcement.scope,
        sessionId: announcement.sessionId,
        classArmId: announcement.classArmId,
      },
    })
    return announcement
  })

  if (input.status === 'PUBLISHED') {
    return publishAnnouncement(schoolId, actor, created.id)
  }
  return serializeAnnouncement(created, emptyCounts())
}

export async function updateAnnouncement(
  schoolId: string,
  actor: AnnouncementActor,
  announcementId: string,
  input: UpdateAnnouncementInput,
) {
  const existing = await prisma.announcement.findFirst({
    where: { id: announcementId, schoolId },
    include: announcementInclude,
  })
  if (!existing) {
    throw new AppError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found')
  }
  if (actor.role === 'STUDENT') {
    throw new AppError(403, 'FORBIDDEN', 'Only staff and admins can manage announcements')
  }
  if (actor.role !== 'SCHOOL_ADMIN' && existing.authorId !== actor.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only edit your own announcements')
  }

  const targetChanged =
    input.scope !== undefined ||
    input.sessionId !== undefined ||
    input.classArmId !== undefined
  const nextScope = input.scope ?? existing.scope
  const requestedSessionId =
    input.sessionId !== undefined ? input.sessionId : existing.sessionId
  const requestedClassArmId =
    input.classArmId !== undefined ? input.classArmId : existing.classArmId

  if (
    existing.status === 'PUBLISHED' &&
    (nextScope !== existing.scope ||
      (nextScope !== 'STAFF' && requestedSessionId !== existing.sessionId) ||
      (nextScope === 'CLASS' && requestedClassArmId !== existing.classArmId))
  ) {
    throw new AppError(
      409,
      'ANNOUNCEMENT_PUBLISHED',
      'Unpublish this announcement before changing its audience',
    )
  }
  if (actor.role === 'STAFF' && nextScope !== 'CLASS') {
    throw new AppError(403, 'FORBIDDEN', 'Teachers can only post class announcements')
  }

  let nextSessionId = existing.sessionId
  let nextClassArmId = existing.classArmId
  if (targetChanged) {
    const target = await validateTarget(
      schoolId,
      actor,
      nextScope,
      requestedSessionId,
      requestedClassArmId,
    )
    nextSessionId = target.sessionId
    nextClassArmId = target.classArmId
  }

  const updated = await prisma.$transaction(async (tx) => {
    const announcement = await tx.announcement.update({
      where: { id: existing.id },
      data: {
        ...(input.scope !== undefined ? { scope: input.scope } : {}),
        ...(targetChanged ? { sessionId: nextSessionId, classArmId: nextClassArmId } : {}),
        ...(input.subject !== undefined ? { subject: input.subject ?? null } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.attachments !== undefined
          ? {
              attachments:
                input.attachments === null
                  ? Prisma.DbNull
                  : (input.attachments as Prisma.InputJsonValue),
            }
          : {}),
        ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
      },
      include: announcementInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId: actor.userId,
      action: 'announcement.updated',
      targetType: 'Announcement',
      targetId: announcement.id,
      metadata: { fields: Object.keys(input) },
    })
    return announcement
  })

  const deliveryCounts = await getDeliveryCountsByAnnouncement(schoolId, [updated.id])
  return serializeAnnouncement(updated, deliveryCounts.get(updated.id) ?? emptyCounts())
}

export async function deleteAnnouncement(
  schoolId: string,
  actor: AnnouncementActor,
  announcementId: string,
) {
  const existing = await prisma.announcement.findFirst({
    where: { id: announcementId, schoolId },
  })
  if (!existing) {
    throw new AppError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found')
  }
  if (actor.role === 'STUDENT') {
    throw new AppError(403, 'FORBIDDEN', 'Only staff and admins can manage announcements')
  }
  if (actor.role !== 'SCHOOL_ADMIN' && existing.authorId !== actor.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only delete your own announcements')
  }

  await prisma.$transaction(async (tx) => {
    await tx.announcement.delete({ where: { id: existing.id } })
    await recordAudit(tx, {
      schoolId,
      actorUserId: actor.userId,
      action: 'announcement.deleted',
      targetType: 'Announcement',
      targetId: existing.id,
      metadata: {
        title: existing.title,
        scope: existing.scope,
        sessionId: existing.sessionId,
        classArmId: existing.classArmId,
        status: existing.status,
      },
    })
  })
}

type TargetRecipient = {
  userId: string
  role: 'STUDENT' | 'STAFF'
}

async function resolvePublishRecipients(
  tx: Prisma.TransactionClient,
  schoolId: string,
  scope: 'SCHOOL' | 'CLASS' | 'STAFF',
  sessionId: string | null,
  classArmId: string | null,
): Promise<TargetRecipient[]> {
  if (scope === 'STAFF') {
    const staff = await tx.membership.findMany({
      where: { schoolId, role: 'STAFF', status: 'ACTIVE' },
      select: { userId: true },
    })
    return staff.map((membership) => ({ userId: membership.userId, role: 'STAFF' as const }))
  }
  if (!sessionId) {
    throw validationError('sessionId', 'Select a session for student announcements')
  }
  if (scope === 'CLASS' && !classArmId) {
    throw validationError('classArmId', 'Select a class for class announcements')
  }
  const targetClassArmId = scope === 'CLASS' ? classArmId : undefined

  const enrollments = await tx.studentEnrollment.findMany({
    where: {
      schoolId,
      sessionId,
      ...(targetClassArmId ? { classArmId: targetClassArmId } : {}),
      student: {
        status: 'ACTIVE',
        user: {
          memberships: {
            some: { schoolId, role: 'STUDENT', status: 'ACTIVE' },
          },
        },
      },
    },
    select: { student: { select: { userId: true } } },
  })

  const unique = new Map<string, TargetRecipient>()
  for (const enrollment of enrollments) {
    const userId = enrollment.student.userId
    unique.set(userId, { userId, role: 'STUDENT' })
  }
  return Array.from(unique.values())
}

export async function publishAnnouncement(
  schoolId: string,
  actor: AnnouncementActor,
  announcementId: string,
) {
  const existing = await prisma.announcement.findFirst({
    where: { id: announcementId, schoolId },
    include: announcementInclude,
  })
  if (!existing) {
    throw new AppError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found')
  }
  if (actor.role === 'STUDENT') {
    throw new AppError(403, 'FORBIDDEN', 'Only staff and admins can publish announcements')
  }
  if (actor.role !== 'SCHOOL_ADMIN' && existing.authorId !== actor.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only publish your own announcements')
  }

  if (existing.status === 'PUBLISHED') {
    const counts = await getDeliveryCountsByAnnouncement(schoolId, [existing.id])
    return serializeAnnouncement(existing, counts.get(existing.id) ?? emptyCounts())
  }

  await validateTarget(
    schoolId,
    actor,
    existing.scope,
    existing.sessionId,
    existing.classArmId,
  )

  const result = await prisma.$transaction(async (tx) => {
    const publishedAt = new Date()
    const claimed = await tx.announcement.updateMany({
      where: { id: existing.id, schoolId, status: 'DRAFT' },
      data: { status: 'PUBLISHED', publishedAt },
    })
    if (claimed.count === 0) {
      const current = await tx.announcement.findUniqueOrThrow({
        where: { id: existing.id },
        include: announcementInclude,
      })
      return { announcement: current, fannedOut: false }
    }

    const school = await tx.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { id: true, name: true, slug: true, settings: true },
    })

    const recipients = await resolvePublishRecipients(
      tx,
      schoolId,
      existing.scope,
      existing.sessionId,
      existing.classArmId,
    )
    const roleByUserId = new Map(recipients.map((recipient) => [recipient.userId, recipient.role]))
    const recipientIds = recipients.map((recipient) => recipient.userId)

    if (recipients.length > 0) {
      await tx.notification.createMany({
        data: recipients.map((recipient) => ({
          userId: recipient.userId,
          schoolId,
          announcementId: existing.id,
          type: 'ANNOUNCEMENT',
          title: existing.title,
          body: existing.body,
          link: recipient.role === 'STAFF' ? '/staff/announcements' : '/student/announcements',
        })),
        skipDuplicates: true,
      })
    }

    const links =
      recipientIds.length > 0
        ? await tx.channelLink.findMany({
            where: {
              userId: { in: recipientIds },
              verifiedAt: { not: null },
              channel: { schoolId, verifiedAt: { not: null } },
            },
            include: { channel: true },
          })
        : []

    const baseUrl = env.APP_URL.replace(/\/+$/, '')
    let outboxLinks = links
    if (outboxLinks.length > 0) {
      const preferences = await tx.notificationPreference.findMany({
        where: { userId: { in: Array.from(new Set(outboxLinks.map((link) => link.userId))) } },
      })
      const preferenceByUser = new Map(preferences.map((pref) => [pref.userId, pref]))
      outboxLinks = outboxLinks.filter((link) => {
        const preference = preferenceByUser.get(link.userId)
        if (!preference) return true
        return preference[channelPreferenceKey(link.channel.type)] !== false
      })
    }
    const outboxRows: Prisma.OutboxMessageCreateManyInput[] = outboxLinks.map((link) => {
      const role = roleByUserId.get(link.userId) ?? 'STUDENT'
      const linkPath = role === 'STAFF' ? '/staff/announcements' : '/student/announcements'
      const provider = link.channel.type
      const rendered = buildAnnouncementTemplate({
        schoolName: school.name,
        title: existing.title,
        body: existing.body,
        provider,
        portalUrl: `${baseUrl}${linkPath}`,
        payload: {
          announcementId: existing.id,
          scope: existing.scope,
          sessionId: existing.sessionId,
          classArmId: existing.classArmId,
          title: existing.title,
          body: existing.body,
          link: linkPath,
        },
      })
      return {
        schoolId,
        announcementId: existing.id,
        kind: 'ANNOUNCEMENT',
        recipientUserId: link.userId,
        channelId: link.channelId,
        provider,
        recipient: link.channel.value,
        subject: rendered.subject,
        body: rendered.text,
        payload: rendered.payload,
        dedupeKey: `announcement:${existing.id}:user:${link.userId}:channel:${link.channelId}`,
      }
    })

    const setting = await tx.schoolNotificationSetting.findUnique({
      where: { schoolId },
    })
    const settingEmails = normalizeEmails(asStringArray(setting?.mgtEmails))
    const fallbackEmails = normalizeEmails(asStringArray(asRecord(school.settings).mgtEmails))
    const mgtEmails = settingEmails.length > 0 ? settingEmails : fallbackEmails

    const classLabel = existing.classArm
      ? formatClassLabel(existing.classArm.level, existing.classArm.arm)
      : null
    const mgtRows: Prisma.OutboxMessageCreateManyInput[] = mgtEmails.map((email) => {
      const rendered = buildMgtCopyTemplate({
        schoolName: school.name,
        title: existing.title,
        body: existing.body,
        scope: existing.scope,
        classLabel,
        authorName: existing.author.name,
        portalUrl: `${baseUrl}/admin/announcements`,
        payload: {
          announcementId: existing.id,
          scope: existing.scope,
          sessionId: existing.sessionId,
          classArmId: existing.classArmId,
          title: existing.title,
          body: existing.body,
          authorId: existing.authorId,
          authorName: existing.author.name,
        },
      })
      return {
        schoolId,
        announcementId: existing.id,
        kind: 'MGT_COPY',
        provider: 'EMAIL',
        recipient: email,
        subject: rendered.subject,
        body: rendered.text,
        payload: rendered.payload,
        dedupeKey: `announcement:${existing.id}:mgt:${email}`,
      }
    })

    const allRows = [...outboxRows, ...mgtRows]
    if (allRows.length > 0) {
      await tx.outboxMessage.createMany({ data: allRows, skipDuplicates: true })
    }

    await recordAudit(tx, {
      schoolId,
      actorUserId: actor.userId,
      action: 'announcement.published',
      targetType: 'Announcement',
      targetId: existing.id,
      metadata: {
        scope: existing.scope,
        sessionId: existing.sessionId,
        classArmId: existing.classArmId,
        recipientCount: recipients.length,
        outboxCount: allRows.length,
        mgtCopyCount: mgtRows.length,
      },
    })

    const announcement = await tx.announcement.findUniqueOrThrow({
      where: { id: existing.id },
      include: announcementInclude,
    })
    return { announcement, fannedOut: true }
  })

  const counts = await getDeliveryCountsByAnnouncement(schoolId, [result.announcement.id])
  return serializeAnnouncement(result.announcement, counts.get(result.announcement.id) ?? emptyCounts())
}

export async function unpublishAnnouncement(
  schoolId: string,
  actor: AnnouncementActor,
  announcementId: string,
) {
  const existing = await prisma.announcement.findFirst({
    where: { id: announcementId, schoolId },
    include: announcementInclude,
  })
  if (!existing) {
    throw new AppError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found')
  }
  if (actor.role === 'STUDENT') {
    throw new AppError(403, 'FORBIDDEN', 'Only staff and admins can manage announcements')
  }
  if (actor.role !== 'SCHOOL_ADMIN' && existing.authorId !== actor.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only manage your own announcements')
  }
  if (existing.status !== 'PUBLISHED') {
    const counts = await getDeliveryCountsByAnnouncement(schoolId, [existing.id])
    return serializeAnnouncement(existing, counts.get(existing.id) ?? emptyCounts())
  }

  const updated = await prisma.$transaction(async (tx) => {
    const announcement = await tx.announcement.update({
      where: { id: existing.id },
      data: { status: 'DRAFT', publishedAt: null },
      include: announcementInclude,
    })
    await tx.notification.deleteMany({ where: { announcementId: existing.id } })
    await tx.outboxMessage.deleteMany({
      where: { announcementId: existing.id, status: 'QUEUED' },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId: actor.userId,
      action: 'announcement.unpublished',
      targetType: 'Announcement',
      targetId: existing.id,
    })
    return announcement
  })

  const counts = await getDeliveryCountsByAnnouncement(schoolId, [updated.id])
  return serializeAnnouncement(updated, counts.get(updated.id) ?? emptyCounts())
}

export async function markAnnouncementRead(
  schoolId: string,
  userId: string,
  announcementId: string,
) {
  const announcement = await prisma.announcement.findFirst({
    where: { id: announcementId, schoolId, status: 'PUBLISHED' },
    select: { id: true },
  })
  if (!announcement) {
    throw new AppError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found')
  }

  const notification = await prisma.notification.findUnique({
    where: { userId_announcementId: { userId, announcementId } },
  })
  if (!notification) {
    return { read: true, readAt: null }
  }
  if (notification.readAt) {
    return { read: true, readAt: notification.readAt }
  }
  const updated = await prisma.notification.update({
    where: { id: notification.id },
    data: { readAt: new Date() },
  })
  return { read: true, readAt: updated.readAt }
}

export async function getAnnouncementDelivery(schoolId: string, announcementId: string) {
  const announcement = await prisma.announcement.findFirst({
    where: { id: announcementId, schoolId },
    select: { id: true, title: true, status: true, publishedAt: true },
  })
  if (!announcement) {
    throw new AppError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found')
  }

  const [countsMap, failures, notificationCount] = await Promise.all([
    getDeliveryCountsByAnnouncement(schoolId, [announcement.id]),
    prisma.outboxMessage.findMany({
      where: {
        schoolId,
        announcementId: announcement.id,
        OR: [{ status: 'FAILED' }, { lastError: { not: null } }],
      },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        recipient: true,
        provider: true,
        kind: true,
        status: true,
        attempts: true,
        maxAttempts: true,
        lastError: true,
        nextAttemptAt: true,
        sentAt: true,
        createdAt: true,
        updatedAt: true,
        recipientUserId: true,
        channelId: true,
      },
    }),
    prisma.notification.count({ where: { schoolId, announcementId: announcement.id } }),
  ])

  return {
    announcementId: announcement.id,
    title: announcement.title,
    status: announcement.status,
    publishedAt: announcement.publishedAt,
    counts: countsMap.get(announcement.id) ?? emptyCounts(),
    notificationCount,
    failures,
  }
}

export async function getAnnouncement(
  schoolId: string,
  actor: AnnouncementActor,
  announcementId: string,
) {
  const existing = await prisma.announcement.findFirst({
    where: { id: announcementId, schoolId },
    include: announcementInclude,
  })
  if (!existing) {
    throw new AppError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found')
  }

  if (actor.role === 'STUDENT') {
    const profile = await prisma.studentProfile.findUnique({
      where: { userId: actor.userId },
      select: {
        schoolId: true,
        enrollments: { select: { sessionId: true, classArmId: true } },
      },
    })
    const canView =
      existing.status === 'PUBLISHED' &&
      profile?.schoolId === schoolId &&
      (existing.scope === 'SCHOOL'
        ? Boolean(
            existing.sessionId &&
              profile.enrollments.some((item) => item.sessionId === existing.sessionId),
          )
        : existing.scope === 'CLASS'
          ? profile.enrollments.some(
              (item) =>
                item.sessionId === existing.sessionId &&
                item.classArmId === existing.classArmId,
            )
          : false)
    if (!canView) {
      throw new AppError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found')
    }
  } else if (actor.role === 'STAFF') {
    if (existing.authorId !== actor.userId) {
      if (existing.status !== 'PUBLISHED') {
        throw new AppError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found')
      }
      if (existing.scope === 'CLASS') {
        const assignment = existing.classArmId
          ? await prisma.teachingAssignment.findFirst({
              where: {
                schoolId,
                staffUserId: actor.userId,
                classArmId: existing.classArmId,
              },
              select: { id: true },
            })
          : null
        if (!assignment) {
          throw new AppError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found')
        }
      }
    }
  }

  const notification = await prisma.notification.findUnique({
    where: { userId_announcementId: { userId: actor.userId, announcementId: existing.id } },
    select: { id: true, readAt: true },
  })

  const deliveryCounts =
    actor.role === 'SCHOOL_ADMIN'
      ? await getDeliveryCountsByAnnouncement(schoolId, [existing.id])
      : undefined

  return {
    ...serializeAnnouncement(
      existing,
      deliveryCounts?.get(existing.id) ?? (actor.role === 'SCHOOL_ADMIN' ? emptyCounts() : undefined),
    ),
    notificationId: notification?.id ?? null,
    read: Boolean(notification?.readAt),
    readAt: notification?.readAt ?? null,
  }
}

export function announcementVisibilityLabel(status: AnnouncementStatus): string {
  return status === 'PUBLISHED' ? 'Published' : 'Draft'
}
