import { z } from 'zod'

const idSchema = z.string().trim().min(1, 'Required')

const nullableDateSchema = z.union([z.null(), z.coerce.date()])

export const gradeBandSchema = z.object({
  min: z.number().int().min(0, 'Minimum must be 0 or more').max(100, 'Minimum must be 100 or less'),
  max: z.number().int().min(0, 'Maximum must be 0 or more').max(100, 'Maximum must be 100 or less'),
  letter: z.string().trim().min(1, 'Grade letter is required').max(10, 'Grade letter is too long'),
  remark: z.string().trim().max(120, 'Remark is too long').optional(),
})

export const putGradingSchema = z.object({
  name: z.string().trim().max(80, 'Name is too long').optional(),
  bands: z.array(gradeBandSchema).min(1, 'Add at least one grade band').max(30, 'Too many grade bands'),
})

export type PutGradingInput = z.infer<typeof putGradingSchema>

export const componentInputSchema = z.object({
  name: z.string().trim().min(1, 'Component name is required').max(80, 'Name is too long'),
  maxScore: z
    .number()
    .int('Max score must be a whole number')
    .positive('Max score must be greater than 0')
    .max(1000, 'Max score is too large'),
  order: z.number().int().min(0).optional(),
})

export const putComponentsSchema = z.object({
  components: z
    .array(componentInputSchema)
    .min(1, 'Add at least one assessment component')
    .max(30, 'Too many assessment components'),
})

export type PutComponentsInput = z.infer<typeof putComponentsSchema>

export const gridQuerySchema = z.object({
  classArmId: idSchema,
  subjectId: idSchema,
  termId: idSchema,
})

export type GridQuery = z.infer<typeof gridQuerySchema>

const scoreEntrySchema = z.object({
  studentId: idSchema,
  componentId: idSchema,
  value: z.union([z.number().finite('Score must be a finite number'), z.null()]),
})

export const saveScoresSchema = z.object({
  classArmId: idSchema,
  subjectId: idSchema,
  termId: idSchema,
  scores: z.array(scoreEntrySchema).min(1, 'Provide at least one score').max(5000),
})

export type SaveScoresInput = z.infer<typeof saveScoresSchema>

export const classTermSchema = z.object({
  classArmId: idSchema,
  termId: idSchema,
})

export type ClassTermInput = z.infer<typeof classTermSchema>

export const broadsheetQuerySchema = z.object({
  classArmId: idSchema,
  termId: idSchema,
})

export type BroadsheetQuery = z.infer<typeof broadsheetQuerySchema>

export const reportCardQuerySchema = z.object({
  termId: idSchema,
})

export type ReportCardQuery = z.infer<typeof reportCardQuerySchema>

export const updateSummaryMetaSchema = z
  .object({
    attendancePresent: z.number().int().min(0).nullable().optional(),
    attendanceTotal: z.number().int().min(0).nullable().optional(),
    classTeacherRemark: z.string().trim().max(2000).nullable().optional(),
    principalRemark: z.string().trim().max(2000).nullable().optional(),
    nextTermStartsAt: nullableDateSchema.optional(),
  })
  .refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    'Provide at least one report card field to update',
  )

export type UpdateSummaryMetaInput = z.infer<typeof updateSummaryMetaSchema>
