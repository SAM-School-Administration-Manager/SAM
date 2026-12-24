import { z } from 'zod'

const dateSchema = z.preprocess(
  (value) => (value === '' || value === null ? undefined : value),
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)), 'Enter a valid date')
    .transform((value) => new Date(`${value}T00:00:00.000Z`))
    .optional(),
)

const nameSchema = z.string().trim().min(1, 'Name is required').max(80, 'Name is too long')

export const createSessionSchema = z
  .object({
    name: nameSchema,
    startDate: dateSchema,
    endDate: dateSchema,
  })
  .refine(
    (data) => !data.startDate || !data.endDate || data.startDate <= data.endDate,
    { message: 'End date must be on or after the start date', path: ['endDate'] },
  )

export const updateSessionSchema = z
  .object({
    name: nameSchema.optional(),
    startDate: dateSchema,
    endDate: dateSchema,
  })
  .refine(
    (data) => data.name !== undefined || data.startDate !== undefined || data.endDate !== undefined,
    { message: 'Provide a name or dates to update', path: ['name'] },
  )

export const createTermSchema = z
  .object({
    sessionId: z.string().trim().min(1, 'Session is required'),
    name: nameSchema,
    startDate: dateSchema,
    endDate: dateSchema,
    isCurrent: z.boolean().optional(),
  })
  .refine(
    (data) => !data.startDate || !data.endDate || data.startDate <= data.endDate,
    { message: 'End date must be on or after the start date', path: ['endDate'] },
  )

export const updateTermSchema = z
  .object({
    sessionId: z.string().trim().min(1).optional(),
    name: nameSchema.optional(),
    startDate: dateSchema,
    endDate: dateSchema,
    isCurrent: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.sessionId !== undefined ||
      data.name !== undefined ||
      data.startDate !== undefined ||
      data.endDate !== undefined ||
      data.isCurrent !== undefined,
    { message: 'Provide fields to update', path: ['name'] },
  )

export const createClassArmSchema = z.object({
  level: z.string().trim().min(1, 'Level is required').max(40, 'Level is too long'),
  arm: z.string().trim().min(1, 'Arm is required').max(40, 'Arm is too long'),
})

export const updateClassArmSchema = z
  .object({
    level: z.string().trim().min(1, 'Level is required').max(40, 'Level is too long').optional(),
    arm: z.string().trim().min(1, 'Arm is required').max(40, 'Arm is too long').optional(),
  })
  .refine((data) => data.level !== undefined || data.arm !== undefined, {
    message: 'Provide a level or arm to update',
    path: ['arm'],
  })

export const createSubjectSchema = z.object({
  name: z.string().trim().min(1, 'Subject name is required').max(80, 'Subject name is too long'),
  code: z
    .string()
    .trim()
    .max(20, 'Subject code is too long')
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
})

export const updateSubjectSchema = z
  .object({
    name: z.string().trim().min(1, 'Subject name is required').max(80).optional(),
    code: z
      .string()
      .trim()
      .max(20, 'Subject code is too long')
      .optional()
      .transform((value) => (value === '' ? undefined : value)),
  })
  .refine((data) => data.name !== undefined || data.code !== undefined, {
    message: 'Provide a name or code to update',
    path: ['name'],
  })

export const addClassSubjectSchema = z.object({
  subjectId: z.string().trim().min(1, 'Subject is required'),
})

export type CreateSessionInput = z.infer<typeof createSessionSchema>
export type UpdateSessionInput = z.infer<typeof updateSessionSchema>
export type CreateTermInput = z.infer<typeof createTermSchema>
export type UpdateTermInput = z.infer<typeof updateTermSchema>
export type CreateClassArmInput = z.infer<typeof createClassArmSchema>
export type UpdateClassArmInput = z.infer<typeof updateClassArmSchema>
export type CreateSubjectInput = z.infer<typeof createSubjectSchema>
export type UpdateSubjectInput = z.infer<typeof updateSubjectSchema>
