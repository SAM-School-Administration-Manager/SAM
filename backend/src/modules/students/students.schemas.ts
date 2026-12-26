import { z } from 'zod'
import { PASSWORD_RECIPE_FIELDS } from '../../lib/passwordRecipe.js'

export const passwordFieldsSchema = z
  .array(z.enum(PASSWORD_RECIPE_FIELDS))
  .min(1, 'Choose at least one field for the initial password')
  .max(PASSWORD_RECIPE_FIELDS.length)
  .refine((fields) => new Set(fields).size === fields.length, {
    message: 'Password fields must be unique',
  })

export type PasswordFieldsInput = z.infer<typeof passwordFieldsSchema>

export const importRowSchema = z.object({
  rowNumber: z.number().int().positive().optional(),
  admissionNo: z.string().trim().max(60, 'Admission number is too long'),
  fullName: z.string().trim().max(120, 'Full name is too long'),
  className: z.string().trim().max(80, 'Class is too long'),
  phone: z.string().trim().max(40).optional().default(''),
  gender: z.string().trim().max(20).optional().default(''),
  dateOfBirth: z.string().trim().max(40).optional().default(''),
  guardianName: z.string().trim().max(120).optional().default(''),
  guardianPhone: z.string().trim().max(40).optional().default(''),
})

export type ImportRowInput = z.infer<typeof importRowSchema>

export const commitImportSchema = z.object({
  fileName: z.string().trim().max(255).optional(),
  passwordFields: passwordFieldsSchema,
  rows: z.array(importRowSchema).min(1, 'Add at least one student row').max(2000),
})

export type CommitImportInput = z.infer<typeof commitImportSchema>

export const studentListQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  classArmId: z.string().trim().min(1).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
})

export type StudentListQuery = z.infer<typeof studentListQuerySchema>

const optionalString = (max: number, label: string) =>
  z.string().trim().max(max, `${label} is too long`).optional()

export const createStudentSchema = z.object({
  admissionNo: z
    .string()
    .trim()
    .min(1, 'Admission number is required')
    .max(60, 'Admission number is too long'),
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(120, 'Full name is too long'),
  classArmId: z.string().trim().min(1).nullable().optional(),
  phone: optionalString(40, 'Phone number'),
  gender: optionalString(20, 'Gender'),
  dateOfBirth: optionalString(40, 'Date of birth'),
  guardianName: optionalString(120, 'Guardian name'),
  guardianPhone: optionalString(40, 'Guardian phone'),
  passwordFields: passwordFieldsSchema,
})

export type CreateStudentInput = z.infer<typeof createStudentSchema>

export const updateStudentSchema = z
  .object({
    admissionNo: z
      .string()
      .trim()
      .min(1, 'Admission number is required')
      .max(60, 'Admission number is too long')
      .optional(),
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(120, 'Full name is too long')
      .optional(),
    classArmId: z.string().trim().min(1).nullable().optional(),
    phone: optionalString(40, 'Phone number'),
    gender: optionalString(20, 'Gender'),
    dateOfBirth: optionalString(40, 'Date of birth'),
    guardianName: optionalString(120, 'Guardian name'),
    guardianPhone: optionalString(40, 'Guardian phone'),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
    path: ['fullName'],
  })

export type UpdateStudentInput = z.infer<typeof updateStudentSchema>

export const updateStudentStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE']),
})

export type UpdateStudentStatusInput = z.infer<typeof updateStudentStatusSchema>

export const credentialsQuerySchema = z.object({
  jobId: z.string().trim().min(1).optional(),
})

export type CredentialsQuery = z.infer<typeof credentialsQuerySchema>
