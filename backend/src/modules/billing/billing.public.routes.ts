import { Router } from 'express'
import { publicRateLimiter } from '../../middleware/rateLimit.js'
import * as billingService from './billing.service.js'

export const publicBillingRouter = Router()

publicBillingRouter.get('/plans', publicRateLimiter, async (_req, res) => {
  const result = await billingService.getPublicPlans()
  res.status(200).json(result)
})
