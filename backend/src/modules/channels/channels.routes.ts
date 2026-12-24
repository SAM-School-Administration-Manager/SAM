import { Router } from 'express'
import { requireAuth, requireMembership, requireOnboardingComplete } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { routeParam } from '../../lib/route-param.js'
import { addChannelSchema, verifyChannelSchema } from './channels.schemas.js'
import * as channelsService from './channels.service.js'

export const channelsRouter = Router({ mergeParams: true })

const memberOnly = [requireAuth, requireMembership()]

channelsRouter.get('/', ...memberOnly, requireOnboardingComplete, async (req, res) => {
  res.status(200).json(
    await channelsService.listChannels(req.membership!.schoolId, req.authUser!.id),
  )
})

channelsRouter.post('/', ...memberOnly, validateBody(addChannelSchema), async (req, res) => {
  res.status(201).json(
    await channelsService.addChannel(req.membership!.schoolId, req.authUser!.id, req.body),
  )
})

channelsRouter.post(
  '/:channelId/verify',
  ...memberOnly,
  validateBody(verifyChannelSchema),
  async (req, res) => {
    res.status(200).json(
      await channelsService.verifyChannel(
        req.membership!.schoolId,
        req.authUser!.id,
        routeParam(req.params.channelId),
        req.body,
      ),
    )
  },
)

channelsRouter.post('/:channelId/resend', ...memberOnly, async (req, res) => {
  res.status(200).json(
    await channelsService.resendChannelCode(
      req.membership!.schoolId,
      req.authUser!.id,
      routeParam(req.params.channelId),
    ),
  )
})
