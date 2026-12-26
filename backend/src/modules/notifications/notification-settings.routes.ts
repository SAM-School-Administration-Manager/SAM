import { Router } from 'express'
import { requireAuth, requireMembership, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { updateNotificationSettingsSchema } from './notifications.schemas.js'
import * as notificationsService from './notifications.service.js'

export const notificationSettingsRouter = Router({ mergeParams: true })

notificationSettingsRouter.use(
  requireAuth,
  requireMembership(),
  requireRole('SCHOOL_ADMIN'),
)

notificationSettingsRouter.get('/', async (req, res) => {
  const settings = await notificationsService.getNotificationSettings(req.membership!.schoolId)
  res.status(200).json(settings)
})

notificationSettingsRouter.put(
  '/',
  validateBody(updateNotificationSettingsSchema),
  async (req, res) => {
    const settings = await notificationsService.updateNotificationSettings(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(settings)
  },
)

notificationSettingsRouter.patch(
  '/',
  validateBody(updateNotificationSettingsSchema),
  async (req, res) => {
    const settings = await notificationsService.updateNotificationSettings(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(settings)
  },
)
