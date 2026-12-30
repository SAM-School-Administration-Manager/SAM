import { Router } from 'express'
import { requireAuth, requireMembership, requireModule, requireRole } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import {
  acceptAdmissionSchema,
  admissionListQuerySchema,
  updateAdmissionSchema,
  type AdmissionListQuery,
} from './admissions.schemas.js'
import * as admissionsService from './admissions.service.js'

export const admissionsRouter = Router({ mergeParams: true })

admissionsRouter.use(
  requireAuth,
  requireMembership(),
  requireModule('admissions'),
  requireRole('SCHOOL_ADMIN'),
)

admissionsRouter.get(
  '/',
  validateQuery(admissionListQuerySchema),
  async (req, res) => {
    const result = await admissionsService.listAdmissions(
      req.membership!.schoolId,
      req.validatedQuery as AdmissionListQuery,
    )
    res.status(200).json(result)
  },
)

admissionsRouter.get('/:applicationId', async (req, res) => {
  const application = await admissionsService.getAdmission(
    req.membership!.schoolId,
    String(req.params.applicationId),
  )
  res.status(200).json({ application })
})

admissionsRouter.patch(
  '/:applicationId',
  validateBody(updateAdmissionSchema),
  async (req, res) => {
    const application = await admissionsService.updateAdmission(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.applicationId),
      req.body,
    )
    res.status(200).json({ application })
  },
)

admissionsRouter.post(
  '/:applicationId/accept',
  validateBody(acceptAdmissionSchema),
  async (req, res) => {
    const result = await admissionsService.acceptAdmission(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.applicationId),
      req.body,
    )
    res.status(201).json(result)
  },
)

admissionsRouter.delete('/:applicationId', async (req, res) => {
  await admissionsService.deleteAdmission(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.applicationId),
  )
  res.status(204).end()
})
