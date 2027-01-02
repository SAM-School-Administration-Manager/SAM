export const NOTIFICATION_TYPES = [
  'ANNOUNCEMENT',
  'FEE_PAYMENT',
  'FEE_RRR',
  'FEE_RECEIPT',
  'MGT_COPY',
  'PASSWORD_RESET',
  'BILLING_REMINDER',
  'ADMISSIONS_NOTIFICATION',
  'STAFF_INVITE',
] as const

export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

export const NOTIFICATION_CHANNELS = {
  EMAIL: 'EMAIL',
  SMS: 'SMS',
  WHATSAPP: 'WHATSAPP',
  IN_APP: 'IN_APP',
} as const

export type NotificationChannel =
  (typeof NOTIFICATION_CHANNELS)[keyof typeof NOTIFICATION_CHANNELS]

export const OUTBOX_KIND_TO_NOTIFICATION_TYPE: Record<string, NotificationType> = {
  ANNOUNCEMENT: 'ANNOUNCEMENT',
  FEE_RRR: 'FEE_RRR',
  FEE_RECEIPT: 'FEE_RECEIPT',
  MGT_COPY: 'MGT_COPY',
  PASSWORD_RESET: 'PASSWORD_RESET',
  BILLING_REMINDER: 'BILLING_REMINDER',
  ADMISSIONS_NOTIFICATION: 'ADMISSIONS_NOTIFICATION',
  STAFF_INVITE: 'STAFF_INVITE',
}

export const NOTIFICATION_TYPE_CHANNELS: Record<
  NotificationType,
  readonly NotificationChannel[]
> = {
  ANNOUNCEMENT: ['IN_APP', 'EMAIL', 'SMS', 'WHATSAPP'],
  FEE_PAYMENT: ['IN_APP'],
  FEE_RRR: ['EMAIL', 'SMS'],
  FEE_RECEIPT: ['EMAIL', 'SMS', 'WHATSAPP'],
  MGT_COPY: ['EMAIL'],
  PASSWORD_RESET: ['EMAIL', 'SMS', 'WHATSAPP'],
  BILLING_REMINDER: ['EMAIL'],
  ADMISSIONS_NOTIFICATION: ['EMAIL'],
  STAFF_INVITE: ['EMAIL'],
}

export function notificationTypeForKind(kind: string): NotificationType | null {
  return OUTBOX_KIND_TO_NOTIFICATION_TYPE[kind] ?? null
}

export type NotificationPreferenceFlags = {
  announcementsEmail: boolean
  announcementsSms: boolean
  announcementsWhatsApp: boolean
  feeReceipts: boolean
  billingReminders: boolean
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferenceFlags = {
  announcementsEmail: true,
  announcementsSms: true,
  announcementsWhatsApp: true,
  feeReceipts: true,
  billingReminders: true,
}

export const OPTIONAL_NOTIFICATION_PREFERENCE_KEYS = Object.keys(
  DEFAULT_NOTIFICATION_PREFERENCES,
) as Array<keyof NotificationPreferenceFlags>

export function channelPreferenceKey(
  provider: 'EMAIL' | 'SMS' | 'WHATSAPP',
): keyof NotificationPreferenceFlags {
  if (provider === 'EMAIL') return 'announcementsEmail'
  if (provider === 'SMS') return 'announcementsSms'
  return 'announcementsWhatsApp'
}
