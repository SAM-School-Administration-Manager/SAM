import type { FeePayment, FeeRrr, Prisma } from '@prisma/client'
import { env } from '../../config/env.js'

export type Tx = Prisma.TransactionClient

export const scheduleInclude = {
  term: { include: { session: { select: { id: true, name: true, type: true, feesEnabled: true } } } },
  classArm: { select: { id: true, level: true, arm: true, sessionId: true } },
  publishedBy: { select: { id: true, name: true } },
} as const

export const scheduleListInclude = {
  term: { select: { id: true, name: true, sessionId: true } },
  classArm: { select: { id: true, level: true, arm: true } },
  publishedBy: { select: { id: true, name: true } },
} as const

export const termFeeInclude = {
  student: {
    include: {
      user: { select: { id: true, name: true, email: true, phone: true } },
    },
  },
  term: {
    include: {
      session: { select: { id: true, name: true, type: true, feesEnabled: true } },
    },
  },
  classArm: { select: { id: true, level: true, arm: true } },
  schedule: { select: { id: true, amount: true, status: true } },
  rrrs: { orderBy: { createdAt: 'desc' as const } },
  payments: { orderBy: { paidAt: 'desc' as const } },
} as const

export type ScheduleWithRelations = Prisma.TermFeeScheduleGetPayload<{
  include: typeof scheduleInclude
}>

export type ScheduleListRow = Prisma.TermFeeScheduleGetPayload<{
  include: typeof scheduleListInclude
}>

export type TermFeeWithRelations = Prisma.StudentTermFeeGetPayload<{
  include: typeof termFeeInclude
}>

export function formatClassLabel(level: string, arm: string): string {
  return arm ? `${level} ${arm}` : level
}

export function formatNaira(amount: number): string {
  return `NGN ${new Intl.NumberFormat('en-NG').format(amount)}`
}

export function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export function schoolShortCode(slug: string): string {
  const code = slug.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6)
  return code || 'SCH'
}

export function slipPath(token: string): string {
  return `/fees/slip/${token}`
}

export function slipUrl(token: string): string {
  return `${env.APP_URL.replace(/\/+$/, '')}${slipPath(token)}`
}

export function serializeFeeSchedule(schedule: ScheduleWithRelations) {
  return {
    id: schedule.id,
    schoolId: schedule.schoolId,
    termId: schedule.termId,
    classArmId: schedule.classArmId,
    amount: schedule.amount,
    status: schedule.status,
    publishedAt: schedule.publishedAt,
    publishedById: schedule.publishedById,
    publishedBy: schedule.publishedBy
      ? { id: schedule.publishedBy.id, name: schedule.publishedBy.name }
      : null,
    createdAt: schedule.createdAt,
    updatedAt: schedule.updatedAt,
    term: {
      id: schedule.term.id,
      name: schedule.term.name,
      startsAt: schedule.term.startsAt,
      endsAt: schedule.term.endsAt,
      isCurrent: schedule.term.isCurrent,
      sessionId: schedule.term.session.id,
      sessionName: schedule.term.session.name,
      sessionType: schedule.term.session.type,
      feesEnabled: schedule.term.session.feesEnabled,
    },
    classArm: {
      id: schedule.classArm.id,
      level: schedule.classArm.level,
      arm: schedule.classArm.arm,
      label: formatClassLabel(schedule.classArm.level, schedule.classArm.arm),
    },
    classLabel: formatClassLabel(schedule.classArm.level, schedule.classArm.arm),
  }
}

export function serializeScheduleListRow(schedule: ScheduleListRow) {
  return {
    id: schedule.id,
    schoolId: schedule.schoolId,
    termId: schedule.termId,
    classArmId: schedule.classArmId,
    amount: schedule.amount,
    status: schedule.status,
    publishedAt: schedule.publishedAt,
    publishedById: schedule.publishedById,
    publishedBy: schedule.publishedBy
      ? { id: schedule.publishedBy.id, name: schedule.publishedBy.name }
      : null,
    createdAt: schedule.createdAt,
    updatedAt: schedule.updatedAt,
    term: {
      id: schedule.term.id,
      name: schedule.term.name,
      sessionId: schedule.term.sessionId,
    },
    classArm: {
      id: schedule.classArm.id,
      level: schedule.classArm.level,
      arm: schedule.classArm.arm,
      label: formatClassLabel(schedule.classArm.level, schedule.classArm.arm),
    },
    classLabel: formatClassLabel(schedule.classArm.level, schedule.classArm.arm),
  }
}

export function serializeFeeRrr(rrr: FeeRrr) {
  return {
    id: rrr.id,
    schoolId: rrr.schoolId,
    studentId: rrr.studentId,
    studentTermFeeId: rrr.studentTermFeeId,
    rrr: rrr.rrr,
    orderId: rrr.orderId,
    amount: rrr.amount,
    status: rrr.status,
    provider: rrr.provider,
    slipToken: rrr.slipToken,
    slipPath: slipPath(rrr.slipToken),
    slipUrl: slipUrl(rrr.slipToken),
    expiresAt: rrr.expiresAt,
    lastCheckedAt: rrr.lastCheckedAt,
    paidAt: rrr.paidAt,
    createdAt: rrr.createdAt,
    updatedAt: rrr.updatedAt,
  }
}

export function serializeFeePayment(payment: FeePayment) {
  return {
    id: payment.id,
    schoolId: payment.schoolId,
    studentId: payment.studentId,
    studentTermFeeId: payment.studentTermFeeId,
    feeRrrId: payment.feeRrrId,
    rrr: payment.rrr,
    amount: payment.amount,
    status: payment.status,
    receiptNo: payment.receiptNo,
    paidAt: payment.paidAt,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  }
}

export function serializeTermFee(termFee: TermFeeWithRelations) {
  const paid = termFee.payments.reduce((sum, payment) => sum + payment.amount, 0)
  const outstanding = Math.max(0, termFee.amount - paid)
  const latestRrr = termFee.rrrs[0] ?? null
  return {
    id: termFee.id,
    schoolId: termFee.schoolId,
    studentId: termFee.studentId,
    termId: termFee.termId,
    classArmId: termFee.classArmId,
    scheduleId: termFee.scheduleId,
    amount: termFee.amount,
    paid,
    outstanding,
    status: outstanding === 0 ? ('PAID' as const) : ('UNPAID' as const),
    student: {
      id: termFee.student.id,
      userId: termFee.student.userId,
      admissionNo: termFee.student.admissionNo,
      fullName: termFee.student.user.name,
      email: termFee.student.user.email,
      phone: termFee.student.phone,
      status: termFee.student.status,
    },
    term: {
      id: termFee.term.id,
      name: termFee.term.name,
      startsAt: termFee.term.startsAt,
      endsAt: termFee.term.endsAt,
      isCurrent: termFee.term.isCurrent,
      sessionId: termFee.term.session.id,
      sessionName: termFee.term.session.name,
      sessionType: termFee.term.session.type,
      feesEnabled: termFee.term.session.feesEnabled,
    },
    classArm: {
      id: termFee.classArm.id,
      level: termFee.classArm.level,
      arm: termFee.classArm.arm,
      label: formatClassLabel(termFee.classArm.level, termFee.classArm.arm),
    },
    classLabel: formatClassLabel(termFee.classArm.level, termFee.classArm.arm),
    schedule: termFee.schedule,
    rrr: latestRrr ? serializeFeeRrr(latestRrr) : null,
    rrrs: termFee.rrrs.map(serializeFeeRrr),
    payments: termFee.payments.map(serializeFeePayment),
    createdAt: termFee.createdAt,
    updatedAt: termFee.updatedAt,
  }
}

/**
 * Generates a globally unique receipt number of the form
 * `RCPT-<school short code>-<sequence>` for school-fee payments.
 */
export async function generateReceiptNo(
  tx: Tx,
  schoolId: string,
  schoolSlug: string,
): Promise<string> {
  const prefix = `RCPT-${schoolShortCode(schoolSlug)}-`
  const existing = await tx.feePayment.findMany({
    where: { schoolId, receiptNo: { startsWith: prefix } },
    select: { receiptNo: true },
  })
  let maxSequence = 0
  for (const row of existing) {
    const suffix = row.receiptNo.slice(prefix.length)
    const parsed = Number(suffix)
    if (Number.isInteger(parsed) && parsed > maxSequence) maxSequence = parsed
  }
  let next = maxSequence + 1
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = `${prefix}${String(next).padStart(4, '0')}`
    const clash = await tx.feePayment.findUnique({
      where: { receiptNo: candidate },
      select: { id: true },
    })
    if (!clash) return candidate
    next += 1
  }
  return `${prefix}${Date.now().toString(36).toUpperCase()}`
}
