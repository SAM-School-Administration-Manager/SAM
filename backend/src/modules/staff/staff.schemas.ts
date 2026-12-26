import { z } from 'zod'
import { passwordSchema } from '../auth/auth.schemas.js'

const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'))

export const createInviteSchema = z.object({
  email: emailSchema,
  expiresInDays: z.coerce.number().int().min(1).max(30).optional().default(7),
})

export type CreateInviteInput = z.infer<typeof createInviteSchema>

export const acceptInviteSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name is too long'),
  password: passwordSchema,
})

export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>

export const inviteTokenParamSchema = z.object({
  token: z.string().trim().min(10, 'Invite token is invalid').max(200),
})

export const createAssignmentSchema = z.object({
  staffUserId: z.string().trim().min(1, 'Staff member is required'),
  classArmId: z.string().trim().min(1, 'Class is required'),
  subjectId: z.string().trim().min(1, 'Subject is required'),
})

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>

export const updateStaffSchema = z
  .object({
    phone: z.string().trim().max(40).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
    path: ['phone'],
  })

export type UpdateStaffInput = z.infer<typeof updateStaffSchema>

export const updateStaffStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
})

export type UpdateStaffStatusInput = z.infer<typeof updateStaffStatusSchema>
