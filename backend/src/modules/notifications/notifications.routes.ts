import { Router } from 'express'
import { requireAuth, requireMembership } from '../../middleware/auth.js'
import { validateQuery } from '../../middleware/validate.js'
import {
  listNotificationsQuerySchema,
  type ListNotificationsQuery,
} from './notifications.schemas.js'
import * as notificationsService from './notifications.service.js'

export const notificationsRouter = Router({ mergeParams: true })

notificationsRouter.use(requireAuth, requireMembership())

notificationsRouter.get(
  '/',
  validateQuery(listNotificationsQuerySchema),
  async (req, res) => {
    const result = await notificationsService.listNotifications(
      req.membership!.schoolId,
      req.authUser!.id,
      req.validatedQuery as ListNotificationsQuery,
    )
    res.status(200).json(result)
  },
)

notificationsRouter.get('/unread-count', async (req, res) => {
  const result = await notificationsService.getUnreadNotificationCount(
    req.membership!.schoolId,
    req.authUser!.id,
  )
  res.status(200).json(result)
})

notificationsRouter.post('/read-all', async (req, res) => {
  const result = await notificationsService.markAllNotificationsRead(
    req.membership!.schoolId,
    req.authUser!.id,
  )
  res.status(200).json(result)
})

notificationsRouter.post('/:notificationId/read', async (req, res) => {
  const result = await notificationsService.markNotificationRead(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.notificationId),
  )
  res.status(200).json(result)
})
