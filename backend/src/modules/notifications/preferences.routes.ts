import { Router } from 'express'
import { requireAuth } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { updateNotificationPreferencesSchema } from './notifications.schemas.js'
import * as preferencesService from './preferences.service.js'

export const notificationPreferencesRouter = Router()

notificationPreferencesRouter.use(requireAuth)

notificationPreferencesRouter.get('/', async (req, res) => {
  const result = await preferencesService.getNotificationPreferences(req.authUser!.id)
  res.status(200).json(result)
})

notificationPreferencesRouter.put(
  '/',
  validateBody(updateNotificationPreferencesSchema),
  async (req, res) => {
    const result = await preferencesService.updateNotificationPreferences(
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(result)
  },
)
