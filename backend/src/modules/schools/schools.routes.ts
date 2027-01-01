import { Router } from 'express'
import { getSchoolModulesOverview } from '../../lib/schoolModules.js'
import { requireAuth, requireMembership, requireRole } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import {
  slugAvailabilityQuerySchema,
  updateSchoolSchema,
  type SlugAvailabilityQuery,
} from './schools.schemas.js'
import * as schoolsService from './schools.service.js'
import * as schoolExportService from './schoolExport.service.js'

export const schoolsRouter = Router()

schoolsRouter.get('/slug-available', validateQuery(slugAvailabilityQuerySchema), async (req, res) => {
  const { slug } = req.validatedQuery as SlugAvailabilityQuery
  const result = await schoolsService.getSlugAvailability(slug)
  res.status(200).json(result)
})

schoolsRouter.get(
  '/:schoolId/export',
  requireAuth,
  requireMembership(),
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const { payload, fileName } = await schoolExportService.exportSchoolData(
      req.membership!.schoolId,
      req.authUser!.id,
    )
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
    res.status(200).send(JSON.stringify(payload, null, 2))
  },
)

schoolsRouter.get(
  '/:schoolId/modules',
  requireAuth,
  requireMembership(),
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const overview = await getSchoolModulesOverview(req.membership!.schoolId)
    res.status(200).json(overview)
  },
)

schoolsRouter.get('/:schoolId', requireAuth, requireMembership(), async (req, res) => {
  const school = await schoolsService.getSchool(req.membership!.schoolId)
  res.status(200).json(school)
})

schoolsRouter.patch(
  '/:schoolId',
  requireAuth,
  requireMembership(),
  requireRole('SCHOOL_ADMIN'),
  validateBody(updateSchoolSchema),
  async (req, res) => {
    const school = await schoolsService.updateSchool(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(school)
  },
)
