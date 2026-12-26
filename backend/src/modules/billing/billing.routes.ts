import { Router } from 'express'
import { requireAuth, requireMembership, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import {
  changePlanSchema,
  createBillingInvoiceSchema,
  updateSubscriptionSchema,
} from './billing.schemas.js'
import * as billingService from './billing.service.js'

export const billingRouter = Router({ mergeParams: true })

billingRouter.use(requireAuth, requireMembership(), requireRole('SCHOOL_ADMIN'))

billingRouter.get('/', async (req, res) => {
  const summary = await billingService.getBillingSummary(req.membership!.schoolId)
  res.status(200).json(summary)
})

billingRouter.post('/invoices', validateBody(createBillingInvoiceSchema), async (req, res) => {
  const result = await billingService.createRenewalInvoice(
    req.membership!.schoolId,
    req.authUser!.id,
    req.body,
  )
  res.status(201).json(result)
})

billingRouter.post('/change-plan', validateBody(changePlanSchema), async (req, res) => {
  const result = await billingService.changePlan(
    req.membership!.schoolId,
    req.authUser!.id,
    req.body.planCode,
  )
  res.status(200).json(result)
})

billingRouter.patch('/subscription', validateBody(updateSubscriptionSchema), async (req, res) => {
  const result = await billingService.updateSubscription(
    req.membership!.schoolId,
    req.authUser!.id,
    req.body,
  )
  res.status(200).json(result)
})
