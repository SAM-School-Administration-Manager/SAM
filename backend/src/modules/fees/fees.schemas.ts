import { z } from 'zod'

const idSchema = z.string().trim().min(1, 'Required')

function optionalQueryId() {
  return z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    idSchema.optional(),
  )
}

const dateSchema = z.union([z.null(), z.coerce.date()])

const feeItemFields = {
  name: z
    .string()
    .trim()
    .min(1, 'Fee item name is required')
    .max(120, 'Fee item name is too long'),
  /** Whole Nigerian Naira (NGN major units). */
  amount: z
    .number()
    .int('Amount must be a whole number of Naira')
    .positive('Amount must be greater than 0')
    .max(1_000_000_000, 'Amount is too large'),
  termId: z.string().trim().min(1).nullable().optional(),
  classArmId: z.string().trim().min(1).nullable().optional(),
  dueDate: dateSchema.optional(),
}

export const createFeeItemSchema = z.object(feeItemFields)

export type CreateFeeItemInput = z.infer<typeof createFeeItemSchema>

export const updateFeeItemSchema = z
  .object({
    name: feeItemFields.name.optional(),
    amount: feeItemFields.amount.optional(),
    termId: feeItemFields.termId,
    classArmId: feeItemFields.classArmId,
    dueDate: feeItemFields.dueDate,
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
    path: ['name'],
  })

export type UpdateFeeItemInput = z.infer<typeof updateFeeItemSchema>

export const generateInvoicesSchema = z.object({
  termId: idSchema,
  classArmId: z.string().trim().min(1).nullable().optional(),
})

export type GenerateInvoicesInput = z.infer<typeof generateInvoicesSchema>

export const invoiceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  termId: optionalQueryId(),
  classArmId: optionalQueryId(),
  status: z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.enum(['UNPAID', 'PARTIAL', 'PAID']).optional(),
  ),
  search: z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.string().trim().max(120).optional(),
  ),
})

export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>

export const invoiceExportQuerySchema = invoiceListQuerySchema.omit({
  page: true,
  pageSize: true,
})

export type InvoiceExportQuery = z.infer<typeof invoiceExportQuerySchema>

export const invoiceSummaryQuerySchema = z.object({
  termId: optionalQueryId(),
  classArmId: optionalQueryId(),
})

export type InvoiceSummaryQuery = z.infer<typeof invoiceSummaryQuerySchema>

export const manualPaymentSchema = z.object({
  amount: z
    .number()
    .int('Amount must be a whole number of Naira')
    .positive('Amount must be greater than 0')
    .max(1_000_000_000, 'Amount is too large'),
  method: z.enum(['CASH', 'TRANSFER']),
  reference: z.string().trim().max(120, 'Reference is too long').optional(),
  note: z.string().trim().max(500, 'Note is too long').optional(),
  paidAt: z.coerce.date().optional(),
})

export type ManualPaymentInput = z.infer<typeof manualPaymentSchema>

export const paystackInitializeSchema = z.object({
  invoiceId: idSchema,
})

export type PaystackInitializeInput = z.infer<typeof paystackInitializeSchema>

export const paystackVerifySchema = z.object({
  reference: z.string().trim().min(1, 'Reference is required').max(200),
})

export type PaystackVerifyInput = z.infer<typeof paystackVerifySchema>
