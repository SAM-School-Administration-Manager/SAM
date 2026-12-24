import { Router } from 'express'
import { requireAuth, requireMembership, requireOnboardingComplete, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { routeParam } from '../../lib/route-param.js'
import {
  addClassSubjectSchema,
  createClassArmSchema,
  createSessionSchema,
  createSubjectSchema,
  createTermSchema,
  updateClassArmSchema,
  updateSessionSchema,
  updateSubjectSchema,
  updateTermSchema,
} from './academics.schemas.js'
import * as academicsService from './academics.service.js'

export const academicsRouter = Router({ mergeParams: true })

const adminOnly = [requireAuth, requireMembership(), requireOnboardingComplete, requireRole('SCHOOL_ADMIN')]

academicsRouter.get('/sessions', ...adminOnly, async (req, res) => {
  res.status(200).json(await academicsService.listSessions(req.membership!.schoolId))
})

academicsRouter.post('/sessions', ...adminOnly, validateBody(createSessionSchema), async (req, res) => {
  res.status(201).json(await academicsService.createSession(req.membership!.schoolId, req.body))
})

academicsRouter.patch('/sessions/:sessionId', ...adminOnly, validateBody(updateSessionSchema), async (req, res) => {
  res.status(200).json(
    await academicsService.updateSession(req.membership!.schoolId, routeParam(req.params.sessionId), req.body),
  )
})

academicsRouter.delete('/sessions/:sessionId', ...adminOnly, async (req, res) => {
  await academicsService.deleteSession(req.membership!.schoolId, routeParam(req.params.sessionId))
  res.status(204).send()
})

academicsRouter.get('/terms', ...adminOnly, async (req, res) => {
  res.status(200).json(await academicsService.listTerms(req.membership!.schoolId))
})

academicsRouter.post('/terms', ...adminOnly, validateBody(createTermSchema), async (req, res) => {
  res.status(201).json(await academicsService.createTerm(req.membership!.schoolId, req.body))
})

academicsRouter.patch('/terms/:termId', ...adminOnly, validateBody(updateTermSchema), async (req, res) => {
  res.status(200).json(
    await academicsService.updateTerm(req.membership!.schoolId, routeParam(req.params.termId), req.body),
  )
})

academicsRouter.post('/terms/:termId/current', ...adminOnly, async (req, res) => {
  res.status(200).json(await academicsService.setCurrentTerm(req.membership!.schoolId, routeParam(req.params.termId)))
})

academicsRouter.delete('/terms/:termId', ...adminOnly, async (req, res) => {
  await academicsService.deleteTerm(req.membership!.schoolId, routeParam(req.params.termId))
  res.status(204).send()
})

academicsRouter.get('/class-arms', ...adminOnly, async (req, res) => {
  res.status(200).json(await academicsService.listClassArms(req.membership!.schoolId))
})

academicsRouter.post('/class-arms', ...adminOnly, validateBody(createClassArmSchema), async (req, res) => {
  res.status(201).json(await academicsService.createClassArm(req.membership!.schoolId, req.body))
})

academicsRouter.patch('/class-arms/:classArmId', ...adminOnly, validateBody(updateClassArmSchema), async (req, res) => {
  res.status(200).json(
    await academicsService.updateClassArm(req.membership!.schoolId, routeParam(req.params.classArmId), req.body),
  )
})

academicsRouter.delete('/class-arms/:classArmId', ...adminOnly, async (req, res) => {
  await academicsService.deleteClassArm(req.membership!.schoolId, routeParam(req.params.classArmId))
  res.status(204).send()
})

academicsRouter.post(
  '/class-arms/:classArmId/subjects',
  ...adminOnly,
  validateBody(addClassSubjectSchema),
  async (req, res) => {
    res.status(201).json(
      await academicsService.addClassSubject(
        req.membership!.schoolId,
        routeParam(req.params.classArmId),
        req.body.subjectId,
      ),
    )
  },
)

academicsRouter.delete('/class-arms/:classArmId/subjects/:subjectId', ...adminOnly, async (req, res) => {
  await academicsService.removeClassSubject(
    req.membership!.schoolId,
    routeParam(req.params.classArmId),
    routeParam(req.params.subjectId),
  )
  res.status(204).send()
})

academicsRouter.get('/subjects', ...adminOnly, async (req, res) => {
  res.status(200).json(await academicsService.listSubjects(req.membership!.schoolId))
})

academicsRouter.post('/subjects', ...adminOnly, validateBody(createSubjectSchema), async (req, res) => {
  res.status(201).json(await academicsService.createSubject(req.membership!.schoolId, req.body))
})

academicsRouter.patch('/subjects/:subjectId', ...adminOnly, validateBody(updateSubjectSchema), async (req, res) => {
  res.status(200).json(
    await academicsService.updateSubject(req.membership!.schoolId, routeParam(req.params.subjectId), req.body),
  )
})

academicsRouter.delete('/subjects/:subjectId', ...adminOnly, async (req, res) => {
  await academicsService.deleteSubject(req.membership!.schoolId, routeParam(req.params.subjectId))
  res.status(204).send()
})
