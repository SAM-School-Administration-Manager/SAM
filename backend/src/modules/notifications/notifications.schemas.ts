import { z } from 'zod'

export const listNotificationsQuerySchema = z.object({
  unread: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
})

export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>

export const updateNotificationSettingsSchema = z.object({
  mgtEmails: z
    .array(z.string().trim().toLowerCase().pipe(z.email()))
    .max(10, 'Add at most 10 MGT emails'),
})

export type UpdateNotificationSettingsInput = z.infer<typeof updateNotificationSettingsSchema>

export const updateNotificationPreferencesSchema = z
  .object({
    announcementsEmail: z.boolean().optional(),
    announcementsSms: z.boolean().optional(),
    announcementsWhatsApp: z.boolean().optional(),
    feeReceipts: z.boolean().optional(),
    billingReminders: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one notification preference to update',
    path: ['announcementsEmail'],
  })

export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>
