import { z } from 'zod'
import { PASSWORD_RECIPE_FIELDS } from '../../lib/passwordRecipe.js'

export const ADMISSION_STATUSES = [
  'NEW',
  'UNDER_REVIEW',
  'ACCEPTED',
  'REJECTED',
  'WAITLISTED',
] as const

export const admissionStatusSchema = z.enum(ADMISSION_STATUSES)
export type AdmissionStatusInput = z.infer<typeof admissionStatusSchema>

const optionalText = (max: number, label: string) =>
  z.string().trim().max(max, `${label} is too long`).optional()

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address'))

function isValidAnswerValue(value: unknown): boolean {
  const isValidScalar = (item: unknown) =>
    item === null ||
    typeof item === 'boolean' ||
    (typeof item === 'number' && Number.isFinite(item)) ||
    (typeof item === 'string' && item.length <= 500)
  if (isValidScalar(value)) return true
  return Array.isArray(value) && value.length <= 20 && value.every(isValidScalar)
}

export const answersSchema = z
  .record(z.string().trim().min(1).max(50), z.unknown())
  .superRefine((answers, ctx) => {
    if (Object.keys(answers).length > 25) {
      ctx.addIssue({ code: 'custom', message: 'Too many custom answers', path: [] })
      return
    }
    if (!Object.values(answers).every(isValidAnswerValue)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Custom answers must be short text, numbers, booleans or small lists',
        path: [],
      })
      return
    }
    if (Buffer.byteLength(JSON.stringify(answers), 'utf8') > 4000) {
      ctx.addIssue({ code: 'custom', message: 'Custom answers are too large', path: [] })
    }
  })

export const publicAdmissionSchema = z.object({
  schoolSlug: z.string().trim().toLowerCase().max(80).optional(),
  host: z.string().trim().max(255).optional(),
  applicantName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(120, 'Full name is too long'),
  applicantEmail: emailSchema,
  applicantPhone: z
    .string()
    .trim()
    .min(1, 'Phone number is required')
    .max(40, 'Phone number is too long'),
  guardianName: optionalText(120, 'Guardian name'),
  guardianPhone: optionalText(40, 'Guardian phone'),
  dateOfBirth: optionalText(40, 'Date of birth'),
  gender: optionalText(20, 'Gender'),
  address: optionalText(500, 'Address'),
  sessionId: z.string().trim().min(1, 'Session is required').max(100),
  classAppliedId: z.string().trim().min(1).max(100).nullable().optional(),
  answers: answersSchema.optional(),
})

export type PublicAdmissionInput = z.infer<typeof publicAdmissionSchema>

export const admissionListQuerySchema = z.object({
  status: admissionStatusSchema.optional(),
  sessionId: z.string().trim().min(1).max(100).optional(),
  search: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

export type AdmissionListQuery = z.infer<typeof admissionListQuerySchema>

export const updateAdmissionSchema = z
  .object({
    status: admissionStatusSchema.optional(),
    notes: z.string().trim().max(2000, 'Notes are too long').nullable().optional(),
    sessionId: z.string().trim().min(1).max(100).optional(),
    classAppliedId: z.string().trim().min(1).max(100).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
    path: ['status'],
  })

export type UpdateAdmissionInput = z.infer<typeof updateAdmissionSchema>

export const acceptAdmissionSchema = z.object({
  admissionNo: z
    .string()
    .trim()
    .min(2, 'Admission number is too short')
    .max(60, 'Admission number is too long')
    .regex(/^[A-Za-z0-9][A-Za-z0-9\-_/]*$/, 'Use letters, numbers, hyphens, underscores or slashes')
    .optional(),
  classArmId: z.string().trim().min(1).max(100).nullable().optional(),
  initialPassword: z.string().min(8, 'Initial password must be at least 8 characters').max(128).optional(),
  passwordFields: z
    .array(z.enum(PASSWORD_RECIPE_FIELDS))
    .min(1)
    .max(PASSWORD_RECIPE_FIELDS.length)
    .refine((fields) => new Set(fields).size === fields.length, {
      message: 'Password fields must be unique',
    })
    .optional(),
})

export type AcceptAdmissionInput = z.infer<typeof acceptAdmissionSchema>
