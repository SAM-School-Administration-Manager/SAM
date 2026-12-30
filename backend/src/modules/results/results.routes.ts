import { Router, type Request, type Response } from 'express'
import { requireAuth, requireMembership, requireModule, requireRole } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import {
  broadsheetQuerySchema,
  classTermSchema,
  gridQuerySchema,
  putComponentsSchema,
  putGradingSchema,
  reportCardQuerySchema,
  saveScoresSchema,
  updateSummaryMetaSchema,
  type BroadsheetQuery,
  type GridQuery,
  type ReportCardQuery,
} from './results.schemas.js'
import * as resultsService from './results.service.js'

export const resultsRouter = Router({ mergeParams: true })

resultsRouter.use(requireAuth, requireMembership(), requireModule('results'))

function actorOf(req: Request) {
  return { userId: req.authUser!.id, role: req.membership!.role }
}

// --- Grading scheme & assessment components (admin configuration) ---

resultsRouter.get('/grading', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  const result = await resultsService.getGradingScheme(req.membership!.schoolId)
  res.status(200).json(result)
})

resultsRouter.put(
  '/grading',
  requireRole('SCHOOL_ADMIN'),
  validateBody(putGradingSchema),
  async (req, res) => {
    const result = await resultsService.putGradingScheme(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(result)
  },
)

resultsRouter.get('/components', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  const result = await resultsService.getAssessmentComponents(req.membership!.schoolId)
  res.status(200).json(result)
})

resultsRouter.put(
  '/components',
  requireRole('SCHOOL_ADMIN'),
  validateBody(putComponentsSchema),
  async (req, res) => {
    const result = await resultsService.putAssessmentComponents(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(result)
  },
)

// --- Staff assignments + score grid/save (teacher assigned scope, admin any) ---

resultsRouter.get('/assignments', requireRole('STAFF'), async (req, res) => {
  const assignments = await resultsService.listStaffAssignments(
    req.membership!.schoolId,
    req.authUser!.id,
  )
  res.status(200).json({ assignments })
})

resultsRouter.get(
  '/grid',
  requireRole('SCHOOL_ADMIN', 'STAFF'),
  validateQuery(gridQuerySchema),
  async (req, res) => {
    const grid = await resultsService.getScoreGrid(
      req.membership!.schoolId,
      actorOf(req),
      req.validatedQuery as GridQuery,
    )
    res.status(200).json(grid)
  },
)

const saveScoresHandler = async (req: Request, res: Response) => {
  const result = await resultsService.saveScores(
    req.membership!.schoolId,
    actorOf(req),
    req.body,
  )
  res.status(200).json(result)
}

resultsRouter.put(
  '/scores',
  requireRole('SCHOOL_ADMIN', 'STAFF'),
  validateBody(saveScoresSchema),
  saveScoresHandler,
)
resultsRouter.post(
  '/scores',
  requireRole('SCHOOL_ADMIN', 'STAFF'),
  validateBody(saveScoresSchema),
  saveScoresHandler,
)

// --- Admin review, processing, publication ---

resultsRouter.get(
  '/report-cards/export',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(broadsheetQuerySchema),
  async (req, res) => {
    const { buffer, fileName } = await resultsService.exportReportCardsExcel(
      req.membership!.schoolId,
      req.authUser!.id,
      req.validatedQuery as BroadsheetQuery,
    )
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
    res.status(200).send(buffer)
  },
)

resultsRouter.get(
  '/broadsheet',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(broadsheetQuerySchema),
  async (req, res) => {
    const result = await resultsService.getBroadsheet(
      req.membership!.schoolId,
      req.validatedQuery as BroadsheetQuery,
    )
    res.status(200).json(result)
  },
)

resultsRouter.get(
  '/broadsheet/export',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(broadsheetQuerySchema),
  async (req, res) => {
    const { buffer, fileName } = await resultsService.exportBroadsheetExcel(
      req.membership!.schoolId,
      req.validatedQuery as BroadsheetQuery,
    )
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
    res.status(200).send(buffer)
  },
)

resultsRouter.post(
  '/process',
  requireRole('SCHOOL_ADMIN'),
  validateBody(classTermSchema),
  async (req, res) => {
    const result = await resultsService.processResults(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(result)
  },
)

resultsRouter.post(
  '/publications/publish',
  requireRole('SCHOOL_ADMIN'),
  validateBody(classTermSchema),
  async (req, res) => {
    const result = await resultsService.publishResults(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(result)
  },
)

resultsRouter.post(
  '/publications/unpublish',
  requireRole('SCHOOL_ADMIN'),
  validateBody(classTermSchema),
  async (req, res) => {
    const publication = await resultsService.unpublishResults(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(200).json({ publication })
  },
)

resultsRouter.patch(
  '/summaries/:summaryId/meta',
  requireRole('SCHOOL_ADMIN'),
  validateBody(updateSummaryMetaSchema),
  async (req, res) => {
    const summary = await resultsService.updateSummaryMeta(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.summaryId),
      req.body,
    )
    res.status(200).json({ summary })
  },
)

resultsRouter.get(
  '/report-card/:studentId',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(reportCardQuerySchema),
  async (req, res) => {
    const { termId } = req.validatedQuery as ReportCardQuery
    const reportCard = await resultsService.getReportCardForAdmin(
      req.membership!.schoolId,
      String(req.params.studentId),
      termId,
    )
    res.status(200).json(reportCard)
  },
)

// --- Student result checker (own published results + fee gating) ---

resultsRouter.get('/me/terms', requireRole('STUDENT'), async (req, res) => {
  const result = await resultsService.listStudentTerms(
    req.membership!.schoolId,
    req.authUser!.id,
  )
  res.status(200).json(result)
})

resultsRouter.get('/me/:termId', requireRole('STUDENT'), async (req, res) => {
  const reportCard = await resultsService.getStudentResult(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.termId),
  )
  res.status(200).json(reportCard)
})
