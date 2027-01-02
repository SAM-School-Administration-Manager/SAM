import { Router } from 'express'
import { requireAuth, requireMembership, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import {
  createClassSchema,
  createSessionSchema,
  createSubjectSchema,
  createTermSchema,
  updateClassSchema,
  updateSessionSchema,
  updateSubjectSchema,
  updateTermSchema,
} from './academic.schemas.js'
import * as academicService from './academic.service.js'

export const academicRouter = Router({ mergeParams: true })

academicRouter.use(requireAuth, requireMembership())

academicRouter.get('/sessions', async (req, res) => {
  const sessions = await academicService.listSessions(req.membership!.schoolId)
  res.status(200).json({ sessions })
})

academicRouter.post(
  '/sessions',
  requireRole('SCHOOL_ADMIN'),
  validateBody(createSessionSchema),
  async (req, res) => {
    const session = await academicService.createSession(req.membership!.schoolId, req.body)
    res.status(201).json(session)
  },
)

academicRouter.patch(
  '/sessions/:sessionId',
  requireRole('SCHOOL_ADMIN'),
  validateBody(updateSessionSchema),
  async (req, res) => {
    const session = await academicService.updateSession(
      req.membership!.schoolId,
      String(req.params.sessionId),
      req.body,
    )
    res.status(200).json(session)
  },
)

academicRouter.delete('/sessions/:sessionId', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  await academicService.deleteSession(req.membership!.schoolId, String(req.params.sessionId))
  res.status(204).end()
})

academicRouter.post(
  '/terms',
  requireRole('SCHOOL_ADMIN'),
  validateBody(createTermSchema),
  async (req, res) => {
    const term = await academicService.createTerm(req.membership!.schoolId, req.body)
    res.status(201).json(term)
  },
)

academicRouter.patch(
  '/terms/:termId',
  requireRole('SCHOOL_ADMIN'),
  validateBody(updateTermSchema),
  async (req, res) => {
    const term = await academicService.updateTerm(
      req.membership!.schoolId,
      String(req.params.termId),
      req.body,
    )
    res.status(200).json(term)
  },
)

academicRouter.delete('/terms/:termId', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  await academicService.deleteTerm(req.membership!.schoolId, String(req.params.termId))
  res.status(204).end()
})

academicRouter.get('/classes', async (req, res) => {
  const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : undefined
  const classes = await academicService.listClasses(req.membership!.schoolId, sessionId || undefined)
  res.status(200).json({ classes })
})

academicRouter.post(
  '/classes',
  requireRole('SCHOOL_ADMIN'),
  validateBody(createClassSchema),
  async (req, res) => {
    const created = await academicService.createClass(req.membership!.schoolId, req.body)
    res.status(201).json(created)
  },
)

academicRouter.patch(
  '/classes/:classId',
  requireRole('SCHOOL_ADMIN'),
  validateBody(updateClassSchema),
  async (req, res) => {
    const updated = await academicService.updateClass(
      req.membership!.schoolId,
      String(req.params.classId),
      req.body,
    )
    res.status(200).json(updated)
  },
)

academicRouter.delete('/classes/:classId', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  await academicService.deleteClass(req.membership!.schoolId, String(req.params.classId))
  res.status(204).end()
})

academicRouter.get('/subjects', async (req, res) => {
  const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : undefined
  const subjects = await academicService.listSubjects(req.membership!.schoolId, sessionId || undefined)
  res.status(200).json({ subjects })
})

academicRouter.post(
  '/subjects',
  requireRole('SCHOOL_ADMIN'),
  validateBody(createSubjectSchema),
  async (req, res) => {
    const created = await academicService.createSubject(req.membership!.schoolId, req.body)
    res.status(201).json(created)
  },
)

academicRouter.patch(
  '/subjects/:subjectId',
  requireRole('SCHOOL_ADMIN'),
  validateBody(updateSubjectSchema),
  async (req, res) => {
    const updated = await academicService.updateSubject(
      req.membership!.schoolId,
      String(req.params.subjectId),
      req.body,
    )
    res.status(200).json(updated)
  },
)

academicRouter.delete('/subjects/:subjectId', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  await academicService.deleteSubject(req.membership!.schoolId, String(req.params.subjectId))
  res.status(204).end()
})
