import { Router } from 'express'
import { requireAuth, requireMembership, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import {
  createAssignmentSchema,
  createInviteSchema,
  updateStaffSchema,
  updateStaffStatusSchema,
} from './staff.schemas.js'
import * as staffService from './staff.service.js'

export const staffRouter = Router({ mergeParams: true })

staffRouter.use(requireAuth, requireMembership(), requireRole('SCHOOL_ADMIN'))

staffRouter.get('/', async (req, res) => {
  const staff = await staffService.listStaff(req.membership!.schoolId)
  res.status(200).json({ staff })
})

staffRouter.patch('/:staffUserId', validateBody(updateStaffSchema), async (req, res) => {
  const staff = await staffService.updateStaff(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.staffUserId),
    req.body,
  )
  res.status(200).json(staff)
})

staffRouter.patch(
  '/:staffUserId/status',
  validateBody(updateStaffStatusSchema),
  async (req, res) => {
    const result = await staffService.setStaffStatus(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.staffUserId),
      req.body,
    )
    res.status(200).json(result)
  },
)

staffRouter.get('/invites', async (req, res) => {
  const invites = await staffService.listInvites(req.membership!.schoolId)
  res.status(200).json({ invites })
})

staffRouter.post('/invites', validateBody(createInviteSchema), async (req, res) => {
  const result = await staffService.createInvite(
    req.membership!.schoolId,
    req.authUser!.id,
    req.body,
  )
  res.status(201).json(result)
})

staffRouter.post('/invites/:inviteId/resend', async (req, res) => {
  const result = await staffService.resendInvite(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.inviteId),
  )
  res.status(200).json(result)
})

staffRouter.post('/invites/:inviteId/revoke', async (req, res) => {
  const invite = await staffService.revokeInvite(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.inviteId),
  )
  res.status(200).json({ invite })
})

staffRouter.get('/assignments', async (req, res) => {
  const assignments = await staffService.listAssignments(req.membership!.schoolId)
  res.status(200).json({ assignments })
})

staffRouter.post('/assignments', validateBody(createAssignmentSchema), async (req, res) => {
  const assignment = await staffService.createAssignment(
    req.membership!.schoolId,
    req.authUser!.id,
    req.body,
  )
  res.status(201).json(assignment)
})

staffRouter.delete('/assignments/:assignmentId', async (req, res) => {
  await staffService.deleteAssignment(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.assignmentId),
  )
  res.status(204).end()
})
