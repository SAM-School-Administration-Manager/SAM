import { Router } from 'express'
import { publicRateLimiter } from '../../middleware/rateLimit.js'
import { validateQuery } from '../../middleware/validate.js'
import {
  publicAnnouncementsQuerySchema,
  publicSchoolQuerySchema,
  type PublicAnnouncementsQuery,
  type PublicSchoolQuery,
} from './site.schemas.js'
import * as siteService from './site.service.js'

export const publicRouter = Router()

publicRouter.use(publicRateLimiter)

publicRouter.get('/school', validateQuery(publicSchoolQuerySchema), async (req, res) => {
  const query = req.validatedQuery as PublicSchoolQuery
  const host = query.host ?? req.headers.host
  const result = await siteService.getPublicSchoolProfile(host)
  res.status(200).json(result)
})

publicRouter.get('/sites/:schoolSlug/pages/:pageSlug', async (req, res) => {
  const result = await siteService.getPublicPage(
    String(req.params.schoolSlug),
    String(req.params.pageSlug),
  )
  res.status(200).json(result)
})

publicRouter.get(
  '/sites/:schoolSlug/announcements',
  validateQuery(publicAnnouncementsQuerySchema),
  async (req, res) => {
    const query = req.validatedQuery as PublicAnnouncementsQuery
    const result = await siteService.listPublicAnnouncements(
      String(req.params.schoolSlug),
      query.limit,
    )
    res.status(200).json(result)
  },
)
