import { Router } from 'express'
import { requireAuth, requirePlatformAdmin } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import { getModuleDefaults, updateModuleDefaults } from '../../lib/moduleDefaults.js'
import * as platformService from './platform.service.js'
import {
  activateSchoolSchema,
  createPlatformSchoolSchema,
  listPlatformAuditLogsQuerySchema,
  listPlatformSchoolsQuerySchema,
  putModuleDefaultsSchema,
  suspendSchoolSchema,
  updateSchoolModulesSchema,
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

platformAdminRouter.patch(
  '/schools/:schoolId/modules',
  validateBody(updateSchoolModulesSchema),
  async (req, res) => {
    const result = await platformService.updatePlatformSchoolModules(
      String(req.params.schoolId),
      req.authUser!.id,
      req.body.modules,
    )
    res.status(200).json(result)
  },
)

platformAdminRouter.get('/module-defaults', async (_req, res) => {
  const defaults = await getModuleDefaults()
  res.status(200).json({ defaults })
})

platformAdminRouter.put(
  '/module-defaults',
  validateBody(putModuleDefaultsSchema),
  async (req, res) => {
    const defaults = await updateModuleDefaults(req.authUser!.id, req.body.modules)
    res.status(200).json({ defaults })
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
