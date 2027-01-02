import { Router, type Request } from 'express'
import { requireAuth, requireMembership, requireModule, requireRole } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import {
  createFeeScheduleSchema,
  feeScheduleListQuerySchema,
  feesSummaryQuerySchema,
  paymentsListQuerySchema,
  remitaSettingsSchema,
  studentFeeListQuerySchema,
  updateFeeScheduleSchema,
  type FeeScheduleListQuery,
  type FeesSummaryQuery,
  type PaymentsListQuery,
  type StudentFeeListQuery,
} from './fees.schemas.js'
import * as feesService from './fees.service.js'

export const feesRouter = Router({ mergeParams: true })

feesRouter.use(requireAuth, requireMembership(), requireModule('sessionsFees'))

function actorOf(req: Request) {
  return { userId: req.authUser!.id, role: req.membership!.role }
}

// --- Student fees (own term fees, RRRs, payments, receipts) ---

feesRouter.get('/me', requireRole('STUDENT'), async (req, res) => {
  const result = await feesService.getMyFees(req.membership!.schoolId, req.authUser!.id)
  res.status(200).json(result)
})

feesRouter.post('/me/terms/:termId/rrr', requireRole('STUDENT'), async (req, res) => {
  const result = await feesService.requestMyFeeRrr(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.termId),
  )
  res.status(200).json(result)
})

feesRouter.post('/me/rrrs/:rrrId/sync', requireRole('STUDENT'), async (req, res) => {
  const result = await feesService.syncMyFeeRrr(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.rrrId),
  )
  res.status(200).json(result)
})

feesRouter.post('/me/rrrs/:rrrId/mock-pay', requireRole('STUDENT'), async (req, res) => {
  const result = await feesService.mockPayFeeRrr(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.rrrId),
    { studentUserId: req.authUser!.id },
  )
  res.status(200).json(result)
})

// --- Payments & receipts (admin and own student) ---

feesRouter.get(
  '/payments/export',
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const { buffer, fileName } = await feesService.exportFeePaymentsExcel(
      req.membership!.schoolId,
      req.authUser!.id,
    )
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
    res.status(200).send(buffer)
  },
)

feesRouter.get(
  '/payments/:paymentId/receipt',
  requireRole('SCHOOL_ADMIN', 'STUDENT'),
  async (req, res) => {
    const receipt = await feesService.getFeePaymentReceipt(
      req.membership!.schoolId,
      actorOf(req),
      String(req.params.paymentId),
    )
    res.status(200).json(receipt)
  },
)

feesRouter.get(
  '/payments',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(paymentsListQuerySchema),
  async (req, res) => {
    const result = await feesService.listFeePayments(
      req.membership!.schoolId,
      req.validatedQuery as PaymentsListQuery,
    )
    res.status(200).json(result)
  },
)

// --- Admin fee schedules (per term, per class arm) ---

feesRouter.get(
  '/schedules',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(feeScheduleListQuerySchema),
  async (req, res) => {
    const result = await feesService.listFeeSchedules(
      req.membership!.schoolId,
      req.validatedQuery as FeeScheduleListQuery,
    )
    res.status(200).json(result)
  },
)

feesRouter.post(
  '/schedules',
  requireRole('SCHOOL_ADMIN'),
  validateBody(createFeeScheduleSchema),
  async (req, res) => {
    const result = await feesService.createFeeSchedule(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(201).json(result)
  },
)

feesRouter.patch(
  '/schedules/:scheduleId',
  requireRole('SCHOOL_ADMIN'),
  validateBody(updateFeeScheduleSchema),
  async (req, res) => {
    const result = await feesService.updateFeeSchedule(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.scheduleId),
      req.body,
    )
    res.status(200).json(result)
  },
)

feesRouter.delete(
  '/schedules/:scheduleId',
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    await feesService.deleteFeeSchedule(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.scheduleId),
    )
    res.status(204).end()
  },
)

feesRouter.post(
  '/terms/:termId/publish',
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const result = await feesService.publishTermFees(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.termId),
    )
    res.status(200).json(result)
  },
)

// --- Remita settings ---

feesRouter.get('/settings/remita', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  const result = await feesService.getRemitaSettings(req.membership!.schoolId)
  res.status(200).json(result)
})

feesRouter.put(
  '/settings/remita',
  requireRole('SCHOOL_ADMIN'),
  validateBody(remitaSettingsSchema),
  async (req, res) => {
    const result = await feesService.updateRemitaSettings(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(200).json(result)
  },
)

// --- Admin student fees, RRRs and summary ---

feesRouter.get(
  '/summary',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(feesSummaryQuerySchema),
  async (req, res) => {
    const result = await feesService.getFeesSummary(
      req.membership!.schoolId,
      req.validatedQuery as FeesSummaryQuery,
    )
    res.status(200).json(result)
  },
)

feesRouter.get(
  '/student-fees',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(studentFeeListQuerySchema),
  async (req, res) => {
    const result = await feesService.listStudentFees(
      req.membership!.schoolId,
      req.validatedQuery as StudentFeeListQuery,
    )
    res.status(200).json(result)
  },
)

feesRouter.post(
  '/student-fees/:studentId/terms/:termId/rrr',
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const result = await feesService.requestStudentFeeRrr(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.studentId),
      String(req.params.termId),
    )
    res.status(200).json(result)
  },
)

feesRouter.post(
  '/rrrs/:rrrId/sync',
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const result = await feesService.syncFeeRrr(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.rrrId),
    )
    res.status(200).json(result)
  },
)

feesRouter.post(
  '/rrrs/:rrrId/cancel',
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const result = await feesService.cancelFeeRrr(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.rrrId),
    )
    res.status(200).json(result)
  },
)

feesRouter.post(
  '/rrrs/:rrrId/replace',
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const result = await feesService.replaceFeeRrr(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.rrrId),
    )
    res.status(200).json(result)
  },
)

feesRouter.post(
  '/rrrs/:rrrId/mock-pay',
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const result = await feesService.mockPayFeeRrr(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.rrrId),
    )
    res.status(200).json(result)
  },
)
