import { Router, type Request } from 'express'
import multer from 'multer'
import { requireAuth, requireMembership, requireRole } from '../../middleware/auth.js'
import { AppError } from '../../lib/errors.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import {
  commitImportSchema,
  createStudentSchema,
  credentialsQuerySchema,
  enrollStudentSchema,
  studentListQuerySchema,
  updateStudentSchema,
  updateStudentStatusSchema,
  type CredentialsQuery,
  type StudentListQuery,
} from './students.schemas.js'
import { passwordFieldsSchema } from './students.schemas.js'
import * as studentsService from './students.service.js'

export const studentsRouter = Router({ mergeParams: true })

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
})

studentsRouter.use(requireAuth, requireMembership(), requireRole('SCHOOL_ADMIN'))

studentsRouter.get('/import/template', async (_req, res) => {
  const buffer = await studentsService.getImportTemplate()
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  res.setHeader('Content-Disposition', 'attachment; filename="student-import-template.xlsx"')
  res.status(200).send(buffer)
})

function requireUploadedFile(req: Request): Buffer {
  if (!req.file) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Attach an Excel file to upload', [
      { path: 'file', message: 'Choose an .xlsx file to upload' },
    ])
  }
  return req.file.buffer
}

studentsRouter.post(
  '/import/validate',
  upload.single('file'),
  async (req, res) => {
    let rawFields: unknown = req.body?.passwordFields
    if (typeof rawFields === 'string') {
      try {
        rawFields = JSON.parse(rawFields || '[]')
      } catch {
        throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
          { path: 'passwordFields', message: 'Invalid password fields payload' },
        ])
      }
    }
    const parsedFields = passwordFieldsSchema.safeParse(rawFields)
    if (!parsedFields.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Validation failed',
        parsedFields.error.issues.map((issue) => ({
          path: ['passwordFields', ...issue.path.map(String)].join('.'),
          message: issue.message,
        })),
      )
    }
    const sessionId =
      typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : ''
    if (!sessionId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
        { path: 'sessionId', message: 'Select a session for this import' },
      ])
    }
    const result = await studentsService.validateImportUpload(
      req.membership!.schoolId,
      sessionId,
      requireUploadedFile(req),
      parsedFields.data,
    )
    res.status(200).json(result)
  },
)

studentsRouter.post('/import/commit', validateBody(commitImportSchema), async (req, res) => {
  const result = await studentsService.commitImport(
    req.membership!.schoolId,
    req.authUser!.id,
    req.body,
  )
  res.status(201).json(result)
})

studentsRouter.get('/credentials', validateQuery(credentialsQuerySchema), async (req, res) => {
  const { jobId, sessionId } = req.validatedQuery as CredentialsQuery
  const result = await studentsService.listCredentials(
    req.membership!.schoolId,
    req.authUser!.id,
    jobId,
    sessionId,
  )
  res.status(200).json(result)
})

studentsRouter.get('/credentials/export', async (req, res) => {
  const jobId = typeof req.query.jobId === 'string' && req.query.jobId.trim() ? req.query.jobId.trim() : undefined
  const sessionId =
    typeof req.query.sessionId === 'string' && req.query.sessionId.trim()
      ? req.query.sessionId.trim()
      : undefined
  const { buffer, fileName } = await studentsService.exportCredentialsExcel(
    req.membership!.schoolId,
    req.authUser!.id,
    jobId,
    sessionId,
  )
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
  res.status(200).send(buffer)
})

studentsRouter.get('/export', async (req, res) => {
  const sessionId =
    typeof req.query.sessionId === 'string' && req.query.sessionId.trim()
      ? req.query.sessionId.trim()
      : undefined
  const { buffer, fileName } = await studentsService.exportStudentsExcel(
    req.membership!.schoolId,
    req.authUser!.id,
    sessionId,
  )
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
  res.status(200).send(buffer)
})

studentsRouter.get('/', validateQuery(studentListQuerySchema), async (req, res) => {
  const filters = req.validatedQuery as StudentListQuery
  const students = await studentsService.listStudents(req.membership!.schoolId, filters)
  res.status(200).json({ students })
})

studentsRouter.post('/', validateBody(createStudentSchema), async (req, res) => {
  const result = await studentsService.createStudent(
    req.membership!.schoolId,
    req.authUser!.id,
    req.body,
  )
  res.status(201).json(result)
})


studentsRouter.post(
  '/:studentId/enrollments',
  validateBody(enrollStudentSchema),
  async (req, res) => {
    const student = await studentsService.enrollStudent(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.studentId),
      req.body,
    )
    res.status(200).json(student)
  },
)

studentsRouter.patch('/:studentId', validateBody(updateStudentSchema), async (req, res) => {
  const student = await studentsService.updateStudent(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.studentId),
    req.body,
  )
  res.status(200).json(student)
})

studentsRouter.patch(
  '/:studentId/status',
  validateBody(updateStudentStatusSchema),
  async (req, res) => {
    const student = await studentsService.setStudentStatus(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.studentId),
      req.body,
    )
    res.status(200).json(student)
  },
)

studentsRouter.get('/:studentId/credentials', async (req, res) => {
  const result = await studentsService.getStudentCredentials(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.studentId),
  )
  res.status(200).json(result)
})

studentsRouter.post('/:studentId/reset-password', async (req, res) => {
  const result = await studentsService.resetStudentPassword(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.studentId),
  )
  res.status(200).json(result)
})
