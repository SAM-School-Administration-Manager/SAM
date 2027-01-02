import { z } from 'zod'

const nameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(80, 'Name must be at most 80 characters')

const dateSchema = z.coerce.date()

function validDateRange(data: { startsAt?: Date | null; endsAt?: Date | null }): boolean {
  return !data.startsAt || !data.endsAt || data.startsAt <= data.endsAt
}

const dateRangeRefine = {
  message: 'End date must be on or after the start date',
  path: ['endsAt'],
}

export const sessionTypeSchema = z.enum(['MAIN', 'LESSON'])

const createSessionFields = {
  name: nameSchema,
  type: sessionTypeSchema.optional().default('MAIN'),
  feesEnabled: z.boolean().optional().default(true),
  startsAt: dateSchema.optional(),
  endsAt: dateSchema.optional(),
}

export const createSessionSchema = z
  .object(createSessionFields)
  .refine(validDateRange, dateRangeRefine)

export const updateSessionSchema = z
  .object({
    name: nameSchema.optional(),
    type: sessionTypeSchema.optional(),
    startsAt: dateSchema.optional(),
    endsAt: dateSchema.optional(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
    path: ['name'],
  })
  .refine(validDateRange, dateRangeRefine)

export type CreateSessionInput = z.infer<typeof createSessionSchema>
export type UpdateSessionInput = z.infer<typeof updateSessionSchema>

const termFields = {
  sessionId: z.string().trim().min(1, 'Session is required'),
  name: nameSchema,
  startsAt: dateSchema.optional(),
  endsAt: dateSchema.optional(),
  isCurrent: z.boolean().optional(),
}

export const createTermSchema = z.object(termFields).refine(validDateRange, dateRangeRefine)

export const updateTermSchema = z
  .object(termFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
    path: ['name'],
  })
  .refine(validDateRange, dateRangeRefine)

export type CreateTermInput = z.infer<typeof createTermSchema>
export type UpdateTermInput = z.infer<typeof updateTermSchema>

const createClassFields = {
  sessionId: z.string().trim().min(1, 'Session is required'),
  level: nameSchema,
  arm: z.string().trim().max(20, 'Arm must be at most 20 characters').optional(),
}

export const createClassSchema = z.object(createClassFields)

export const updateClassSchema = z
  .object({
    level: nameSchema.optional(),
    arm: z.string().trim().max(20, 'Arm must be at most 20 characters').optional(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
    path: ['level'],
  })

export type CreateClassInput = z.infer<typeof createClassSchema>
export type UpdateClassInput = z.infer<typeof updateClassSchema>

const createSubjectFields = {
  sessionId: z.string().trim().min(1, 'Session is required'),
  name: nameSchema,
  code: z.string().trim().max(20, 'Code must be at most 20 characters').optional(),
}

export const createSubjectSchema = z.object(createSubjectFields)

export const updateSubjectSchema = z
  .object({
    name: nameSchema.optional(),
    code: z.string().trim().max(20, 'Code must be at most 20 characters').optional(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
    path: ['name'],
  })

export type CreateSubjectInput = z.infer<typeof createSubjectSchema>
export type UpdateSubjectInput = z.infer<typeof updateSubjectSchema>
