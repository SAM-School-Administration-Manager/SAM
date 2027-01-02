import { z } from 'zod'

export const announcementScopeSchema = z.enum(['SCHOOL', 'CLASS', 'STAFF'])
export const announcementStatusSchema = z.enum(['DRAFT', 'PUBLISHED'])

const nullableTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional()

const announcementContentShape = {
  scope: announcementScopeSchema,
  sessionId: z
    .string()
    .trim()
    .max(60)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional(),
  classArmId: z
    .string()
    .trim()
    .max(60)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional(),
  subject: nullableTrimmedString(160),
  title: z
    .string()
    .trim()
    .min(2, 'Title must be at least 2 characters')
    .max(160, 'Title is too long'),
  body: z
    .string()
    .trim()
    .min(1, 'Message body is required')
    .max(10_000, 'Message body is too long'),
  attachments: z.array(z.unknown()).max(20, 'Add at most 20 attachments').nullable().optional(),
  isPublic: z.boolean().optional(),
}

export const createAnnouncementSchema = z.object({
  ...announcementContentShape,
  status: announcementStatusSchema.optional(),
})

export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>

export const updateAnnouncementSchema = z
  .object({
    scope: announcementScopeSchema.optional(),
    sessionId: z
      .string()
      .trim()
      .max(60)
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .optional(),
    classArmId: z
      .string()
      .trim()
      .max(60)
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .optional(),
    subject: nullableTrimmedString(160),
    title: z
      .string()
      .trim()
      .min(2, 'Title must be at least 2 characters')
      .max(160, 'Title is too long')
      .optional(),
    body: z
      .string()
      .trim()
      .min(1, 'Message body is required')
      .max(10_000, 'Message body is too long')
      .optional(),
    attachments: z.array(z.unknown()).max(20, 'Add at most 20 attachments').nullable().optional(),
    isPublic: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
  })

export type UpdateAnnouncementInput = z.infer<typeof updateAnnouncementSchema>

export const listAnnouncementsQuerySchema = z.object({
  scope: announcementScopeSchema.optional(),
  status: announcementStatusSchema.optional(),
  sessionId: z.string().trim().min(1).max(60).optional(),
  classArmId: z.string().trim().min(1).max(60).optional(),
  authorId: z.string().trim().min(1).max(60).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

export type ListAnnouncementsQuery = z.infer<typeof listAnnouncementsQuerySchema>

export const feedQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

export type FeedQuery = z.infer<typeof feedQuerySchema>
