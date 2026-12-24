import { Router } from 'express'
import { requireAuth, requireMembership, requireOnboardingComplete, requireRole } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import { excelUpload } from '../../lib/upload.js'
import { routeParam } from '../../lib/route-param.js'
import {
  createStudentSchema,
  credentialQuerySchema,
  studentListQuerySchema,
  studentStatusSchema,
  updateStudentSchema,
  type CredentialQuery,
  type StudentListQuery,
} from './students.schemas.js'
import * as studentsService from './students.service.js'
import {
  buildCredentialWorkbook,
  buildImportTemplate,
  commitImportFile,
  validateImportFile,
} from './students.import.js'

export const studentsRouter = Router({ mergeParams: true })

const adminOnly = [requireAuth, requireMembership(), requireOnboardingComplete, requireRole('SCHOOL_ADMIN')]

studentsRouter.get('/', ...adminOnly, validateQuery(studentListQuerySchema), async (req, res) => {
  res.status(200).json(
    await studentsService.listStudents(req.membership!.schoolId, req.validatedQuery as StudentListQuery),
  )
})

studentsRouter.post('/', ...adminOnly, validateBody(createStudentSchema), async (req, res) => {
  res.status(201).json(
    await studentsService.createStudent(req.membership!.schoolId, req.authUser!.id, req.body),
  )
})

studentsRouter.get('/import/template', ...adminOnly, async (_req, res) => {
  const buffer = await buildImportTemplate()
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  res.setHeader('Content-Disposition', 'attachment; filename="student-import-template.xlsx"')
  res.status(200).send(buffer)
})

studentsRouter.post('/import/validate', ...adminOnly, excelUpload.single('file'), async (req, res) => {
  res.status(200).json(await validateImportFile(req.membership!.schoolId, req.file))
})

studentsRouter.post('/import/commit', ...adminOnly, excelUpload.single('file'), async (req, res) => {
  res.status(201).json(
    await commitImportFile(req.membership!.schoolId, req.authUser!.id, req.file),
  )
})

studentsRouter.get('/credentials', ...adminOnly, validateQuery(credentialQuerySchema), async (req, res) => {
  const query = req.validatedQuery as CredentialQuery
  const students = await studentsService.getStudentCredentials(
    req.membership!.schoolId,
    req.authUser!.id,
    query,
  )
  res.status(200).json(students)
})

studentsRouter.get(
  '/credentials/export',
  ...adminOnly,
  validateQuery(credentialQuerySchema),
  async (req, res) => {
    const query = req.validatedQuery as CredentialQuery
    const students = await studentsService.getStudentCredentials(
      req.membership!.schoolId,
      req.authUser!.id,
      query,
    )
    const buffer = await buildCredentialWorkbook(students)
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    res.setHeader('Content-Disposition', 'attachment; filename="student-credential-slips.xlsx"')
    res.status(200).send(buffer)
  },
)

studentsRouter.patch('/:studentId/status', ...adminOnly, validateBody(studentStatusSchema), async (req, res) => {
  res.status(200).json(
    await studentsService.setStudentStatus(
      req.membership!.schoolId,
      req.authUser!.id,
      routeParam(req.params.studentId),
      req.body.status,
    ),
  )
})

studentsRouter.post('/:studentId/reset-password', ...adminOnly, async (req, res) => {
  res.status(200).json(
    await studentsService.resetStudentPassword(
      req.membership!.schoolId,
      req.authUser!.id,
      routeParam(req.params.studentId),
    ),
  )
})

studentsRouter.patch('/:studentId', ...adminOnly, validateBody(updateStudentSchema), async (req, res) => {
  res.status(200).json(
    await studentsService.updateStudent(
      req.membership!.schoolId,
      req.authUser!.id,
      routeParam(req.params.studentId),
      req.body,
    ),
  )
})
