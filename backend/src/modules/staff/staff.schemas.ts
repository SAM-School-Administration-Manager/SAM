import { z } from 'zod'

const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'))

export const createInviteSchema = z.object({
  email: emailSchema,
})

export const createAssignmentSchema = z.object({
  classArmId: z.string().trim().min(1, 'Class arm is required'),
  subjectId: z.string().trim().min(1, 'Subject is required'),
})

export type CreateInviteInput = z.infer<typeof createInviteSchema>
export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>
