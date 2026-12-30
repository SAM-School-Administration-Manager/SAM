import { Router, type Request } from 'express'
import { requireAuth, requireMembership, requireModule, requireRole } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import {
  createAnnouncementSchema,
  feedQuerySchema,
  listAnnouncementsQuerySchema,
  updateAnnouncementSchema,
  type FeedQuery,
  type ListAnnouncementsQuery,
} from './announcements.schemas.js'
import * as announcementsService from './announcements.service.js'

export const announcementsRouter = Router({ mergeParams: true })

announcementsRouter.use(requireAuth, requireMembership(), requireModule('announcements'))

function actorOf(req: Request) {
  return { userId: req.authUser!.id, role: req.membership!.role }
}

announcementsRouter.get('/', requireRole('SCHOOL_ADMIN'), validateQuery(listAnnouncementsQuerySchema), async (req, res) => {
  const result = await announcementsService.listAnnouncements(
    req.membership!.schoolId,
    req.validatedQuery as ListAnnouncementsQuery,
  )
  res.status(200).json(result)
})

announcementsRouter.get('/feed', validateQuery(feedQuerySchema), async (req, res) => {
  const result = await announcementsService.listFeed(
    req.membership!.schoolId,
    actorOf(req),
    req.validatedQuery as FeedQuery,
  )
  res.status(200).json(result)
})

announcementsRouter.get('/mine', async (req, res) => {
  const announcements = await announcementsService.listMyAnnouncements(
    req.membership!.schoolId,
    actorOf(req),
  )
  res.status(200).json({ announcements })
})

announcementsRouter.get('/assigned-classes', async (req, res) => {
  const classes = await announcementsService.listAssignedClasses(
    req.membership!.schoolId,
    actorOf(req),
  )
  res.status(200).json({ classes })
})

announcementsRouter.post(
  '/',
  requireRole('SCHOOL_ADMIN', 'STAFF'),
  validateBody(createAnnouncementSchema),
  async (req, res) => {
    const announcement = await announcementsService.createAnnouncement(
      req.membership!.schoolId,
      actorOf(req),
      req.body,
    )
    res.status(201).json(announcement)
  },
)

announcementsRouter.post('/:announcementId/publish', async (req, res) => {
  const announcement = await announcementsService.publishAnnouncement(
    req.membership!.schoolId,
    actorOf(req),
    String(req.params.announcementId),
  )
  res.status(200).json(announcement)
})

announcementsRouter.post('/:announcementId/unpublish', async (req, res) => {
  const announcement = await announcementsService.unpublishAnnouncement(
    req.membership!.schoolId,
    actorOf(req),
    String(req.params.announcementId),
  )
  res.status(200).json(announcement)
})

announcementsRouter.post('/:announcementId/read', async (req, res) => {
  const result = await announcementsService.markAnnouncementRead(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.announcementId),
  )
  res.status(200).json(result)
})

announcementsRouter.get('/:announcementId/delivery', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  const result = await announcementsService.getAnnouncementDelivery(
    req.membership!.schoolId,
    String(req.params.announcementId),
  )
  res.status(200).json(result)
})

announcementsRouter.get('/:announcementId', async (req, res) => {
  const announcement = await announcementsService.getAnnouncement(
    req.membership!.schoolId,
    actorOf(req),
    String(req.params.announcementId),
  )
  res.status(200).json(announcement)
})

announcementsRouter.patch(
  '/:announcementId',
  requireRole('SCHOOL_ADMIN', 'STAFF'),
  validateBody(updateAnnouncementSchema),
  async (req, res) => {
    const announcement = await announcementsService.updateAnnouncement(
      req.membership!.schoolId,
      actorOf(req),
      String(req.params.announcementId),
      req.body,
    )
    res.status(200).json(announcement)
  },
)

announcementsRouter.delete('/:announcementId', requireRole('SCHOOL_ADMIN', 'STAFF'), async (req, res) => {
  await announcementsService.deleteAnnouncement(
    req.membership!.schoolId,
    actorOf(req),
    String(req.params.announcementId),
  )
  res.status(204).end()
})
