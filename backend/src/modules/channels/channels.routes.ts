import { Router } from 'express'
import { requireAuthAllowIncomplete } from '../../middleware/auth.js'
import { otpRateLimiter } from '../../middleware/rateLimit.js'
import { validateBody } from '../../middleware/validate.js'
import { addChannelSchema, verifyChannelSchema } from './channels.schemas.js'
import * as channelsService from './channels.service.js'

export const channelsRouter = Router()

channelsRouter.use(requireAuthAllowIncomplete)

channelsRouter.get('/', async (req, res) => {
  const channels = await channelsService.listMyChannels(req.authUser!.id)
  res.status(200).json({ channels })
})

channelsRouter.post('/', otpRateLimiter, validateBody(addChannelSchema), async (req, res) => {
  const result = await channelsService.addChannel(req.authUser!.id, req.body)
  res.status(201).json(result)
})

channelsRouter.post('/:channelId/send-otp', otpRateLimiter, async (req, res) => {
  const result = await channelsService.resendChannelOtp(req.authUser!.id, String(req.params.channelId))
  res.status(200).json(result)
})

channelsRouter.delete('/:channelId', async (req, res) => {
  const result = await channelsService.removeChannel(
    req.authUser!.id,
    String(req.params.channelId),
  )
  res.status(200).json(result)
})

channelsRouter.post(
  '/:channelId/verify',
  otpRateLimiter,
  validateBody(verifyChannelSchema),
  async (req, res) => {
    const channel = await channelsService.verifyChannel(
      req.authUser!.id,
      String(req.params.channelId),
      req.body,
    )
    res.status(200).json(channel)
  },
)
