import { Router } from 'express'
import { validateBody } from '../../middleware/validate.js'
import { acceptInviteSchema } from '../staff/staff.schemas.js'
import * as staffService from '../staff/staff.service.js'

export const invitesRouter = Router()

invitesRouter.get('/:token', async (req, res) => {
  const invite = await staffService.getInvitePreview(String(req.params.token))
  res.status(200).json({ invite })
})

invitesRouter.post('/:token/accept', validateBody(acceptInviteSchema), async (req, res) => {
  const result = await staffService.acceptInvite(String(req.params.token), req.body)
  res.status(200).json(result)
})
