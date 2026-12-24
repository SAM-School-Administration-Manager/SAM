import { z } from 'zod'
import { normalizePhone } from '../../lib/phone.js'

const phoneSchema = z
  .string()
  .trim()
  .min(1, 'Phone number is required')
  .max(30, 'Phone number is too long')
  .refine((value) => normalizePhone(value) !== null, 'Enter a valid phone number')

const optionalPhoneSchema = z.preprocess(
  (value) => (value === '' || value === null ? undefined : value),
  phoneSchema.optional(),
)

const emailSchema = z.string().trim().toLowerCase().pipe(z.email())

const optionalEmailSchema = z.preprocess(
  (value) => (value === '' || value === null ? undefined : value),
  emailSchema.optional(),
)

const nullableEmailSchema = z.preprocess(
  (value) => (value === '' ? null : value),
  emailSchema.nullable().optional(),
)

const optionalGenderSchema = z.preprocess(
  (value) => (value === '' || value === null ? undefined : value),
  z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
)

const nullableGenderSchema = z.preprocess(
  (value) => (value === '' ? null : value),
  z.enum(['MALE', 'FEMALE', 'OTHER']).nullable().optional(),
)

const optionalDateSchema = z.preprocess(
  (value) => (value === '' || value === null ? undefined : value),
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)), 'Enter a valid date')
    .transform((value) => new Date(`${value}T00:00:00.000Z`))
    .optional(),
)

const nullableDateSchema = z.preprocess(
  (value) => (value === '' ? null : value),
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)), 'Enter a valid date')
    .transform((value) => new Date(`${value}T00:00:00.000Z`))
    .nullable()
    .optional(),
)

const optionalText = (max: number, message: string) =>
  z.preprocess(
    (value) => (value === '' || value === null ? undefined : value),
    z.string().trim().max(max, message).optional(),
  )

const nullableText = (max: number, message: string) =>
  z.preprocess(
    (value) => (value === '' ? null : value),
    z.string().trim().max(max, message).nullable().optional(),
  )

const nullablePhoneSchema = z.preprocess(
  (value) => (value === '' ? null : value),
  phoneSchema.nullable().optional(),
)

export const createStudentSchema = z.object({
  name: z.string().trim().min(2, 'Student name must be at least 2 characters').max(100, 'Student name is too long'),
  admissionNo: z.string().trim().min(1, 'Admission number is required').max(40, 'Admission number is too long'),
  classArmId: z.string().trim().min(1, 'Class arm is required'),
  phone: phoneSchema,
  gender: optionalGenderSchema,
  dob: optionalDateSchema,
  guardianName: optionalText(100, 'Guardian name is too long'),
  guardianPhone: optionalPhoneSchema,
  guardianEmail: optionalEmailSchema,
  email: optionalEmailSchema,
})

export const updateStudentSchema = z
  .object({
    name: z.string().trim().min(2, 'Student name must be at least 2 characters').max(100).optional(),
    admissionNo: z.string().trim().min(1, 'Admission number is required').max(40).optional(),
    classArmId: z.string().trim().min(1, 'Class arm is required').optional(),
    phone: phoneSchema.optional(),
    gender: nullableGenderSchema,
    dob: nullableDateSchema,
    guardianName: nullableText(100, 'Guardian name is too long'),
    guardianPhone: nullablePhoneSchema,
    guardianEmail: nullableEmailSchema,
    email: nullableEmailSchema,
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
    path: ['name'],
  })

export const studentStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE']),
})

export const studentListQuerySchema = z.object({
  classArmId: z.string().trim().min(1).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  search: z.string().trim().max(100).optional(),
})

export const credentialQuerySchema = z.object({
  classArmId: z.string().trim().min(1).optional(),
})

export type CreateStudentInput = z.infer<typeof createStudentSchema>
export type UpdateStudentInput = z.infer<typeof updateStudentSchema>
export type StudentListQuery = z.infer<typeof studentListQuerySchema>
export type CredentialQuery = z.infer<typeof credentialQuerySchema>
