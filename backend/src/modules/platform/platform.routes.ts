import { Router } from 'express'
import { requireAuth, requirePlatformAdmin } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import { AppError } from '../../lib/errors.js'
import { grantSchoolModule, revokeSchoolModule } from '../../lib/schoolModules.js'
import * as platformService from './platform.service.js'
import {
  feeScheduleListQuerySchema,
  platformFeeScheduleOverrideSchema,
  type FeeScheduleListQuery,
} from '../fees/fees.schemas.js'
import * as feesService from '../fees/fees.service.js'
import {
  activateSchoolSchema,
  createPlatformSchoolSchema,
  listPlatformAuditLogsQuerySchema,
  listPlatformSchoolsQuerySchema,
  grantSchoolModuleSchema,
  revokeSchoolModuleSchema,
  suspendSchoolSchema,
  type ListPlatformAuditLogsQuery,
  type ListPlatformSchoolsQuery,
} from './platform.schemas.js'

export const platformAdminRouter = Router()

platformAdminRouter.use(requireAuth, requirePlatformAdmin)

platformAdminRouter.get(
  '/schools',
  validateQuery(listPlatformSchoolsQuerySchema),
  async (req, res) => {
    const result = await platformService.listPlatformSchools(
      req.validatedQuery as ListPlatformSchoolsQuery,
    )
    res.status(200).json(result)
  },
)

platformAdminRouter.post(
  '/schools',
  validateBody(createPlatformSchoolSchema),
  async (req, res) => {
    const result = await platformService.createPlatformSchool(req.authUser!.id, req.body)
    res.status(201).json(result)
  },
)

platformAdminRouter.get('/schools/:schoolId', async (req, res) => {
  const result = await platformService.getPlatformSchool(String(req.params.schoolId))
  res.status(200).json(result)
})

platformAdminRouter.post(
  '/schools/:schoolId/suspend',
  validateBody(suspendSchoolSchema),
  async (req, res) => {
    const result = await platformService.suspendPlatformSchool(
      String(req.params.schoolId),
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(result)
  },
)

platformAdminRouter.post(
  '/schools/:schoolId/activate',
  validateBody(activateSchoolSchema),
  async (req, res) => {
    const result = await platformService.activatePlatformSchool(
      String(req.params.schoolId),
      req.authUser!.id,
      req.body ?? {},
    )
    res.status(200).json(result)
  },
)

platformAdminRouter.post(
  '/schools/:schoolId/modules/grant',
  validateBody(grantSchoolModuleSchema),
  async (req, res) => {
    const overview = await grantSchoolModule(
      String(req.params.schoolId),
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(overview)
  },
)

platformAdminRouter.post(
  '/schools/:schoolId/modules/:moduleKey/revoke',
  validateBody(revokeSchoolModuleSchema),
  async (req, res) => {
    const moduleKey = String(req.params.moduleKey)
    if (!['results', 'sessionsFees', 'announcements', 'admissions'].includes(moduleKey)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
        { path: 'moduleKey', message: 'Unknown module' },
      ])
    }
    const overview = await revokeSchoolModule(
      String(req.params.schoolId),
      req.authUser!.id,
      moduleKey as 'results' | 'sessionsFees' | 'announcements' | 'admissions',
      req.body,
    )
    res.status(200).json(overview)
  },
)

platformAdminRouter.get(
  '/schools/:schoolId/fees/schedules',
  validateQuery(feeScheduleListQuerySchema),
  async (req, res) => {
    const result = await feesService.listSchedulesForPlatform(
      String(req.params.schoolId),
      req.validatedQuery as FeeScheduleListQuery,
    )
    res.status(200).json(result)
  },
)

platformAdminRouter.post(
  '/schools/:schoolId/fees/schedules/:scheduleId/override',
  validateBody(platformFeeScheduleOverrideSchema),
  async (req, res) => {
    const result = await feesService.overrideFeeSchedule(
      String(req.params.schoolId),
      req.authUser!.id,
      String(req.params.scheduleId),
      req.body,
    )
    res.status(200).json(result)
  },
)

platformAdminRouter.get(
  '/audit-logs',
  validateQuery(listPlatformAuditLogsQuerySchema),
  async (req, res) => {
    const result = await platformService.listPlatformAuditLogs(
      req.validatedQuery as ListPlatformAuditLogsQuery,
    )
    res.status(200).json(result)
  },
)
