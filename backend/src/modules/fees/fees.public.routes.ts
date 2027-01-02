import { Router } from 'express'
import { feeRequestRateLimiter, publicRateLimiter } from '../../middleware/rateLimit.js'
import { validateBody } from '../../middleware/validate.js'
import { publicFeeRequestSchema } from './fees.schemas.js'
import * as feesService from './fees.service.js'

export const publicFeesRouter = Router()

publicFeesRouter.get(
  '/sites/:schoolSlug/fees',
  publicRateLimiter,
  async (req, res) => {
    const result = await feesService.getPublicFeesConfig(String(req.params.schoolSlug))
    res.status(200).json(result)
  },
)

publicFeesRouter.post(
  '/sites/:schoolSlug/fees/request',
  feeRequestRateLimiter,
  validateBody(publicFeeRequestSchema),
  async (req, res) => {
    const result = await feesService.requestPublicFeeRrr(
      String(req.params.schoolSlug),
      req.body,
    )
    res.status(200).json(result)
  },
)

publicFeesRouter.get('/fees/slips/:slipToken', publicRateLimiter, async (req, res) => {
  const result = await feesService.getPublicFeeSlip(String(req.params.slipToken))
  res.status(200).json(result)
})

publicFeesRouter.post(
  '/fees/slips/:slipToken/mock-pay',
  publicRateLimiter,
  async (req, res) => {
    const result = await feesService.mockPayPublicFeeSlip(String(req.params.slipToken))
    res.status(200).json(result)
  },
)
