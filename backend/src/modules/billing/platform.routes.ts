import { Router } from 'express'
import { requireAuth, requirePlatformAdmin } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import { listPlatformBillingInvoicesQuerySchema } from '../platform/platform.schemas.js'
import {
  compSubscriptionSchema,
  extendTrialSchema,
  markInvoicePaidSchema,
  updatePricingSchema,
} from './billing.schemas.js'
import * as billingService from './billing.service.js'

export const platformRouter = Router()

platformRouter.use(requireAuth, requirePlatformAdmin)

platformRouter.get('/billing/overview', async (_req, res) => {
  const result = await billingService.getPlatformBillingOverview()
  res.status(200).json(result)
})

platformRouter.get(
  '/billing/invoices',
  validateQuery(listPlatformBillingInvoicesQuerySchema),
  async (req, res) => {
    const result = await billingService.listPlatformBillingInvoices(
      req.validatedQuery as {
        status?: 'OPEN' | 'PAID' | 'VOID' | 'UNCOLLECTIBLE'
        schoolId?: string
        page: number
        pageSize: number
      },
    )
    res.status(200).json(result)
  },
)

platformRouter.post(
  '/billing/invoices/:invoiceId/mark-paid',
  validateBody(markInvoicePaidSchema),
  async (req, res) => {
    const result = await billingService.markInvoicePaidManual(
      String(req.params.invoiceId),
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(result)
  },
)

platformRouter.post(
  '/schools/:schoolId/billing/extend-trial',
  validateBody(extendTrialSchema),
  async (req, res) => {
    const result = await billingService.extendTrial(
      String(req.params.schoolId),
      req.authUser!.id,
      req.body.days,
    )
    res.status(200).json(result)
  },
)

platformRouter.post(
  '/schools/:schoolId/billing/comp',
  validateBody(compSubscriptionSchema),
  async (req, res) => {
    const result = await billingService.compSubscription(
      String(req.params.schoolId),
      req.authUser!.id,
      req.body.months ?? 1,
    )
    res.status(200).json(result)
  },
)

platformRouter.patch(
  '/schools/:schoolId/billing/pricing',
  validateBody(updatePricingSchema),
  async (req, res) => {
    const result = await billingService.updatePricing(
      String(req.params.schoolId),
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(result)
  },
)
