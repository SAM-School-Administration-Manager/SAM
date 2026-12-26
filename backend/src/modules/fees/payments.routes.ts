import { Router } from 'express'
import { requireAuth } from '../../middleware/auth.js'
import { billingRateLimiter } from '../../middleware/rateLimit.js'
import { validateBody } from '../../middleware/validate.js'
import { paystackInitializeSchema, paystackVerifySchema } from './fees.schemas.js'
import * as paymentsService from './payments.service.js'
import {
  billingInitializeSchema,
  billingVerifySchema,
} from '../billing/billing.schemas.js'
import * as billingService from '../billing/billing.service.js'

export const paymentsRouter = Router()

paymentsRouter.use(requireAuth)

paymentsRouter.post(
  '/paystack/initialize',
  billingRateLimiter,
  validateBody(paystackInitializeSchema),
  async (req, res) => {
    const result = await paymentsService.initializePaystackPayment(
      { userId: req.authUser!.id },
      req.body.invoiceId,
    )
    res.status(200).json(result)
  },
)

paymentsRouter.post(
  '/paystack/verify',
  validateBody(paystackVerifySchema),
  async (req, res) => {
    const result = await paymentsService.verifyPaystackPayment(
      { userId: req.authUser!.id },
      req.body.reference,
    )
    res.status(200).json(result)
  },
)

paymentsRouter.post(
  '/billing/initialize',
  billingRateLimiter,
  validateBody(billingInitializeSchema),
  async (req, res) => {
    const result = await billingService.initializeBillingPayment(
      req.authUser!.id,
      req.body.invoiceId,
    )
    res.status(200).json(result)
  },
)

paymentsRouter.post(
  '/billing/verify',
  validateBody(billingVerifySchema),
  async (req, res) => {
    const result = await billingService.verifyBillingPayment(
      req.authUser!.id,
      req.body.reference,
    )
    res.status(200).json(result)
  },
)
