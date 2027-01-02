import { z } from 'zod'

const idSchema = z.string().trim().min(1, 'Required')

function optionalQueryId() {
  return z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    idSchema.optional(),
  )
}

function optionalQueryString(max: number) {
  return z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.string().trim().max(max).optional(),
  )
}

const amountSchema = z
  .number()
  .int('Amount must be a whole number of Naira')
  .positive('Amount must be greater than 0')
  .max(1_000_000_000, 'Amount is too large')

export const createFeeScheduleSchema = z.object({
  termId: idSchema,
  classArmId: idSchema,
  amount: amountSchema,
})

export type CreateFeeScheduleInput = z.infer<typeof createFeeScheduleSchema>

export const updateFeeScheduleSchema = z
  .object({
    amount: amountSchema.optional(),
  })
  .refine((data) => data.amount !== undefined, {
    message: 'Provide the amount to update',
    path: ['amount'],
  })

export type UpdateFeeScheduleInput = z.infer<typeof updateFeeScheduleSchema>

export const feeScheduleListQuerySchema = z.object({
  sessionId: optionalQueryId(),
  termId: optionalQueryId(),
  classArmId: optionalQueryId(),
  status: z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.enum(['DRAFT', 'PUBLISHED']).optional(),
  ),
})

export type FeeScheduleListQuery = z.infer<typeof feeScheduleListQuerySchema>

const optionalCredential = (max: number) =>
  z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim() === '' ? undefined : value,
    z.string().trim().max(max).optional(),
  )

export const remitaSettingsSchema = z.object({
  mode: z.enum(['MOCK', 'LIVE']),
  merchantId: optionalCredential(120),
  serviceTypeId: optionalCredential(120),
  apiKey: optionalCredential(500),
})

export type RemitaSettingsInput = z.infer<typeof remitaSettingsSchema>

export const platformFeeScheduleOverrideSchema = z.object({
  amount: amountSchema,
  reason: z
    .string()
    .trim()
    .min(2, 'Provide a reason for this correction')
    .max(500, 'Reason is too long'),
})

export type PlatformFeeScheduleOverrideInput = z.infer<
  typeof platformFeeScheduleOverrideSchema
>

export const publicFeeRequestSchema = z.object({
  sessionId: idSchema,
  termId: idSchema,
  admissionNo: z
    .string()
    .trim()
    .min(1, 'Admission number is required')
    .max(60, 'Admission number is too long'),
})

export type PublicFeeRequestInput = z.infer<typeof publicFeeRequestSchema>

export const studentFeeListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sessionId: optionalQueryId(),
  termId: optionalQueryId(),
  classArmId: optionalQueryId(),
  status: z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.enum(['PAID', 'UNPAID']).optional(),
  ),
  search: optionalQueryString(120),
})

export type StudentFeeListQuery = z.infer<typeof studentFeeListQuerySchema>

export const feesSummaryQuerySchema = z.object({
  sessionId: optionalQueryId(),
  termId: optionalQueryId(),
  classArmId: optionalQueryId(),
})

export type FeesSummaryQuery = z.infer<typeof feesSummaryQuerySchema>

export const paymentsListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sessionId: optionalQueryId(),
  termId: optionalQueryId(),
  search: optionalQueryString(120),
})

export type PaymentsListQuery = z.infer<typeof paymentsListQuerySchema>
