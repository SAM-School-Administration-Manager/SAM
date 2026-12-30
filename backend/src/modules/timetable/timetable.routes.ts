import { Router } from 'express'
import { requireAuth, requireMembership, requireModule, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { replacePeriodsSchema, replaceSlotsSchema } from './timetable.schemas.js'
import * as timetableService from './timetable.service.js'

export const timetableRouter = Router({ mergeParams: true })

timetableRouter.use(requireAuth, requireMembership(), requireModule('timetable'))

timetableRouter.get(
  '/periods',
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const result = await timetableService.listPeriods(req.membership!.schoolId)
    res.status(200).json(result)
  },
)

timetableRouter.put(
  '/periods',
  requireRole('SCHOOL_ADMIN'),
  validateBody(replacePeriodsSchema),
  async (req, res) => {
    const result = await timetableService.replacePeriods(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(result)
  },
)

timetableRouter.get('/my', async (req, res) => {
  const result = await timetableService.getMySchedule(req.membership!.schoolId, {
    userId: req.authUser!.id,
    role: req.membership!.role,
  })
  res.status(200).json(result)
})

timetableRouter.get('/classes/:classArmId', async (req, res) => {
  const result = await timetableService.getClassTimetable(
    req.membership!.schoolId,
    { userId: req.authUser!.id, role: req.membership!.role },
    String(req.params.classArmId),
  )
  res.status(200).json(result)
})

timetableRouter.put(
  '/classes/:classArmId/slots',
  requireRole('SCHOOL_ADMIN'),
  validateBody(replaceSlotsSchema),
  async (req, res) => {
    const result = await timetableService.replaceSlots(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.classArmId),
      req.body,
    )
    res.status(200).json(result)
  },
)
