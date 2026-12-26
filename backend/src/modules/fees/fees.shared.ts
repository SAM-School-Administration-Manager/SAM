import type { InvoiceStatus, Payment, Prisma } from '@prisma/client'
import { env } from '../../config/env.js'
import { buildFeeReceiptTemplate } from '../../lib/notifications/templates.js'

export const invoiceInclude = {
  student: {
    include: {
      user: { select: { id: true, name: true, email: true } },
      classArm: { select: { id: true, level: true, arm: true } },
    },
  },
  term: { include: { session: { select: { id: true, name: true } } } },
  lines: {
    include: { feeItem: { select: { id: true, name: true } } },
    orderBy: { id: 'asc' as const },
  },
  payments: { orderBy: { createdAt: 'desc' as const } },
} as const

export type InvoiceWithRelations = Prisma.InvoiceGetPayload<{
  include: typeof invoiceInclude
}>

export type Tx = Prisma.TransactionClient

export function formatClassLabel(level: string, arm: string): string {
  return arm ? `${level} ${arm}` : level
}

export function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export function formatNaira(amount: number): string {
  return `NGN ${new Intl.NumberFormat('en-NG').format(amount)}`
}

export function serializePayment(payment: Payment) {
  return {
    id: payment.id,
    schoolId: payment.schoolId,
    invoiceId: payment.invoiceId,
    studentId: payment.studentId,
    amount: payment.amount,
    method: payment.method,
    providerRef: payment.providerRef,
    reference: payment.reference,
    status: payment.status,
    paidAt: payment.paidAt,
    recordedBy: payment.recordedBy,
    receiptNo: payment.receiptNo,
    note: payment.note,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  }
}

export function sumSuccessfulPayments(payments: Array<{ amount: number; status: string }>): number {
  return payments
    .filter((payment) => payment.status === 'SUCCESS')
    .reduce((sum, payment) => sum + payment.amount, 0)
}

export function serializeInvoice(invoice: InvoiceWithRelations) {
  const paid = sumSuccessfulPayments(invoice.payments)
  const balance = Math.max(0, invoice.total - paid)
  return {
    id: invoice.id,
    schoolId: invoice.schoolId,
    studentId: invoice.studentId,
    termId: invoice.termId,
    total: invoice.total,
    status: invoice.status,
    dueDate: invoice.dueDate,
    paid,
    balance,
    createdAt: invoice.createdAt,
    updatedAt: invoice.updatedAt,
    student: {
      id: invoice.student.id,
      userId: invoice.student.userId,
      admissionNo: invoice.student.admissionNo,
      fullName: invoice.student.user.name,
      email: invoice.student.user.email,
      classArmId: invoice.student.classArmId,
      classLabel: invoice.student.classArm
        ? formatClassLabel(invoice.student.classArm.level, invoice.student.classArm.arm)
        : null,
    },
    term: {
      id: invoice.term.id,
      name: invoice.term.name,
      sessionId: invoice.term.session.id,
      sessionName: invoice.term.session.name,
      startsAt: invoice.term.startsAt,
      endsAt: invoice.term.endsAt,
    },
    lines: invoice.lines.map((line) => ({
      id: line.id,
      feeItemId: line.feeItemId,
      description: line.description,
      amount: line.amount,
      feeItem: line.feeItem ? { id: line.feeItem.id, name: line.feeItem.name } : null,
    })),
    lineCount: invoice.lines.length,
    payments: invoice.payments.map(serializePayment),
  }
}

export async function recomputeInvoiceStatus(
  tx: Tx,
  invoiceId: string,
  total: number,
): Promise<InvoiceStatus> {
  const aggregate = await tx.payment.aggregate({
    where: { invoiceId, status: 'SUCCESS' },
    _sum: { amount: true },
  })
  const paid = aggregate._sum.amount ?? 0
  const status: InvoiceStatus = paid >= total ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID'
  await tx.invoice.update({ where: { id: invoiceId }, data: { status } })
  return status
}

export function schoolShortCode(slug: string): string {
  const code = slug.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6)
  return code || 'SCH'
}

/**
 * Generates a globally unique receipt number of the form
 * `RCPT-<school short code>-<sequence>`. Scans existing receipts for the school
 * and checks uniqueness globally before returning.
 */
export async function generateReceiptNo(
  tx: Tx,
  schoolId: string,
  schoolSlug: string,
): Promise<string> {
  const prefix = `RCPT-${schoolShortCode(schoolSlug)}-`
  const existing = await tx.payment.findMany({
    where: { schoolId, receiptNo: { startsWith: prefix } },
    select: { receiptNo: true },
  })
  let maxSequence = 0
  for (const row of existing) {
    if (!row.receiptNo) continue
    const suffix = row.receiptNo.slice(prefix.length)
    const parsed = Number(suffix)
    if (Number.isInteger(parsed) && parsed > maxSequence) maxSequence = parsed
  }
  let next = maxSequence + 1
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = `${prefix}${String(next).padStart(4, '0')}`
    const clash = await tx.payment.findUnique({ where: { receiptNo: candidate }, select: { id: true } })
    if (!clash) return candidate
    next += 1
  }
  return `${prefix}${Date.now().toString(36).toUpperCase()}`
}

export function generateManualProviderRef(): string {
  const random = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0')
    .toUpperCase()
  return `MAN-${Date.now().toString(36).toUpperCase()}-${random}`
}

export type PaymentSideEffectContext = {
  school: { id: string; name: string; slug: string }
  student: {
    userId: string
    admissionNo: string
    name: string
    email: string | null
  }
  invoice: {
    id: string
    termId: string
    termName: string
    sessionName: string
    total: number
  }
  payment: Payment
  /** Remaining balance after this payment, included in receipt text. */
  balanceAfter: number
}

/**
 * Creates the student in-app notification and enqueues outbox receipt messages
 * to every verified channel linked to the student. Outbox rows are deduped by
 * payment id so a replay cannot enqueue duplicates.
 */
export async function recordPaymentSideEffects(
  tx: Tx,
  context: PaymentSideEffectContext,
): Promise<void> {
  const { school, student, invoice, payment } = context
  const receiptNo = payment.receiptNo ?? ''
  const amountText = formatNaira(payment.amount)
  const paidAtText = (payment.paidAt ?? new Date()).toISOString().slice(0, 10)

  await tx.notification.create({
    data: {
      userId: student.userId,
      schoolId: school.id,
      type: 'FEE_PAYMENT',
      title: `Payment received — ${receiptNo}`,
      body: `We received ${amountText} for ${invoice.termName} (${invoice.sessionName}) fees. Receipt ${receiptNo}. Outstanding balance: ${formatNaira(context.balanceAfter)}.`,
      link: '/student/fees',
    },
  })

  const links = await tx.channelLink.findMany({
    where: {
      userId: student.userId,
      verifiedAt: { not: null },
      channel: { schoolId: school.id, verifiedAt: { not: null } },
    },
    include: { channel: true },
  })
  if (links.length === 0) return

  const preference = await tx.notificationPreference.findUnique({
    where: { userId: student.userId },
    select: { feeReceipts: true },
  })
  if (preference && preference.feeReceipts === false) return

  const baseUrl = env.APP_URL.replace(/\/+$/, '')
  const rows: Prisma.OutboxMessageCreateManyInput[] = links.map((link) => {
    const provider = link.channel.type
    const rendered = buildFeeReceiptTemplate({
      schoolName: school.name,
      studentName: student.name,
      amountText,
      termName: invoice.termName,
      sessionName: invoice.sessionName,
      receiptNo,
      method: payment.method,
      paidAtText,
      invoiceTotalText: formatNaira(invoice.total),
      balanceText: formatNaira(context.balanceAfter),
      provider,
      portalUrl: `${baseUrl}/student/fees`,
      payload: {
        paymentId: payment.id,
        invoiceId: invoice.id,
        receiptNo,
        amount: payment.amount,
        method: payment.method,
        studentId: payment.studentId,
        admissionNo: student.admissionNo,
      },
    })
    return {
      schoolId: school.id,
      kind: 'FEE_RECEIPT',
      recipientUserId: student.userId,
      channelId: link.channelId,
      provider,
      recipient: link.channel.value,
      subject: rendered.subject,
      body: rendered.text,
      payload: rendered.payload,
      dedupeKey: `fee-receipt:${payment.id}:user:${student.userId}:channel:${link.channelId}`,
    }
  })

  await tx.outboxMessage.createMany({ data: rows, skipDuplicates: true })
}
