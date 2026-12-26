import { z } from 'zod'

const idSchema = z.string().trim().min(1, 'Required')

export const createBillingInvoiceSchema = z.object({
  planCode: z.string().trim().min(1).optional(),
  billingCycle: z.enum(['TERM', 'ANNUAL']).optional(),
})

export type CreateBillingInvoiceInput = z.infer<typeof createBillingInvoiceSchema>

export const changePlanSchema = z.object({
  planCode: z.string().trim().min(1, 'Plan is required').max(60),
})

export type ChangePlanInput = z.infer<typeof changePlanSchema>

export const updateSubscriptionSchema = z
  .object({
    cancelAtPeriodEnd: z.boolean().optional(),
  })
  .refine((data) => data.cancelAtPeriodEnd !== undefined, {
    message: 'Provide cancelAtPeriodEnd',
    path: ['cancelAtPeriodEnd'],
  })

export type UpdateSubscriptionInput = z.infer<typeof updateSubscriptionSchema>

export const markInvoicePaidSchema = z.object({
  amount: z
    .number()
    .int('Amount must be a whole number of Naira')
    .positive('Amount must be greater than 0')
    .max(1_000_000_000, 'Amount is too large')
    .optional(),
  reference: z.string().trim().min(1).max(120, 'Reference is too long').optional(),
  note: z.string().trim().max(500, 'Note is too long').optional(),
})

export type MarkInvoicePaidInput = z.infer<typeof markInvoicePaidSchema>

export const extendTrialSchema = z.object({
  days: z.number().int().min(1, 'Days must be at least 1').max(365, 'Days is too large'),
})

export type ExtendTrialInput = z.infer<typeof extendTrialSchema>

export const compSubscriptionSchema = z.object({
  months: z
    .number()
    .int()
    .min(1, 'Months must be at least 1')
    .max(120, 'Months is too large')
    .optional(),
})

export type CompSubscriptionInput = z.infer<typeof compSubscriptionSchema>

export const updatePricingSchema = z
  .object({
    discountPercent: z
      .number()
      .int('Discount must be a whole number')
      .min(0, 'Discount cannot be negative')
      .max(100, 'Discount cannot exceed 100%')
      .optional(),
    customPricePerTerm: z
      .number()
      .int('Custom price must be a whole number of Naira')
      .min(0, 'Custom price cannot be negative')
      .max(1_000_000_000, 'Custom price is too large')
      .nullable()
      .optional(),
    notes: z.string().trim().max(500, 'Notes are too long').nullable().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
    path: ['discountPercent'],
  })

export type UpdatePricingInput = z.infer<typeof updatePricingSchema>

export const billingInitializeSchema = z.object({
  invoiceId: idSchema,
})

export type BillingInitializeInput = z.infer<typeof billingInitializeSchema>

export const billingVerifySchema = z.object({
  reference: z.string().trim().min(1, 'Reference is required').max(200),
})

export type BillingVerifyInput = z.infer<typeof billingVerifySchema>
