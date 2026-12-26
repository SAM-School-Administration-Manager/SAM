import type { Notification, Prisma } from '@prisma/client'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import type {
  ListNotificationsQuery,
  UpdateNotificationSettingsInput,
} from './notifications.schemas.js'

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

function serializeNotification(notification: Notification) {
  return {
    id: notification.id,
    schoolId: notification.schoolId,
    announcementId: notification.announcementId,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    link: notification.link,
    read: Boolean(notification.readAt),
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  }
}

export async function listNotifications(
  schoolId: string,
  userId: string,
  query: ListNotificationsQuery,
) {
  const where: Prisma.NotificationWhereInput = {
    schoolId,
    userId,
    ...(query.unread ? { readAt: null } : {}),
  }

  const [total, unreadCount, notifications] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { schoolId, userId, readAt: null } }),
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ])

  return {
    notifications: notifications.map(serializeNotification),
    unreadCount,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
  }
}

export async function getUnreadNotificationCount(schoolId: string, userId: string) {
  const unreadCount = await prisma.notification.count({
    where: { schoolId, userId, readAt: null },
  })
  return { unreadCount }
}

export async function markNotificationRead(
  schoolId: string,
  userId: string,
  notificationId: string,
) {
  const notification = await prisma.notification.findFirst({
    where: { id: notificationId, schoolId, userId },
  })
  if (!notification) {
    throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found')
  }

  const updated = notification.readAt
    ? notification
    : await prisma.notification.update({
        where: { id: notification.id },
        data: { readAt: new Date() },
      })
  const unreadCount = await prisma.notification.count({
    where: { schoolId, userId, readAt: null },
  })
  return { notification: serializeNotification(updated), unreadCount }
}

export async function markAllNotificationsRead(schoolId: string, userId: string) {
  const result = await prisma.notification.updateMany({
    where: { schoolId, userId, readAt: null },
    data: { readAt: new Date() },
  })
  return { updated: result.count, unreadCount: 0 }
}

export async function getNotificationSettings(schoolId: string) {
  const [setting, school] = await Promise.all([
    prisma.schoolNotificationSetting.findUnique({ where: { schoolId } }),
    prisma.school.findUnique({ where: { id: schoolId }, select: { settings: true } }),
  ])

  const settingEmails = normalizeEmails(asStringArray(setting?.mgtEmails))
  const fallbackEmails = normalizeEmails(asStringArray(asRecord(school?.settings).mgtEmails))
  const mgtEmails = settingEmails.length > 0 ? settingEmails : fallbackEmails

  return {
    mgtEmails,
    source: settingEmails.length > 0 ? ('setting' as const) : ('school' as const),
    fallbackMgtEmails: fallbackEmails,
  }
}

export async function updateNotificationSettings(
  schoolId: string,
  actorUserId: string,
  input: UpdateNotificationSettingsInput,
) {
  const mgtEmails = normalizeEmails(input.mgtEmails)

  await prisma.$transaction(async (tx) => {
    const school = await tx.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { settings: true },
    })

    await tx.schoolNotificationSetting.upsert({
      where: { schoolId },
      create: { schoolId, mgtEmails: mgtEmails as Prisma.InputJsonValue },
      update: { mgtEmails: mgtEmails as Prisma.InputJsonValue },
    })

    await tx.school.update({
      where: { id: schoolId },
      data: {
        settings: {
          ...asRecord(school.settings),
          mgtEmails,
        } as Prisma.InputJsonValue,
      },
    })

    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'notification_settings.updated',
      targetType: 'SchoolNotificationSetting',
      targetId: schoolId,
      metadata: { mgtEmails },
    })
  })

  return { mgtEmails }
}
