import { Router, type Request } from 'express'
import { requireAuth, requireMembership, requireModule, requireRole } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import {
  createFeeItemSchema,
  generateInvoicesSchema,
  invoiceExportQuerySchema,
  invoiceListQuerySchema,
  invoiceSummaryQuerySchema,
  manualPaymentSchema,
  updateFeeItemSchema,
  type InvoiceExportQuery,
  type InvoiceListQuery,
  type InvoiceSummaryQuery,
} from './fees.schemas.js'
import * as feesService from './fees.service.js'

export const feesRouter = Router({ mergeParams: true })

feesRouter.use(requireAuth, requireMembership(), requireModule('fees'))

function actorOf(req: Request) {
  return { userId: req.authUser!.id, role: req.membership!.role }
}

// --- Student fees (own invoices, payments, receipts) ---

feesRouter.get('/me', requireRole('STUDENT'), async (req, res) => {
  const result = await feesService.getMyFees(req.membership!.schoolId, req.authUser!.id)
  res.status(200).json(result)
})

feesRouter.get('/me/invoices/:invoiceId', requireRole('STUDENT'), async (req, res) => {
  const result = await feesService.getMyInvoice(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.invoiceId),
  )
  res.status(200).json(result)
})

feesRouter.get(
  '/payments/export',
  requireRole('SCHOOL_ADMIN'),
  async (req, res) => {
    const { buffer, fileName } = await feesService.exportPaymentsExcel(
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
    const receipt = await feesService.getPaymentReceipt(
      req.membership!.schoolId,
      actorOf(req),
      String(req.params.paymentId),
    )
    res.status(200).json(receipt)
  },
)

// --- Admin fee items ---

feesRouter.get('/items', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  const result = await feesService.listFeeItems(req.membership!.schoolId)
  res.status(200).json(result)
})

feesRouter.post(
  '/items',
  requireRole('SCHOOL_ADMIN'),
  validateBody(createFeeItemSchema),
  async (req, res) => {
    const result = await feesService.createFeeItem(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(201).json(result)
  },
)

feesRouter.patch(
  '/items/:feeItemId',
  requireRole('SCHOOL_ADMIN'),
  validateBody(updateFeeItemSchema),
  async (req, res) => {
    const result = await feesService.updateFeeItem(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.feeItemId),
      req.body,
    )
    res.status(200).json(result)
  },
)

feesRouter.delete('/items/:feeItemId', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  await feesService.deleteFeeItem(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.feeItemId),
  )
  res.status(204).end()
})

// --- Admin invoices ---

feesRouter.post(
  '/invoices/generate',
  requireRole('SCHOOL_ADMIN'),
  validateBody(generateInvoicesSchema),
  async (req, res) => {
    const result = await feesService.generateInvoices(
      req.membership!.schoolId,
      req.authUser!.id,
      req.body,
    )
    res.status(201).json(result)
  },
)

feesRouter.get(
  '/invoices/export',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(invoiceExportQuerySchema),
  async (req, res) => {
    const { buffer, fileName } = await feesService.exportInvoicesExcel(
      req.membership!.schoolId,
      req.validatedQuery as InvoiceExportQuery,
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
  '/invoices',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(invoiceListQuerySchema),
  async (req, res) => {
    const result = await feesService.listInvoices(
      req.membership!.schoolId,
      req.validatedQuery as InvoiceListQuery,
    )
    res.status(200).json(result)
  },
)

feesRouter.get('/invoices/:invoiceId', requireRole('SCHOOL_ADMIN'), async (req, res) => {
  const result = await feesService.getInvoiceForAdmin(
    req.membership!.schoolId,
    String(req.params.invoiceId),
  )
  res.status(200).json(result)
})

feesRouter.post(
  '/invoices/:invoiceId/payments',
  requireRole('SCHOOL_ADMIN'),
  validateBody(manualPaymentSchema),
  async (req, res) => {
    const result = await feesService.recordManualPayment(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.invoiceId),
      req.body,
    )
    res.status(201).json(result)
  },
)

feesRouter.get(
  '/summary',
  requireRole('SCHOOL_ADMIN'),
  validateQuery(invoiceSummaryQuerySchema),
  async (req, res) => {
    const result = await feesService.getFeesSummary(
      req.membership!.schoolId,
      req.validatedQuery as InvoiceSummaryQuery,
    )
    res.status(200).json(result)
  },
)
