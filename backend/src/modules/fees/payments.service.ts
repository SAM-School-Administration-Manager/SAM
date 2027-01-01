import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { getPaymentProvider } from '../../lib/payments/index.js'
import { prisma } from '../../lib/prisma.js'
import { getEffectiveModules } from '../../lib/schoolModules.js'
import { markInvoicePaid } from '../billing/billing.service.js'
import {
  asRecord,
  generateReceiptNo,
  invoiceInclude,
  recomputeInvoiceStatus,
  recordPaymentSideEffects,
  serializeInvoice,
  serializePayment,
  type InvoiceWithRelations,
} from './fees.shared.js'

type PaymentActor = { userId: string }

async function assertInvoiceAccess(
  userId: string,
  invoice: { schoolId: string; studentId: string },
) {
  const membership = await prisma.membership.findUnique({
    where: { userId_schoolId: { userId, schoolId: invoice.schoolId } },
    include: { school: { select: { status: true } } },
  })
  if (!membership || membership.status !== 'ACTIVE' || membership.school.status !== 'ACTIVE') {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this school')
  }
  if (membership.role === 'STUDENT') {
    const profile = await prisma.studentProfile.findUnique({
      where: { userId },
      select: { id: true, schoolId: true },
    })
    if (
      !profile ||
      profile.schoolId !== invoice.schoolId ||
      profile.id !== invoice.studentId
    ) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found')
    }
    return membership
  }
  if (membership.role !== 'SCHOOL_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to pay fees')
  }
  return membership
}

async function loadSerializedInvoice(invoiceId: string): Promise<InvoiceWithRelations> {
  return prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: invoiceInclude })
}

function buildStudentEmail(
  email: string | null,
  admissionNo: string,
  schoolSlug: string,
): string {
  if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return email
  const local = admissionNo.toLowerCase().replace(/[^a-z0-9]/g, '') || 'student'
  const slug = schoolSlug.toLowerCase().replace(/[^a-z0-9-]/g, '') || 'school'
  return `${local}@students.${slug}.sam.local`
}

export type SettleOptions = {
  paidAt?: Date
  actorUserId?: string | null
  action: string
  source: 'manual' | 'verify' | 'webhook'
}

/**
 * Idempotently marks a PENDING payment SUCCESS, assigns a receipt number,
 * reconciles the invoice status, notifies the student, queues receipt outbox
 * messages and writes an audit entry. Replays return `alreadyProcessed: true`
 * without duplicating receipt/notification/outbox rows.
 */
export async function settleSuccessfulPayment(paymentId: string, options: SettleOptions) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.payment.findUnique({
      where: { id: paymentId },
      include: {
        invoice: {
          include: {
            school: { select: { id: true, name: true, slug: true } },
            student: {
              include: { user: { select: { id: true, name: true, email: true } } },
            },
            term: { include: { session: true } },
          },
        },
      },
    })
    if (!existing) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found')
    }

    if (existing.status !== 'PENDING') {
      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: existing.invoiceId },
        include: invoiceInclude,
      })
      return { payment: existing, invoice, alreadyProcessed: true }
    }

    const { invoice } = existing
    const receiptNo = await generateReceiptNo(tx, existing.schoolId, invoice.school.slug)
    const paidAt = options.paidAt ?? new Date()
    const claimed = await tx.payment.updateMany({
      where: { id: paymentId, status: 'PENDING' },
      data: { status: 'SUCCESS', paidAt, receiptNo },
    })

    if (claimed.count === 0) {
      const current = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } })
      const currentInvoice = await tx.invoice.findUniqueOrThrow({
        where: { id: existing.invoiceId },
        include: invoiceInclude,
      })
      return { payment: current, invoice: currentInvoice, alreadyProcessed: true }
    }

    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } })
    const invoiceStatus = await recomputeInvoiceStatus(tx, payment.invoiceId, invoice.total)

    const paidAggregate = await tx.payment.aggregate({
      where: { invoiceId: invoice.id, status: 'SUCCESS' },
      _sum: { amount: true },
    })
    const balanceAfter = Math.max(0, invoice.total - (paidAggregate._sum.amount ?? 0))

    await recordPaymentSideEffects(tx, {
      school: invoice.school,
      student: {
        userId: invoice.student.userId,
        admissionNo: invoice.student.admissionNo,
        name: invoice.student.user.name,
        email: invoice.student.user.email,
      },
      invoice: {
        id: invoice.id,
        termId: invoice.termId,
        termName: invoice.term.name,
        sessionName: invoice.term.session.name,
        total: invoice.total,
      },
      payment,
      balanceAfter,
    })

    await recordAudit(tx, {
      schoolId: existing.schoolId,
      actorUserId: options.actorUserId ?? null,
      action: options.action,
      targetType: 'Payment',
      targetId: payment.id,
      metadata: {
        invoiceId: invoice.id,
        studentId: invoice.studentId,
        amount: payment.amount,
        method: payment.method,
        receiptNo,
        reference: payment.providerRef,
        source: options.source,
        invoiceStatus,
      },
    })

    const updatedInvoice = await tx.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: invoiceInclude,
    })
    return { payment, invoice: updatedInvoice, alreadyProcessed: false }
  })
}

export async function initializePaystackPayment(
  actor: PaymentActor,
  invoiceId: string,
) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      school: true,
      student: { include: { user: { select: { id: true, name: true, email: true } } } },
      payments: { where: { status: 'SUCCESS' }, select: { amount: true } },
    },
  })
  if (!invoice) {
    throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found')
  }
  await assertInvoiceAccess(actor.userId, invoice)
  if (!(await getEffectiveModules(invoice.schoolId)).fees) {
    throw new AppError(403, 'MODULE_DISABLED', 'Fees is disabled for this school', {
      modules: ['fees'],
    })
  }

  const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0)
  const remaining = invoice.total - paid
  if (remaining <= 0) {
    throw new AppError(409, 'INVOICE_ALREADY_PAID', 'This invoice has already been paid in full')
  }

  let reference = ''
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `SAM-${invoice.id.slice(-6).toUpperCase()}-${randomBytes(4)
      .toString('hex')
      .toUpperCase()}`
    const clash = await prisma.payment.findUnique({
      where: { providerRef: candidate },
      select: { id: true },
    })
    if (!clash) {
      reference = candidate
      break
    }
  }
  if (!reference) {
    throw new AppError(500, 'REFERENCE_GENERATION_FAILED', 'Could not allocate a payment reference')
  }

  const payment = await prisma.payment.create({
    data: {
      schoolId: invoice.schoolId,
      invoiceId: invoice.id,
      studentId: invoice.studentId,
      amount: remaining,
      method: 'PAYSTACK',
      providerRef: reference,
      status: 'PENDING',
    },
  })

  const settings = asRecord(invoice.school.settings)
  const subaccount =
    typeof settings.paystackSubaccountCode === 'string' &&
    settings.paystackSubaccountCode.trim() !== ''
      ? settings.paystackSubaccountCode.trim()
      : undefined
  const callbackUrl = `${env.APP_URL.replace(/\/+$/, '')}/student/fees/callback`
  const provider = getPaymentProvider()

  try {
    const initialized = await provider.initializeTransaction({
      email: invoice.student.user.email
        ? buildStudentEmail(invoice.student.user.email, invoice.student.admissionNo, invoice.school.slug)
        : buildStudentEmail(null, invoice.student.admissionNo, invoice.school.slug),
      amountKobo: remaining * 100,
      reference,
      callbackUrl,
      subaccount,
      metadata: {
        invoiceId: invoice.id,
        schoolId: invoice.schoolId,
        studentId: invoice.studentId,
      },
    })

    await prisma.auditLog.create({
      data: {
        schoolId: invoice.schoolId,
        actorUserId: actor.userId,
        action: 'fee.paystack_initialized',
        targetType: 'Payment',
        targetId: payment.id,
        metadata: {
          invoiceId: invoice.id,
          reference,
          amount: remaining,
          amountKobo: remaining * 100,
          mock: env.PAYSTACK_MODE !== 'live',
        },
      },
    })

    return {
      authorizationUrl: initialized.authorizationUrl,
      reference,
      amount: remaining,
      accessCode: initialized.accessCode ?? null,
      paymentId: payment.id,
      provider: provider.name,
      mock: env.PAYSTACK_MODE !== 'live',
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Payment initialization failed'
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'FAILED', note: `Initialization failed: ${message}`.slice(0, 500) },
    })
    if (error instanceof AppError) throw error
    throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Could not start the payment. Please try again.')
  }
}

export async function verifyPaystackPayment(actor: PaymentActor, reference: string) {
  const payment = await prisma.payment.findUnique({
    where: { providerRef: reference },
    include: {
      invoice: {
        include: {
          school: true,
          student: {
            include: { user: { select: { id: true, name: true, email: true } } },
          },
          term: { include: { session: true } },
        },
      },
    },
  })
  if (!payment || payment.method !== 'PAYSTACK') {
    throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found')
  }
  await assertInvoiceAccess(actor.userId, payment.invoice)

  if (payment.status === 'SUCCESS') {
    const invoice = await loadSerializedInvoice(payment.invoiceId)
    return {
      status: 'SUCCESS' as const,
      alreadyProcessed: true,
      payment: serializePayment(payment),
      invoice: serializeInvoice(invoice),
    }
  }
  if (payment.status === 'FAILED') {
    const invoice = await loadSerializedInvoice(payment.invoiceId)
    return {
      status: 'FAILED' as const,
      alreadyProcessed: false,
      payment: serializePayment(payment),
      invoice: serializeInvoice(invoice),
    }
  }

  const provider = getPaymentProvider()
  const verification = await provider.verifyTransaction(reference)

  if (verification.status === 'success') {
    const expectedKobo = payment.amount * 100
    if (verification.amountKobo !== null && verification.amountKobo !== expectedKobo) {
      await prisma.$transaction(async (tx) => {
        await tx.payment.updateMany({
          where: { id: payment.id, status: 'PENDING' },
          data: {
            status: 'FAILED',
            note: `Amount mismatch: expected ${expectedKobo} kobo, provider reported ${verification.amountKobo} kobo`,
          },
        })
        await recordAudit(tx, {
          schoolId: payment.schoolId,
          actorUserId: actor.userId,
          action: 'fee.payment_failed',
          targetType: 'Payment',
          targetId: payment.id,
          metadata: {
            invoiceId: payment.invoiceId,
            reference,
            expectedKobo,
            providerAmountKobo: verification.amountKobo,
            source: 'verify',
          },
        })
      })
      const failedPayment = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
      const invoice = await loadSerializedInvoice(payment.invoiceId)
      return {
        status: 'FAILED' as const,
        alreadyProcessed: false,
        payment: serializePayment(failedPayment),
        invoice: serializeInvoice(invoice),
      }
    }

    const settled = await settleSuccessfulPayment(payment.id, {
      paidAt: new Date(),
      actorUserId: actor.userId,
      action: 'fee.paystack_settled',
      source: 'verify',
    })
    return {
      status: 'SUCCESS' as const,
      alreadyProcessed: settled.alreadyProcessed,
      payment: serializePayment(settled.payment),
      invoice: serializeInvoice(settled.invoice),
    }
  }

  if (verification.status === 'failed') {
    await prisma.$transaction(async (tx) => {
      await tx.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: {
          status: 'FAILED',
          note: `Payment verification failed (${verification.rawStatus ?? 'failed'})`,
        },
      })
      await recordAudit(tx, {
        schoolId: payment.schoolId,
        actorUserId: actor.userId,
        action: 'fee.payment_failed',
        targetType: 'Payment',
        targetId: payment.id,
        metadata: { invoiceId: payment.invoiceId, reference, source: 'verify' },
      })
    })
    const failedPayment = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
    const invoice = await loadSerializedInvoice(payment.invoiceId)
    return {
      status: 'FAILED' as const,
      alreadyProcessed: false,
      payment: serializePayment(failedPayment),
      invoice: serializeInvoice(invoice),
    }
  }

  const invoice = await loadSerializedInvoice(payment.invoiceId)
  return {
    status: 'PENDING' as const,
    alreadyProcessed: false,
    payment: serializePayment(payment),
    invoice: serializeInvoice(invoice),
  }
}

export function verifyPaystackSignature(rawBody: Buffer, signature: string | undefined): boolean {
  if (!signature) return false
  const expected = createHmac('sha512', env.PAYSTACK_SECRET_KEY).update(rawBody).digest('hex')
  const expectedBuffer = Buffer.from(expected, 'utf8')
  const providedBuffer = Buffer.from(signature.trim().toLowerCase(), 'utf8')
  if (expectedBuffer.length !== providedBuffer.length) return false
  return timingSafeEqual(expectedBuffer, providedBuffer)
}

async function handleBillingPaymentWebhook(reference: string, amountKobo: number) {
  const billingPayment = await prisma.billingPayment.findUnique({
    where: { providerRef: reference },
    include: { invoice: { select: { status: true } } },
  })
  if (!billingPayment || billingPayment.method !== 'PAYSTACK') {
    return { received: true, ignored: true }
  }
  if (billingPayment.status === 'SUCCESS') {
    return {
      received: true,
      duplicate: true,
      billingPaymentId: billingPayment.id,
    }
  }
  if (billingPayment.status !== 'PENDING') {
    return { received: true, ignored: true }
  }
  if (billingPayment.invoice.status !== 'OPEN') {
    return { received: true, ignored: true }
  }

  const expectedKobo = billingPayment.amount * 100
  if (amountKobo !== expectedKobo) {
    await prisma.$transaction(async (tx) => {
      await tx.billingPayment.updateMany({
        where: { id: billingPayment.id, status: 'PENDING' },
        data: {
          status: 'FAILED',
          note: `Webhook amount mismatch: expected ${expectedKobo} kobo, got ${amountKobo} kobo`,
        },
      })
      await recordAudit(tx, {
        schoolId: billingPayment.schoolId,
        actorUserId: null,
        action: 'billing.payment_failed',
        targetType: 'BillingPayment',
        targetId: billingPayment.id,
        metadata: {
          invoiceId: billingPayment.invoiceId,
          reference,
          expectedKobo,
          webhookAmountKobo: amountKobo,
          source: 'webhook',
        },
      })
    })
    return { received: true, failed: true, billingPaymentId: billingPayment.id }
  }

  try {
    const settled = await markInvoicePaid(billingPayment.invoiceId, {
      method: 'PAYSTACK',
      reference,
      amount: billingPayment.amount,
      paidAt: new Date(),
      recordedByUserId: null,
      source: 'webhook',
    })
    return {
      received: true,
      settled: !settled.alreadyProcessed,
      duplicate: settled.alreadyProcessed,
      billingPaymentId: billingPayment.id,
      invoiceId: settled.invoice.id,
    }
  } catch (error) {
    if (error instanceof AppError && error.code === 'INVOICE_NOT_OPEN') {
      return { received: true, ignored: true }
    }
    throw error
  }
}

export async function handlePaystackWebhook(rawBody: Buffer, signature: string | undefined) {
  if (!verifyPaystackSignature(rawBody, signature)) {
    throw new AppError(401, 'INVALID_SIGNATURE', 'Invalid Paystack webhook signature')
  }

  let payload: {
    event?: unknown
    data?: { reference?: unknown; amount?: unknown; status?: unknown }
  }
  try {
    payload = JSON.parse(rawBody.toString('utf8')) as typeof payload
  } catch {
    throw new AppError(400, 'INVALID_PAYLOAD', 'Webhook body must be valid JSON')
  }

  if (typeof payload.event !== 'string') {
    throw new AppError(400, 'INVALID_PAYLOAD', 'Webhook event is required')
  }
  if (payload.event !== 'charge.success') {
    return { received: true, ignored: true }
  }

  const data = payload.data ?? {}
  const reference = typeof data.reference === 'string' ? data.reference : null
  const amount =
    typeof data.amount === 'number'
      ? data.amount
      : typeof data.amount === 'string' && data.amount.trim() !== ''
        ? Number(data.amount)
        : null
  if (!reference || amount === null || !Number.isFinite(amount)) {
    return { received: true, ignored: true }
  }
  if (typeof data.status === 'string' && data.status !== 'success') {
    return { received: true, ignored: true }
  }

  const payment = await prisma.payment.findUnique({ where: { providerRef: reference } })
  if (!payment || payment.method !== 'PAYSTACK') {
    return handleBillingPaymentWebhook(reference, amount)
  }
  if (payment.status === 'SUCCESS') {
    return { received: true, duplicate: true, paymentId: payment.id }
  }
  if (payment.status !== 'PENDING') {
    return { received: true, ignored: true }
  }

  const expectedKobo = payment.amount * 100
  if (amount !== expectedKobo) {
    await prisma.$transaction(async (tx) => {
      await tx.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: {
          status: 'FAILED',
          note: `Webhook amount mismatch: expected ${expectedKobo} kobo, got ${amount} kobo`,
        },
      })
      await recordAudit(tx, {
        schoolId: payment.schoolId,
        actorUserId: null,
        action: 'fee.payment_failed',
        targetType: 'Payment',
        targetId: payment.id,
        metadata: {
          invoiceId: payment.invoiceId,
          reference,
          expectedKobo,
          webhookAmountKobo: amount,
          source: 'webhook',
        },
      })
    })
    return { received: true, failed: true, paymentId: payment.id }
  }

  const settled = await settleSuccessfulPayment(payment.id, {
    paidAt: new Date(),
    actorUserId: null,
    action: 'fee.paystack_settled',
    source: 'webhook',
  })
  return {
    received: true,
    settled: !settled.alreadyProcessed,
    duplicate: settled.alreadyProcessed,
    paymentId: payment.id,
  }
}
