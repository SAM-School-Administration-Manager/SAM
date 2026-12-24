import { Router } from 'express'
import {
  requireAuth,
  requireMembership,
  requireOnboardingComplete,
  requireRole,
} from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import {
  slugAvailabilityQuerySchema,
  updateSchoolSchema,
  type SlugAvailabilityQuery,
} from './schools.schemas.js'
import * as schoolsService from './schools.service.js'
import { academicsRouter } from '../academics/academics.routes.js'
import { studentsRouter } from '../students/students.routes.js'
import { staffRouter } from '../staff/staff.routes.js'
import { channelsRouter } from '../channels/channels.routes.js'

export const schoolsRouter = Router()

schoolsRouter.get('/slug-available', validateQuery(slugAvailabilityQuerySchema), async (req, res) => {
  const { slug } = req.validatedQuery as SlugAvailabilityQuery
  const result = await schoolsService.getSlugAvailability(slug)
  res.status(200).json(result)
})

schoolsRouter.get('/:schoolId', requireAuth, requireMembership(), requireOnboardingComplete, async (req, res) => {
  const school = await schoolsService.getSchool(req.membership!.schoolId)
  res.status(200).json(school)
})

schoolsRouter.patch(
  '/:schoolId',
  requireAuth,
  requireMembership(),
  requireOnboardingComplete,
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

schoolsRouter.use('/:schoolId/academics', requireAuth, requireMembership(), academicsRouter)
schoolsRouter.use('/:schoolId/students', requireAuth, requireMembership(), studentsRouter)
schoolsRouter.use('/:schoolId/staff', requireAuth, requireMembership(), staffRouter)
schoolsRouter.use('/:schoolId/channels', requireAuth, requireMembership(), channelsRouter)
