import { Router } from 'express'
import { requireAuth, requireMembership, requireOnboardingComplete, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { routeParam } from '../../lib/route-param.js'
import { createAssignmentSchema, createInviteSchema } from './staff.schemas.js'
import * as staffService from './staff.service.js'

export const staffRouter = Router({ mergeParams: true })

const adminOnly = [requireAuth, requireMembership(), requireOnboardingComplete, requireRole('SCHOOL_ADMIN')]

staffRouter.get('/', ...adminOnly, async (req, res) => {
  res.status(200).json(await staffService.listStaff(req.membership!.schoolId))
})

staffRouter.get(
  '/me',
  requireAuth,
  requireMembership(),
  requireOnboardingComplete,
  requireRole('STAFF'),
  async (req, res) => {
    res.status(200).json(await staffService.getMyStaffProfile(req.membership!.schoolId, req.authUser!.id))
  },
)

staffRouter.get('/invites', ...adminOnly, async (req, res) => {
  res.status(200).json(await staffService.listInvites(req.membership!.schoolId))
})

staffRouter.post('/invites', ...adminOnly, validateBody(createInviteSchema), async (req, res) => {
  res.status(201).json(
    await staffService.createInvite(req.membership!.schoolId, req.authUser!.id, req.body),
  )
})

staffRouter.post('/invites/:inviteId/resend', ...adminOnly, async (req, res) => {
  res.status(200).json(
    await staffService.resendInvite(req.membership!.schoolId, req.authUser!.id, routeParam(req.params.inviteId)),
  )
})

staffRouter.post('/invites/:inviteId/revoke', ...adminOnly, async (req, res) => {
  res.status(200).json(
    await staffService.revokeInvite(req.membership!.schoolId, req.authUser!.id, routeParam(req.params.inviteId)),
  )
})

staffRouter.post('/:staffUserId/assignments', ...adminOnly, validateBody(createAssignmentSchema), async (req, res) => {
  res.status(201).json(
    await staffService.createAssignment(
      req.membership!.schoolId,
      req.authUser!.id,
      routeParam(req.params.staffUserId),
      req.body,
    ),
  )
})

staffRouter.delete('/assignments/:assignmentId', ...adminOnly, async (req, res) => {
  await staffService.deleteAssignment(
    req.membership!.schoolId,
    req.authUser!.id,
    routeParam(req.params.assignmentId),
  )
  res.status(204).send()
})
