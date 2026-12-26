import { prisma } from '../../lib/prisma.js'
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferenceFlags,
} from '../../lib/notifications/mapping.js'
import type { UpdateNotificationPreferencesInput } from './notifications.schemas.js'

export function serializeNotificationPreferences(
  row: Partial<NotificationPreferenceFlags> | null | undefined,
): NotificationPreferenceFlags {
  return {
    announcementsEmail:
      row?.announcementsEmail ?? DEFAULT_NOTIFICATION_PREFERENCES.announcementsEmail,
    announcementsSms: row?.announcementsSms ?? DEFAULT_NOTIFICATION_PREFERENCES.announcementsSms,
    announcementsWhatsApp:
      row?.announcementsWhatsApp ?? DEFAULT_NOTIFICATION_PREFERENCES.announcementsWhatsApp,
    feeReceipts: row?.feeReceipts ?? DEFAULT_NOTIFICATION_PREFERENCES.feeReceipts,
    billingReminders:
      row?.billingReminders ?? DEFAULT_NOTIFICATION_PREFERENCES.billingReminders,
  }
}

export async function getNotificationPreferences(userId: string) {
  const row = await prisma.notificationPreference.findUnique({ where: { userId } })
  return { preferences: serializeNotificationPreferences(row) }
}

export async function updateNotificationPreferences(
  userId: string,
  input: UpdateNotificationPreferencesInput,
) {
  const row = await prisma.notificationPreference.upsert({
    where: { userId },
    create: { userId, ...input },
    update: input,
  })
  return { preferences: serializeNotificationPreferences(row) }
}
