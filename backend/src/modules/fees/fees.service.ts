import { randomBytes } from 'node:crypto'
import type { FeeRrr, MembershipRole, Prisma } from '@prisma/client'
import ExcelJS from 'exceljs'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { buildFeeReceiptTemplate, buildFeeRrrTemplate } from '../../lib/notifications/templates.js'
import { prisma } from '../../lib/prisma.js'
import { getEffectiveModules } from '../../lib/schoolModules.js'
import { decryptSecretBox, encryptSecretBox } from '../../lib/secretBox.js'
import { logger } from '../../lib/logger.js'
import {
  createLiveRemitaAdapter,
  createMockRemitaAdapter,
  type RemitaAdapter,
  type RemitaCredentials,
  type RemitaMode,
} from './remita.adapter.js'
import {
  asRecord,
  formatClassLabel,
  formatNaira,
  generateReceiptNo,
  scheduleInclude,
  scheduleListInclude,
  serializeFeePayment,
  serializeFeeRrr,
  serializeFeeSchedule,
  serializeScheduleListRow,
  serializeTermFee,
  slipPath,
  slipUrl,
  termFeeInclude,
} from './fees.shared.js'
import type {
  CreateFeeScheduleInput,
  FeesSummaryQuery,
  FeeScheduleListQuery,
  PaymentsListQuery,
  PlatformFeeScheduleOverrideInput,
  PublicFeeRequestInput,
  RemitaSettingsInput,
  StudentFeeListQuery,
  UpdateFeeScheduleInput,
} from './fees.schemas.js'

const RRR_VALIDITY_DAYS = 90
const DAY_MS = 24 * 60 * 60 * 1000

export const PUBLIC_FEE_REQUEST_MESSAGE =
  'If the details match a student record, the RRR will be sent to the registered email address and phone number.'

type SchoolSummary = { id: string; name: string; slug: string }

// ---------------------------------------------------------------------------
// Remita settings & adapter selection
// ---------------------------------------------------------------------------

type StoredRemitaPayload = Partial<RemitaCredentials>

function readStoredPayload(encryptedPayload: string): StoredRemitaPayload {
  try {
    const value = decryptSecretBox<StoredRemitaPayload>(encryptedPayload)
    return value && typeof value === 'object' ? value : {}
  } catch {
    throw new AppError(
      500,
      'REMITA_CREDENTIALS_UNREADABLE',
      'Stored Remita credentials could not be read. Re-enter the school Remita settings.',
    )
  }
}

function hasCompleteCredentials(payload: StoredRemitaPayload): payload is RemitaCredentials {
  return Boolean(
    typeof payload.merchantId === 'string' &&
      payload.merchantId.trim() !== '' &&
      typeof payload.serviceTypeId === 'string' &&
      payload.serviceTypeId.trim() !== '' &&
      typeof payload.apiKey === 'string' &&
      payload.apiKey.trim() !== '',
  )
}

async function loadStoredRemitaCredentials(
  schoolId: string,
): Promise<{ mode: RemitaMode; credentials: RemitaCredentials | null; updatedAt: Date | null }> {
  const row = await prisma.remitaCredential.findUnique({ where: { schoolId } })
  if (!row) return { mode: 'MOCK', credentials: null, updatedAt: null }
  const payload = readStoredPayload(row.encryptedPayload)
  return {
    mode: row.mode,
    credentials: hasCompleteCredentials(payload)
      ? {
          merchantId: payload.merchantId.trim(),
          serviceTypeId: payload.serviceTypeId.trim(),
          apiKey: payload.apiKey.trim(),
        }
      : null,
    updatedAt: row.updatedAt,
  }
}

export async function getRemitaSettings(schoolId: string) {
  const { mode, credentials, updatedAt } = await loadStoredRemitaCredentials(schoolId)
  return {
    mode,
    configured: mode === 'MOCK' ? updatedAt !== null : credentials !== null,
    updatedAt,
  }
}

export async function updateRemitaSettings(
  schoolId: string,
  actorUserId: string,
  input: RemitaSettingsInput,
) {
  const existing = await prisma.remitaCredential.findUnique({ where: { schoolId } })
  const existingPayload = existing ? readStoredPayload(existing.encryptedPayload) : {}

  const next: StoredRemitaPayload = {
    merchantId: input.merchantId ?? existingPayload.merchantId?.trim() ?? '',
    serviceTypeId: input.serviceTypeId ?? existingPayload.serviceTypeId?.trim() ?? '',
    apiKey: input.apiKey ?? existingPayload.apiKey?.trim() ?? '',
  }

  if (input.mode === 'LIVE' && !hasCompleteCredentials(next)) {
    const details: Array<{ path: string; message: string }> = []
    if (!next.merchantId) {
      details.push({ path: 'merchantId', message: 'Merchant ID is required for live Remita' })
    }
    if (!next.serviceTypeId) {
      details.push({
        path: 'serviceTypeId',
        message: 'Service Type ID is required for live Remita',
      })
    }
    if (!next.apiKey) {
      details.push({ path: 'apiKey', message: 'API key is required for live Remita' })
    }
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details)
  }

  const encryptedPayload = encryptSecretBox(next)
  await prisma.$transaction(async (tx) => {
    await tx.remitaCredential.upsert({
      where: { schoolId },
      create: {
        schoolId,
        mode: input.mode,
        encryptedPayload,
        updatedById: actorUserId,
      },
      update: {
        mode: input.mode,
        encryptedPayload,
        updatedById: actorUserId,
      },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'remita.settings_updated',
      targetType: 'RemitaCredential',
      targetId: schoolId,
      metadata: {
        mode: input.mode,
        configured:
          input.mode === 'MOCK' ? true : hasCompleteCredentials(next),
      },
    })
  })

  return getRemitaSettings(schoolId)
}

async function resolveRemitaAdapter(
  schoolId: string,
  provider?: string | null,
): Promise<RemitaAdapter> {
  const stored = await loadStoredRemitaCredentials(schoolId)
  if (provider === 'LIVE') {
    if (!stored.credentials) {
      throw new AppError(
        409,
        'REMITA_NOT_CONFIGURED',
        'Connect the school Remita merchant account before using live RRRs.',
      )
    }
    return createLiveRemitaAdapter(stored.credentials)
  }
  if (provider === 'MOCK') {
    return createMockRemitaAdapter()
  }
  if (stored.mode === 'LIVE') {
    if (!stored.credentials) {
      throw new AppError(
        409,
        'REMITA_NOT_CONFIGURED',
        'Connect the school Remita merchant account before generating RRRs.',
      )
    }
    return createLiveRemitaAdapter(stored.credentials)
  }
  return createMockRemitaAdapter()
}

// ---------------------------------------------------------------------------
// Fee schedules (per term, per class arm)
// ---------------------------------------------------------------------------

async function loadSchedule(schoolId: string, scheduleId: string) {
  const schedule = await prisma.termFeeSchedule.findFirst({
    where: { id: scheduleId, schoolId },
    include: scheduleInclude,
  })
  if (!schedule) {
    throw new AppError(404, 'FEE_SCHEDULE_NOT_FOUND', 'Fee schedule not found')
  }
  return schedule
}

export async function listFeeSchedules(schoolId: string, query: FeeScheduleListQuery) {
  const schedules = await prisma.termFeeSchedule.findMany({
    where: {
      schoolId,
      ...(query.termId ? { termId: query.termId } : {}),
      ...(query.classArmId ? { classArmId: query.classArmId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.sessionId ? { term: { sessionId: query.sessionId } } : {}),
    },
    include: scheduleListInclude,
    orderBy: [{ termId: 'asc' }, { classArmId: 'asc' }],
  })
  return { schedules: schedules.map(serializeScheduleListRow) }
}

export async function listSchedulesForPlatform(schoolId: string, query: FeeScheduleListQuery) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  return listFeeSchedules(schoolId, query)
}

export async function createFeeSchedule(
  schoolId: string,
  actorUserId: string,
  input: CreateFeeScheduleInput,
) {
  const [term, classArm, publishedCount, existing] = await Promise.all([
    prisma.term.findFirst({
      where: { id: input.termId, schoolId },
      include: { session: { select: { id: true, name: true, feesEnabled: true } } },
    }),
    prisma.classArm.findFirst({
      where: { id: input.classArmId, schoolId },
      select: { id: true, sessionId: true },
    }),
    prisma.termFeeSchedule.count({
      where: { schoolId, termId: input.termId, status: 'PUBLISHED' },
    }),
    prisma.termFeeSchedule.findUnique({
      where: {
        termId_classArmId: { termId: input.termId, classArmId: input.classArmId },
      },
      select: { id: true },
    }),
  ])
  if (!term) {
    throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
  }
  if (!term.session.feesEnabled) {
    throw new AppError(
      409,
      'FEES_DISABLED_FOR_SESSION',
      'School fees are not enabled for this session',
    )
  }
  if (!classArm) {
    throw new AppError(404, 'CLASS_NOT_FOUND', 'Class not found')
  }
  if (classArm.sessionId !== term.sessionId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { path: 'classArmId', message: 'Class does not belong to the term session' },
    ])
  }
  if (publishedCount > 0) {
    throw new AppError(
      409,
      'TERM_FEES_LOCKED',
      'Fees for this term are already published and locked. Contact platform support for a correction.',
    )
  }
  if (existing) {
    throw new AppError(
      409,
      'FEE_SCHEDULE_EXISTS',
      'A fee schedule already exists for this class and term',
    )
  }

  const created = await prisma.$transaction(async (tx) => {
    const schedule = await tx.termFeeSchedule.create({
      data: {
        schoolId,
        termId: input.termId,
        classArmId: input.classArmId,
        amount: input.amount,
      },
      include: scheduleInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'fee_schedule.created',
      targetType: 'TermFeeSchedule',
      targetId: schedule.id,
      metadata: {
        termId: schedule.termId,
        classArmId: schedule.classArmId,
        amount: schedule.amount,
      },
    })
    return schedule
  })

  return { schedule: serializeFeeSchedule(created) }
}

export async function updateFeeSchedule(
  schoolId: string,
  actorUserId: string,
  scheduleId: string,
  input: UpdateFeeScheduleInput,
) {
  const existing = await prisma.termFeeSchedule.findFirst({
    where: { id: scheduleId, schoolId },
  })
  if (!existing) {
    throw new AppError(404, 'FEE_SCHEDULE_NOT_FOUND', 'Fee schedule not found')
  }
  if (existing.status === 'PUBLISHED') {
    throw new AppError(
      409,
      'FEE_SCHEDULE_LOCKED',
      'Published fee schedules are locked. Contact platform support for a correction.',
    )
  }

  const updated = await prisma.$transaction(async (tx) => {
    const schedule = await tx.termFeeSchedule.update({
      where: { id: existing.id },
      data: { amount: input.amount! },
      include: scheduleInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'fee_schedule.updated',
      targetType: 'TermFeeSchedule',
      targetId: schedule.id,
      metadata: {
        termId: schedule.termId,
        classArmId: schedule.classArmId,
        beforeAmount: existing.amount,
        afterAmount: schedule.amount,
      },
    })
    return schedule
  })

  return { schedule: serializeFeeSchedule(updated) }
}

export async function deleteFeeSchedule(
  schoolId: string,
  actorUserId: string,
  scheduleId: string,
) {
  const existing = await prisma.termFeeSchedule.findFirst({
    where: { id: scheduleId, schoolId },
  })
  if (!existing) {
    throw new AppError(404, 'FEE_SCHEDULE_NOT_FOUND', 'Fee schedule not found')
  }
  if (existing.status === 'PUBLISHED') {
    throw new AppError(
      409,
      'FEE_SCHEDULE_LOCKED',
      'Published fee schedules are locked and cannot be deleted',
    )
  }
  await prisma.$transaction(async (tx) => {
    await tx.termFeeSchedule.delete({ where: { id: existing.id } })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'fee_schedule.deleted',
      targetType: 'TermFeeSchedule',
      targetId: existing.id,
      metadata: {
        termId: existing.termId,
        classArmId: existing.classArmId,
        amount: existing.amount,
      },
    })
  })
}

export async function publishTermFees(
  schoolId: string,
  actorUserId: string,
  termId: string,
) {
  const term = await prisma.term.findFirst({
    where: { id: termId, schoolId },
    include: { session: { select: { id: true, name: true, feesEnabled: true } } },
  })
  if (!term) {
    throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
  }
  if (!term.session.feesEnabled) {
    throw new AppError(
      409,
      'FEES_DISABLED_FOR_SESSION',
      'School fees are not enabled for this session',
    )
  }

  const result = await prisma.$transaction(async (tx) => {
    const schedules = await tx.termFeeSchedule.findMany({
      where: { schoolId, termId: term.id },
      include: scheduleInclude,
    })
    if (schedules.length === 0) {
      throw new AppError(
        400,
        'NO_FEE_SCHEDULES',
        'Add at least one class fee schedule for this term before publishing',
      )
    }
    const drafts = schedules.filter((schedule) => schedule.status === 'DRAFT')
    if (drafts.length === 0) {
      return { publishedCount: 0, schedules }
    }
    const publishedAt = new Date()
    await tx.termFeeSchedule.updateMany({
      where: { schoolId, termId: term.id, status: 'DRAFT' },
      data: {
        status: 'PUBLISHED',
        publishedAt,
        publishedById: actorUserId,
      },
    })
    const updated = await tx.termFeeSchedule.findMany({
      where: { schoolId, termId: term.id },
      include: scheduleInclude,
      orderBy: [{ createdAt: 'asc' }],
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'fee_schedules.published',
      targetType: 'Term',
      targetId: term.id,
      metadata: {
        termId: term.id,
        sessionId: term.session.id,
        publishedCount: drafts.length,
        classArmIds: drafts.map((schedule) => schedule.classArmId),
      },
    })
    return { publishedCount: drafts.length, schedules: updated }
  })

  return {
    termId: term.id,
    term: {
      id: term.id,
      name: term.name,
      sessionId: term.session.id,
      sessionName: term.session.name,
    },
    publishedCount: result.publishedCount,
    schedules: result.schedules.map(serializeFeeSchedule),
  }
}

export async function overrideFeeSchedule(
  schoolId: string,
  actorUserId: string,
  scheduleId: string,
  input: PlatformFeeScheduleOverrideInput,
) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  const existing = await prisma.termFeeSchedule.findFirst({
    where: { id: scheduleId, schoolId },
  })
  if (!existing) {
    throw new AppError(404, 'FEE_SCHEDULE_NOT_FOUND', 'Fee schedule not found')
  }
  const paymentCount = await prisma.feePayment.count({
    where: { studentTermFee: { scheduleId: existing.id } },
  })
  if (paymentCount > 0) {
    throw new AppError(
      409,
      'FEE_SCHEDULE_HAS_PAYMENTS',
      'This fee schedule already has recorded payments and cannot be corrected in place',
    )
  }

  const updated = await prisma.$transaction(async (tx) => {
    const schedule = await tx.termFeeSchedule.update({
      where: { id: existing.id },
      data: { amount: input.amount },
      include: scheduleInclude,
    })
    const updatedTermFees = await tx.studentTermFee.updateMany({
      where: { schoolId, scheduleId: existing.id },
      data: { amount: input.amount },
    })
    const activeRrrs = await tx.feeRrr.findMany({
      where: {
        schoolId,
        status: 'ACTIVE',
        studentTermFee: { scheduleId: existing.id },
      },
      select: { id: true },
    })
    if (activeRrrs.length > 0) {
      await tx.feeRrr.updateMany({
        where: { id: { in: activeRrrs.map((rrr) => rrr.id) } },
        data: { status: 'REPLACED', lastCheckedAt: new Date() },
      })
    }
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'fee_schedule.platform_overridden',
      targetType: 'TermFeeSchedule',
      targetId: schedule.id,
      metadata: {
        termId: schedule.termId,
        classArmId: schedule.classArmId,
        beforeAmount: existing.amount,
        afterAmount: schedule.amount,
        reason: input.reason,
        updatedStudentTermFees: updatedTermFees.count,
        replacedRrrs: activeRrrs.length,
      },
    })
    return schedule
  })

  return { schedule: serializeFeeSchedule(updated) }
}

// ---------------------------------------------------------------------------
// Lazy term-fee materialization & RRR generation
// ---------------------------------------------------------------------------

type MaterializedTermFee = {
  termFeeId: string
  student: {
    id: string
    userId: string
    admissionNo: string
    phone: string
    status: string
    user: { id: string; name: string; email: string | null; phone: string | null }
  }
  term: {
    id: string
    name: string
    session: { id: string; name: string; type: string; feesEnabled: boolean }
  }
  scheduleId: string
  amount: number
  classArmId: string
}

async function materializeStudentTermFee(
  schoolId: string,
  studentId: string,
  termId: string,
): Promise<MaterializedTermFee> {
  return prisma.$transaction(async (tx) => {
    const student = await tx.studentProfile.findFirst({
      where: { id: studentId, schoolId },
      include: { user: { select: { id: true, name: true, email: true, phone: true } } },
    })
    if (!student) {
      throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found')
    }
    if (student.status !== 'ACTIVE') {
      throw new AppError(409, 'STUDENT_INACTIVE', 'Student is not active')
    }
    const term = await tx.term.findFirst({
      where: { id: termId, schoolId },
      include: { session: { select: { id: true, name: true, type: true, feesEnabled: true } } },
    })
    if (!term) {
      throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
    }
    if (!term.session.feesEnabled) {
      throw new AppError(
        409,
        'FEES_DISABLED_FOR_SESSION',
        'School fees are not enabled for this session',
      )
    }
    const enrollment = await tx.studentEnrollment.findUnique({
      where: { studentId_sessionId: { studentId: student.id, sessionId: term.sessionId } },
    })
    if (!enrollment) {
      throw new AppError(
        409,
        'STUDENT_NOT_ENROLLED',
        'Student is not enrolled in the session of this term',
      )
    }
    const schedule = await tx.termFeeSchedule.findUnique({
      where: { termId_classArmId: { termId: term.id, classArmId: enrollment.classArmId } },
    })
    if (!schedule || schedule.status !== 'PUBLISHED') {
      throw new AppError(
        409,
        'FEE_NOT_PUBLISHED',
        'Fees for this term and class are not published yet',
      )
    }
    let termFee = await tx.studentTermFee.findUnique({
      where: { studentId_termId: { studentId: student.id, termId: term.id } },
    })
    if (!termFee) {
      termFee = await tx.studentTermFee.create({
        data: {
          schoolId,
          studentId: student.id,
          termId: term.id,
          classArmId: enrollment.classArmId,
          scheduleId: schedule.id,
          amount: schedule.amount,
        },
      })
    }
    return {
      termFeeId: termFee.id,
      student,
      term: {
        id: term.id,
        name: term.name,
        session: term.session,
      },
      scheduleId: schedule.id,
      amount: termFee.amount,
      classArmId: termFee.classArmId,
    }
  })
}

async function loadSerializedTermFee(schoolId: string, termFeeId: string) {
  const termFee = await prisma.studentTermFee.findFirstOrThrow({
    where: { id: termFeeId, schoolId },
    include: termFeeInclude,
  })
  return serializeTermFee(termFee)
}

async function generateOrderId(schoolId: string, termFeeId: string): Promise<string> {
  const school = await prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { slug: true },
  })
  const short = school.slug.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) || 'SCH'
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = `SAM-${short}-${termFeeId.slice(-6).toUpperCase()}-${randomBytes(4)
      .toString('hex')
      .toUpperCase()}`
    const clash = await prisma.feeRrr.findUnique({
      where: { orderId: candidate },
      select: { id: true },
    })
    if (!clash) return candidate
  }
  throw new AppError(500, 'ORDER_ID_GENERATION_FAILED', 'Could not allocate an RRR order ID')
}

async function enqueueRrrNotification(
  tx: Prisma.TransactionClient,
  context: {
    school: SchoolSummary
    student: MaterializedTermFee['student']
    term: MaterializedTermFee['term']
    rrr: { id: string; rrr: string; amount: number; expiresAt: Date | null; slipToken: string }
  },
) {
  const { school, student, term, rrr } = context
  const amountText = formatNaira(rrr.amount)
  const expiresAtText = rrr.expiresAt
    ? rrr.expiresAt.toISOString().slice(0, 10)
    : 'No expiry'
  const link = slipUrl(rrr.slipToken)

  await tx.notification.create({
    data: {
      userId: student.userId,
      schoolId: school.id,
      type: 'FEE_PAYMENT',
      title: `Fee RRR generated — ${rrr.rrr}`,
      body: `A Remita RRR (${rrr.rrr}) for ${amountText} was generated for ${term.name} (${term.session.name}) school fees. View the slip: ${link}`,
      link: '/student/fees',
    },
  })

  const email = student.user.email?.trim() || null
  const phone = student.phone?.trim() || student.user.phone?.trim() || null
  const payload: Prisma.InputJsonObject = {
    rrrId: rrr.id,
    rrr: rrr.rrr,
    amount: rrr.amount,
    studentId: student.id,
    admissionNo: student.admissionNo,
    termId: term.id,
    sessionId: term.session.id,
    slipPath: slipPath(rrr.slipToken),
  }
  const rows: Prisma.OutboxMessageCreateManyInput[] = []
  if (email) {
    const rendered = buildFeeRrrTemplate({
      schoolName: school.name,
      studentName: student.user.name,
      amountText,
      termName: term.name,
      sessionName: term.session.name,
      rrr: rrr.rrr,
      expiresAtText,
      slipUrl: link,
      provider: 'EMAIL',
      payload,
    })
    rows.push({
      schoolId: school.id,
      kind: 'FEE_RRR',
      recipientUserId: student.userId,
      provider: 'EMAIL',
      recipient: email,
      subject: rendered.subject,
      body: rendered.text,
      payload: rendered.payload,
      dedupeKey: `fee-rrr:${rrr.id}:email`,
    })
  }
  if (phone) {
    const rendered = buildFeeRrrTemplate({
      schoolName: school.name,
      studentName: student.user.name,
      amountText,
      termName: term.name,
      sessionName: term.session.name,
      rrr: rrr.rrr,
      expiresAtText,
      slipUrl: link,
      provider: 'SMS',
      payload,
    })
    rows.push({
      schoolId: school.id,
      kind: 'FEE_RRR',
      recipientUserId: student.userId,
      provider: 'SMS',
      recipient: phone,
      subject: null,
      body: rendered.text,
      payload: rendered.payload,
      dedupeKey: `fee-rrr:${rrr.id}:sms`,
    })
  }
  if (rows.length > 0) {
    await tx.outboxMessage.createMany({ data: rows, skipDuplicates: true })
  }
}

export async function ensureFeeRrrForStudentTerm(
  schoolId: string,
  studentId: string,
  termId: string,
  options: { actorUserId?: string | null } = {},
) {
  const context = await materializeStudentTermFee(schoolId, studentId, termId)
  const existing = await prisma.feeRrr.findFirst({
    where: { schoolId, studentTermFeeId: context.termFeeId, status: 'ACTIVE' },
    orderBy: { createdAt: 'desc' },
  })

  if (existing) {
    const now = new Date()
    if (existing.expiresAt && existing.expiresAt.getTime() <= now.getTime()) {
      await prisma.feeRrr.updateMany({
        where: { id: existing.id, status: 'ACTIVE' },
        data: { status: 'EXPIRED', lastCheckedAt: now },
      })
    } else if (existing.amount !== context.amount) {
      await prisma.feeRrr.updateMany({
        where: { id: existing.id, status: 'ACTIVE' },
        data: { status: 'REPLACED', lastCheckedAt: now },
      })
    } else {
      return {
        rrr: serializeFeeRrr(existing),
        termFee: await loadSerializedTermFee(schoolId, context.termFeeId),
        reused: true,
      }
    }
  }

  const school = await prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { id: true, name: true, slug: true },
  })
  const adapter = await resolveRemitaAdapter(schoolId)
  const orderId = await generateOrderId(schoolId, context.termFeeId)
  const studentEmail =
    context.student.user.email?.trim() || `${context.student.admissionNo.toLowerCase()}@student.local`
  const studentPhone =
    context.student.phone?.trim() || context.student.user.phone?.trim() || ''
  const created = await adapter.createRrr({
    orderId,
    amount: context.amount,
    payerName: context.student.user.name,
    payerEmail: studentEmail,
    payerPhone: studentPhone,
    description: `${school.name} — ${context.term.name} (${context.term.session.name}) school fees for ${context.student.admissionNo}`,
  })

  const expiresAt = new Date(Date.now() + RRR_VALIDITY_DAYS * DAY_MS)
  const rrr = await prisma.$transaction(async (tx) => {
    const row = await tx.feeRrr.create({
      data: {
        schoolId,
        studentId: context.student.id,
        studentTermFeeId: context.termFeeId,
        rrr: created.rrr,
        orderId,
        amount: context.amount,
        status: 'ACTIVE',
        provider: adapter.mode,
        slipToken: randomBytes(32).toString('base64url'),
        expiresAt,
      },
    })
    await enqueueRrrNotification(tx, {
      school,
      student: context.student,
      term: context.term,
      rrr: row,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId: options.actorUserId ?? null,
      action: 'fee_rrr.created',
      targetType: 'FeeRrr',
      targetId: row.id,
      metadata: {
        rrr: row.rrr,
        orderId: row.orderId,
        studentId: row.studentId,
        studentTermFeeId: row.studentTermFeeId,
        termId: context.term.id,
        sessionId: context.term.session.id,
        amount: row.amount,
        provider: row.provider,
      },
    })
    return row
  })

  return {
    rrr: serializeFeeRrr(rrr),
    termFee: await loadSerializedTermFee(schoolId, context.termFeeId),
    reused: false,
  }
}

// ---------------------------------------------------------------------------
// Settlement, sync, cancel and replacement
// ---------------------------------------------------------------------------

export async function settleFeeRrr(
  schoolId: string,
  rrrId: string,
  options: { paidAt?: Date; actorUserId?: string | null; source: string },
) {
  const result = await prisma.$transaction(async (tx) => {
    const rrr = await tx.feeRrr.findFirst({
      where: { id: rrrId, schoolId },
      include: {
        school: { select: { id: true, name: true, slug: true } },
        student: {
          include: { user: { select: { id: true, name: true, email: true, phone: true } } },
        },
        studentTermFee: {
          include: {
            term: { include: { session: { select: { id: true, name: true } } } },
            classArm: { select: { id: true, level: true, arm: true } },
          },
        },
      },
    })
    if (!rrr) {
      throw new AppError(404, 'RRR_NOT_FOUND', 'RRR not found')
    }
    const existingPayment = await tx.feePayment.findUnique({
      where: { feeRrrId: rrr.id },
    })
    if (existingPayment) {
      return { rrr, payment: existingPayment, alreadyProcessed: true }
    }
    if (rrr.status === 'CANCELLED' || rrr.status === 'REPLACED') {
      throw new AppError(409, 'RRR_NOT_PAYABLE', 'This RRR has been cancelled or replaced')
    }

    const paidAt = options.paidAt ?? new Date()
    const receiptNo = await generateReceiptNo(tx, schoolId, rrr.school.slug)
    const payment = await tx.feePayment.create({
      data: {
        schoolId,
        studentId: rrr.studentId,
        studentTermFeeId: rrr.studentTermFeeId,
        feeRrrId: rrr.id,
        rrr: rrr.rrr,
        amount: rrr.amount,
        status: 'SUCCESS',
        receiptNo,
        paidAt,
      },
    })
    const updatedRrr = await tx.feeRrr.update({
      where: { id: rrr.id },
      data: { status: 'PAID', paidAt, lastCheckedAt: new Date() },
    })
    await tx.feeRrr.updateMany({
      where: {
        schoolId,
        studentTermFeeId: rrr.studentTermFeeId,
        id: { not: rrr.id },
        status: 'ACTIVE',
      },
      data: { status: 'REPLACED', lastCheckedAt: new Date() },
    })

    const { student, studentTermFee } = rrr
    const term = studentTermFee.term
    const amountText = formatNaira(rrr.amount)
    const classLabel = formatClassLabel(
      studentTermFee.classArm.level,
      studentTermFee.classArm.arm,
    )
    await tx.notification.create({
      data: {
        userId: student.userId,
        schoolId,
        type: 'FEE_PAYMENT',
        title: `Payment received — ${receiptNo}`,
        body: `We received ${amountText} for ${term.name} (${term.session.name}) school fees (${classLabel}). Receipt ${receiptNo}.`,
        link: '/student/fees',
      },
    })

    const email = student.user.email?.trim() || null
    const phone = student.phone?.trim() || student.user.phone?.trim() || null
    const portalUrl = `${env.APP_URL.replace(/\/+$/, '')}/student/fees`
    const payload: Prisma.InputJsonObject = {
      paymentId: payment.id,
      rrrId: rrr.id,
      rrr: rrr.rrr,
      receiptNo,
      amount: rrr.amount,
      studentId: student.id,
      admissionNo: student.admissionNo,
    }
    const rows: Prisma.OutboxMessageCreateManyInput[] = []
    if (email) {
      const rendered = buildFeeReceiptTemplate({
        schoolName: rrr.school.name,
        studentName: student.user.name,
        amountText,
        termName: term.name,
        sessionName: term.session.name,
        receiptNo,
        method: 'REMITA',
        paidAtText: paidAt.toISOString().slice(0, 10),
        invoiceTotalText: amountText,
        balanceText: formatNaira(0),
        provider: 'EMAIL',
        portalUrl,
        payload,
      })
      rows.push({
        schoolId,
        kind: 'FEE_RECEIPT',
        recipientUserId: student.userId,
        provider: 'EMAIL',
        recipient: email,
        subject: rendered.subject,
        body: rendered.text,
        payload: rendered.payload,
        dedupeKey: `fee-receipt:${payment.id}:email`,
      })
    }
    if (phone) {
      const rendered = buildFeeReceiptTemplate({
        schoolName: rrr.school.name,
        studentName: student.user.name,
        amountText,
        termName: term.name,
        sessionName: term.session.name,
        receiptNo,
        method: 'REMITA',
        paidAtText: paidAt.toISOString().slice(0, 10),
        invoiceTotalText: amountText,
        balanceText: formatNaira(0),
        provider: 'SMS',
        portalUrl,
        payload,
      })
      rows.push({
        schoolId,
        kind: 'FEE_RECEIPT',
        recipientUserId: student.userId,
        provider: 'SMS',
        recipient: phone,
        subject: null,
        body: rendered.text,
        payload: rendered.payload,
        dedupeKey: `fee-receipt:${payment.id}:sms`,
      })
    }
    if (rows.length > 0) {
      await tx.outboxMessage.createMany({ data: rows, skipDuplicates: true })
    }

    await recordAudit(tx, {
      schoolId,
      actorUserId: options.actorUserId ?? null,
      action: 'fee.payment_recorded',
      targetType: 'FeePayment',
      targetId: payment.id,
      metadata: {
        rrrId: rrr.id,
        rrr: rrr.rrr,
        studentId: rrr.studentId,
        studentTermFeeId: rrr.studentTermFeeId,
        termId: term.id,
        sessionId: term.session.id,
        amount: rrr.amount,
        receiptNo,
        provider: rrr.provider,
        source: options.source,
      },
    })
    return { rrr: updatedRrr, payment, alreadyProcessed: false }
  })

  return {
    rrr: serializeFeeRrr(result.rrr),
    payment: serializeFeePayment(result.payment),
    alreadyProcessed: result.alreadyProcessed,
  }
}

async function findRrrForSchool(schoolId: string, rrrId: string) {
  const rrr = await prisma.feeRrr.findFirst({ where: { id: rrrId, schoolId } })
  if (!rrr) {
    throw new AppError(404, 'RRR_NOT_FOUND', 'RRR not found')
  }
  return rrr
}

export async function syncFeeRrr(
  schoolId: string,
  actorUserId: string | null,
  rrrId: string,
) {
  const rrr = await findRrrForSchool(schoolId, rrrId)
  if (rrr.status === 'PAID') {
    const payment = await prisma.feePayment.findUnique({ where: { feeRrrId: rrr.id } })
    return {
      rrr: serializeFeeRrr(rrr),
      payment: payment ? serializeFeePayment(payment) : null,
      synced: false,
    }
  }
  if (rrr.status === 'CANCELLED' || rrr.status === 'REPLACED') {
    return { rrr: serializeFeeRrr(rrr), payment: null, synced: false }
  }

  const adapter = await resolveRemitaAdapter(schoolId, rrr.provider)
  const result = await adapter.checkRrrStatus(rrr.rrr)
  const now = new Date()
  const expired = Boolean(rrr.expiresAt && rrr.expiresAt.getTime() <= now.getTime())

  if (result.status === 'PAID') {
    const settled = await settleFeeRrr(schoolId, rrr.id, {
      paidAt: result.paidAt ?? now,
      actorUserId,
      source: 'status',
    })
    return {
      rrr: settled.rrr,
      payment: settled.payment,
      synced: true,
    }
  }
  if (result.status === 'FAILED') {
    const updated = await prisma.feeRrr.update({
      where: { id: rrr.id },
      data: { status: 'CANCELLED', lastCheckedAt: now },
    })
    await recordAudit(prisma, {
      schoolId,
      actorUserId,
      action: 'fee_rrr.status_synced',
      targetType: 'FeeRrr',
      targetId: rrr.id,
      metadata: { rrr: rrr.rrr, status: 'CANCELLED', providerStatus: result.rawStatus },
    })
    return { rrr: serializeFeeRrr(updated), payment: null, synced: true }
  }
  if (result.status === 'PENDING') {
    const updated = await prisma.feeRrr.update({
      where: { id: rrr.id },
      data: {
        ...(expired ? { status: 'EXPIRED' as const } : {}),
        lastCheckedAt: now,
      },
    })
    return { rrr: serializeFeeRrr(updated), payment: null, synced: true }
  }
  const updated = await prisma.feeRrr.update({
    where: { id: rrr.id },
    data: { lastCheckedAt: now },
  })
  return { rrr: serializeFeeRrr(updated), payment: null, synced: false }
}

export async function cancelFeeRrr(
  schoolId: string,
  actorUserId: string | null,
  rrrId: string,
) {
  const rrr = await findRrrForSchool(schoolId, rrrId)
  if (rrr.status === 'PAID') {
    throw new AppError(409, 'RRR_ALREADY_PAID', 'A paid RRR cannot be cancelled')
  }
  if (rrr.status !== 'ACTIVE') {
    return { rrr: serializeFeeRrr(rrr) }
  }
  const adapter = await resolveRemitaAdapter(schoolId, rrr.provider)
  await adapter.cancelRrr(rrr.rrr)
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.feeRrr.update({
      where: { id: rrr.id },
      data: { status: 'CANCELLED', lastCheckedAt: new Date() },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'fee_rrr.cancelled',
      targetType: 'FeeRrr',
      targetId: rrr.id,
      metadata: { rrr: rrr.rrr, studentId: rrr.studentId, amount: rrr.amount },
    })
    return row
  })
  return { rrr: serializeFeeRrr(updated) }
}

export async function replaceFeeRrr(
  schoolId: string,
  actorUserId: string | null,
  rrrId: string,
) {
  const rrr = await prisma.feeRrr.findFirst({
    where: { id: rrrId, schoolId },
    include: { studentTermFee: { select: { termId: true } } },
  })
  if (!rrr) {
    throw new AppError(404, 'RRR_NOT_FOUND', 'RRR not found')
  }
  if (rrr.status === 'PAID') {
    throw new AppError(409, 'RRR_ALREADY_PAID', 'A paid RRR cannot be replaced')
  }

  let replaced: FeeRrr = rrr
  if (rrr.status === 'ACTIVE') {
    const adapter = await resolveRemitaAdapter(schoolId, rrr.provider)
    await adapter.cancelRrr(rrr.rrr)
    replaced = await prisma.$transaction(async (tx) => {
      const row = await tx.feeRrr.update({
        where: { id: rrr.id },
        data: { status: 'REPLACED', lastCheckedAt: new Date() },
      })
      await recordAudit(tx, {
        schoolId,
        actorUserId,
        action: 'fee_rrr.replaced',
        targetType: 'FeeRrr',
        targetId: rrr.id,
        metadata: {
          oldRrrId: rrr.id,
          oldRrr: rrr.rrr,
          studentId: rrr.studentId,
          amount: rrr.amount,
        },
      })
      return row
    })
  }

  const next = await ensureFeeRrrForStudentTerm(
    schoolId,
    rrr.studentId,
    rrr.studentTermFee.termId,
    { actorUserId },
  )
  return {
    replaced: serializeFeeRrr(replaced),
    rrr: next.rrr,
    termFee: next.termFee,
  }
}

export async function mockPayFeeRrr(
  schoolId: string,
  actorUserId: string | null,
  rrrId: string,
  options: { studentUserId?: string } = {},
) {
  const rrr = await prisma.feeRrr.findFirst({
    where: { id: rrrId, schoolId },
    include: { student: { select: { userId: true } } },
  })
  if (!rrr) {
    throw new AppError(404, 'RRR_NOT_FOUND', 'RRR not found')
  }
  if (options.studentUserId && rrr.student.userId !== options.studentUserId) {
    throw new AppError(404, 'RRR_NOT_FOUND', 'RRR not found')
  }
  if (rrr.provider !== 'MOCK') {
    throw new AppError(
      409,
      'MOCK_PAYMENT_UNAVAILABLE',
      'Only mock RRRs can be settled with the simulator',
    )
  }
  if (rrr.status === 'PAID') {
    const settled = await settleFeeRrr(schoolId, rrr.id, { actorUserId, source: 'mock' })
    return settled
  }
  if (rrr.status !== 'ACTIVE') {
    throw new AppError(409, 'RRR_NOT_PAYABLE', 'This RRR is no longer active')
  }
  if (rrr.expiresAt && rrr.expiresAt.getTime() <= Date.now()) {
    await prisma.feeRrr.update({
      where: { id: rrr.id },
      data: { status: 'EXPIRED', lastCheckedAt: new Date() },
    })
    throw new AppError(409, 'RRR_EXPIRED', 'This RRR has expired. Request a new one.')
  }
  return settleFeeRrr(schoolId, rrr.id, { actorUserId, source: 'mock' })
}

// ---------------------------------------------------------------------------
// Student views & public slip / request flows
// ---------------------------------------------------------------------------

async function getStudentProfileForUser(schoolId: string, userId: string) {
  const profile = await prisma.studentProfile.findFirst({
    where: { schoolId, userId },
    include: { user: { select: { id: true, name: true, email: true, phone: true } } },
  })
  if (!profile) {
    throw new AppError(404, 'STUDENT_PROFILE_NOT_FOUND', 'Student profile not found for this school')
  }
  return profile
}

export async function getMyFees(schoolId: string, userId: string) {
  const profile = await getStudentProfileForUser(schoolId, userId)
  const enrollments = await prisma.studentEnrollment.findMany({
    where: { schoolId, studentId: profile.id },
    include: {
      session: { select: { id: true, name: true, type: true, feesEnabled: true } },
      classArm: { select: { id: true, level: true, arm: true } },
    },
    orderBy: { createdAt: 'asc' },
  })

  const schedules = await prisma.termFeeSchedule.findMany({
    where: {
      schoolId,
      status: 'PUBLISHED',
      classArmId: { in: enrollments.map((enrollment) => enrollment.classArmId) },
      term: {
        session: { feesEnabled: true },
      },
    },
    include: {
      term: {
        include: { session: { select: { id: true, name: true, type: true, feesEnabled: true } } },
      },
      classArm: { select: { id: true, level: true, arm: true } },
    },
  })
  const relevantSchedules = schedules.filter((schedule) =>
    enrollments.some(
      (enrollment) =>
        enrollment.sessionId === schedule.term.sessionId &&
        enrollment.classArmId === schedule.classArmId,
    ),
  )
  const termIds = relevantSchedules.map((schedule) => schedule.termId)
  const existingTermFees =
    termIds.length > 0
      ? await prisma.studentTermFee.findMany({
          where: { schoolId, studentId: profile.id, termId: { in: termIds } },
          include: termFeeInclude,
        })
      : []
  const termFeeByTermId = new Map(existingTermFees.map((item) => [item.termId, item]))

  const termFees = relevantSchedules
    .map((schedule) => {
      const existing = termFeeByTermId.get(schedule.termId)
      if (existing) return serializeTermFee(existing)
      const enrollment = enrollments.find(
        (item) =>
          item.sessionId === schedule.term.sessionId && item.classArmId === schedule.classArmId,
      )!
      const label = formatClassLabel(enrollment.classArm.level, enrollment.classArm.arm)
      return {
        id: null,
        schoolId,
        studentId: profile.id,
        termId: schedule.termId,
        classArmId: schedule.classArmId,
        scheduleId: schedule.id,
        amount: schedule.amount,
        paid: 0,
        outstanding: schedule.amount,
        status: 'UNPAID' as const,
        student: {
          id: profile.id,
          userId: profile.userId,
          admissionNo: profile.admissionNo,
          fullName: profile.user.name,
          email: profile.user.email,
          phone: profile.phone,
          status: profile.status,
        },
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
          label,
        },
        classLabel: label,
        schedule: { id: schedule.id, amount: schedule.amount, status: schedule.status },
        rrr: null,
        rrrs: [],
        payments: [],
        createdAt: null,
        updatedAt: null,
      }
    })
    .sort((a, b) => {
      const aStart = a.term.startsAt ? new Date(a.term.startsAt).getTime() : 0
      const bStart = b.term.startsAt ? new Date(b.term.startsAt).getTime() : 0
      if (aStart !== bStart) return bStart - aStart
      return a.term.name.localeCompare(b.term.name)
    })

  const payments = await prisma.feePayment.findMany({
    where: { schoolId, studentId: profile.id },
    include: {
      feeRrr: true,
      studentTermFee: {
        include: {
          term: { include: { session: { select: { id: true, name: true } } } },
          classArm: { select: { id: true, level: true, arm: true } },
        },
      },
    },
    orderBy: { paidAt: 'desc' },
  })

  const billed = termFees.reduce((sum, item) => sum + item.amount, 0)
  const paid = termFees.reduce((sum, item) => sum + item.paid, 0)
  const outstanding = termFees.reduce((sum, item) => sum + item.outstanding, 0)
  const paidCount = termFees.filter((item) => item.status === 'PAID').length

  return {
    student: {
      id: profile.id,
      admissionNo: profile.admissionNo,
      fullName: profile.user.name,
      email: profile.user.email,
      phone: profile.phone,
    },
    enrollments: enrollments.map((enrollment) => ({
      id: enrollment.id,
      sessionId: enrollment.sessionId,
      session: enrollment.session,
      classArmId: enrollment.classArmId,
      classArm: {
        ...enrollment.classArm,
        label: formatClassLabel(enrollment.classArm.level, enrollment.classArm.arm),
      },
      classLabel: formatClassLabel(enrollment.classArm.level, enrollment.classArm.arm),
    })),
    termFees,
    summary: {
      totalTerms: termFees.length,
      paidTerms: paidCount,
      unpaidTerms: termFees.length - paidCount,
      totals: { billed, paid, outstanding },
    },
    payments: payments.map((payment) => ({
      ...serializeFeePayment(payment),
      termId: payment.studentTermFee.termId,
      termName: payment.studentTermFee.term.name,
      sessionId: payment.studentTermFee.term.session.id,
      sessionName: payment.studentTermFee.term.session.name,
      classLabel: formatClassLabel(
        payment.studentTermFee.classArm.level,
        payment.studentTermFee.classArm.arm,
      ),
    })),
  }
}

export async function requestMyFeeRrr(schoolId: string, userId: string, termId: string) {
  const profile = await getStudentProfileForUser(schoolId, userId)
  return ensureFeeRrrForStudentTerm(schoolId, profile.id, termId, { actorUserId: userId })
}

export async function syncMyFeeRrr(schoolId: string, userId: string, rrrId: string) {
  const profile = await getStudentProfileForUser(schoolId, userId)
  const rrr = await prisma.feeRrr.findFirst({
    where: { id: rrrId, schoolId, studentId: profile.id },
    select: { id: true },
  })
  if (!rrr) {
    throw new AppError(404, 'RRR_NOT_FOUND', 'RRR not found')
  }
  return syncFeeRrr(schoolId, userId, rrrId)
}

export async function requestStudentFeeRrr(
  schoolId: string,
  actorUserId: string,
  studentId: string,
  termId: string,
) {
  return ensureFeeRrrForStudentTerm(schoolId, studentId, termId, { actorUserId })
}

function buildStudentFeeWhere(
  schoolId: string,
  query: FeesSummaryQuery & { status?: 'PAID' | 'UNPAID'; search?: string },
): Prisma.StudentTermFeeWhereInput {
  return {
    schoolId,
    ...(query.termId ? { termId: query.termId } : {}),
    ...(query.classArmId ? { classArmId: query.classArmId } : {}),
    ...(query.sessionId ? { term: { sessionId: query.sessionId } } : {}),
    ...(query.status === 'PAID'
      ? { payments: { some: {} } }
      : query.status === 'UNPAID'
        ? { payments: { none: {} } }
        : {}),
    ...(query.search
      ? {
          student: {
            OR: [
              { admissionNo: { contains: query.search, mode: 'insensitive' } },
              { user: { name: { contains: query.search, mode: 'insensitive' } } },
            ],
          },
        }
      : {}),
  }
}

export async function listStudentFees(schoolId: string, query: StudentFeeListQuery) {
  const where = buildStudentFeeWhere(schoolId, query)
  const [total, termFees] = await Promise.all([
    prisma.studentTermFee.count({ where }),
    prisma.studentTermFee.findMany({
      where,
      include: termFeeInclude,
      orderBy: [{ createdAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ])
  return {
    studentFees: termFees.map(serializeTermFee),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
  }
}

export async function getFeesSummary(schoolId: string, query: FeesSummaryQuery) {
  const termFees = await prisma.studentTermFee.findMany({
    where: buildStudentFeeWhere(schoolId, query),
    select: {
      amount: true,
      payments: { select: { amount: true } },
    },
  })
  let billed = 0
  let collected = 0
  let paidCount = 0
  for (const termFee of termFees) {
    const paid = termFee.payments.reduce((sum, payment) => sum + payment.amount, 0)
    billed += termFee.amount
    collected += paid
    if (paid >= termFee.amount) paidCount += 1
  }
  return {
    counts: {
      total: termFees.length,
      paid: paidCount,
      unpaid: termFees.length - paidCount,
    },
    totals: {
      billed,
      collected,
      outstanding: Math.max(0, billed - collected),
    },
  }
}

const paymentListInclude = {
  feeRrr: true,
  student: { include: { user: { select: { name: true } } } },
  studentTermFee: {
    include: {
      term: { include: { session: { select: { id: true, name: true } } } },
      classArm: { select: { id: true, level: true, arm: true } },
    },
  },
} as const

type PaymentWithRelations = Prisma.FeePaymentGetPayload<{ include: typeof paymentListInclude }>

function serializePaymentRow(payment: PaymentWithRelations) {
  return {
    ...serializeFeePayment(payment),
    student: {
      id: payment.student.id,
      admissionNo: payment.student.admissionNo,
      fullName: payment.student.user.name,
    },
    term: {
      id: payment.studentTermFee.term.id,
      name: payment.studentTermFee.term.name,
      sessionId: payment.studentTermFee.term.session.id,
      sessionName: payment.studentTermFee.term.session.name,
    },
    classArm: {
      ...payment.studentTermFee.classArm,
      label: formatClassLabel(
        payment.studentTermFee.classArm.level,
        payment.studentTermFee.classArm.arm,
      ),
    },
    classLabel: formatClassLabel(
      payment.studentTermFee.classArm.level,
      payment.studentTermFee.classArm.arm,
    ),
    provider: payment.feeRrr.provider,
  }
}

export async function listFeePayments(schoolId: string, query: PaymentsListQuery) {
  const where: Prisma.FeePaymentWhereInput = {
    schoolId,
    ...(query.termId ? { studentTermFee: { termId: query.termId } } : {}),
    ...(query.sessionId
      ? { studentTermFee: { term: { sessionId: query.sessionId } } }
      : {}),
    ...(query.search
      ? {
          OR: [
            { receiptNo: { contains: query.search, mode: 'insensitive' } },
            { rrr: { contains: query.search, mode: 'insensitive' } },
            { student: { admissionNo: { contains: query.search, mode: 'insensitive' } } },
            { student: { user: { name: { contains: query.search, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  }
  const [total, payments] = await Promise.all([
    prisma.feePayment.count({ where }),
    prisma.feePayment.findMany({
      where,
      include: paymentListInclude,
      orderBy: [{ paidAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ])
  return {
    payments: payments.map(serializePaymentRow),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
  }
}

export async function exportFeePaymentsExcel(schoolId: string, actorUserId: string) {
  const payments = await prisma.feePayment.findMany({
    where: { schoolId },
    include: paymentListInclude,
    orderBy: [{ createdAt: 'desc' }],
    take: 10_000,
  })
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'SAM'
  workbook.title = 'Fee payments'
  const sheet = workbook.addWorksheet('Payments')
  sheet.columns = [
    { header: 'Receipt No', key: 'receiptNo', width: 20 },
    { header: 'Admission No', key: 'admissionNo', width: 16 },
    { header: 'Student', key: 'student', width: 28 },
    { header: 'Class', key: 'className', width: 16 },
    { header: 'Term', key: 'term', width: 18 },
    { header: 'Session', key: 'session', width: 14 },
    { header: 'RRR', key: 'rrr', width: 18 },
    { header: 'Amount (NGN)', key: 'amount', width: 14 },
    { header: 'Provider', key: 'provider', width: 10 },
    { header: 'Paid At', key: 'paidAt', width: 20 },
    { header: 'Recorded At', key: 'createdAt', width: 20 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  for (const payment of payments) {
    const row = serializePaymentRow(payment)
    sheet.addRow({
      receiptNo: row.receiptNo,
      admissionNo: row.student.admissionNo,
      student: row.student.fullName,
      className: row.classLabel,
      term: row.term.name,
      session: row.term.sessionName,
      rrr: row.rrr,
      amount: row.amount,
      provider: row.provider,
      paidAt: row.paidAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    })
  }
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'fee.payments_exported',
    targetType: 'School',
    targetId: schoolId,
    metadata: { count: payments.length },
  })
  return { buffer, fileName: 'fees-payments.xlsx' }
}

export async function getFeePaymentReceipt(
  schoolId: string,
  actor: { userId: string; role: MembershipRole },
  paymentId: string,
) {
  const payment = await prisma.feePayment.findFirst({
    where: { id: paymentId, schoolId },
    include: {
      feeRrr: true,
      student: {
        include: { user: { select: { name: true, email: true } } },
      },
      studentTermFee: {
        include: {
          term: { include: { session: { select: { id: true, name: true } } } },
          classArm: { select: { id: true, level: true, arm: true } },
        },
      },
    },
  })
  if (!payment) {
    throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found')
  }
  if (actor.role === 'STUDENT') {
    const profile = await prisma.studentProfile.findUnique({
      where: { userId: actor.userId },
      select: { id: true, schoolId: true },
    })
    if (!profile || profile.schoolId !== schoolId || profile.id !== payment.studentId) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found')
    }
  }
  const school = await prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { id: true, name: true, slug: true, settings: true },
  })
  const settings = asRecord(school.settings)
  return {
    receiptNo: payment.receiptNo,
    issuedAt: payment.paidAt,
    payment: {
      ...serializeFeePayment(payment),
      provider: payment.feeRrr.provider,
    },
    student: {
      id: payment.student.id,
      admissionNo: payment.student.admissionNo,
      fullName: payment.student.user.name,
      email: payment.student.user.email,
    },
    term: {
      id: payment.studentTermFee.term.id,
      name: payment.studentTermFee.term.name,
      sessionId: payment.studentTermFee.term.session.id,
      sessionName: payment.studentTermFee.term.session.name,
    },
    classArm: {
      id: payment.studentTermFee.classArm.id,
      level: payment.studentTermFee.classArm.level,
      arm: payment.studentTermFee.classArm.arm,
      label: formatClassLabel(
        payment.studentTermFee.classArm.level,
        payment.studentTermFee.classArm.arm,
      ),
    },
    school: {
      id: school.id,
      name: school.name,
      slug: school.slug,
      logoUrl: typeof settings.logoUrl === 'string' && settings.logoUrl ? settings.logoUrl : null,
      address: typeof settings.address === 'string' && settings.address ? settings.address : null,
      motto: typeof settings.motto === 'string' && settings.motto ? settings.motto : null,
    },
  }
}

export async function getPublicFeesConfig(schoolSlug: string) {
  const slug = schoolSlug.trim().toLowerCase()
  const school = await prisma.school.findUnique({
    where: { slug },
    select: { id: true, name: true, slug: true, status: true },
  })
  if (!school || school.status !== 'ACTIVE') {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  const modules = await getEffectiveModules(school.id)
  if (!modules.sessionsFees) {
    return {
      enabled: false,
      school: { name: school.name, slug: school.slug },
      sessions: [],
    }
  }
  const sessions = await prisma.academicSession.findMany({
    where: {
      schoolId: school.id,
      feesEnabled: true,
      terms: {
        some: { feeSchedules: { some: { status: 'PUBLISHED' } } },
      },
    },
    select: {
      id: true,
      name: true,
      type: true,
      terms: {
        where: { feeSchedules: { some: { status: 'PUBLISHED' } } },
        select: { id: true, name: true, isCurrent: true, startsAt: true, endsAt: true },
        orderBy: [{ startsAt: 'asc' }, { name: 'asc' }],
      },
    },
    orderBy: [{ startsAt: 'desc' }, { name: 'asc' }],
  })
  return {
    enabled: true,
    school: { name: school.name, slug: school.slug },
    sessions,
  }
}

export async function requestPublicFeeRrr(schoolSlug: string, input: PublicFeeRequestInput) {
  const slug = schoolSlug.trim().toLowerCase()
  const school = await prisma.school.findUnique({
    where: { slug },
    select: { id: true, status: true },
  })
  if (!school || school.status !== 'ACTIVE') {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  const modules = await getEffectiveModules(school.id)
  if (!modules.sessionsFees) {
    return { message: PUBLIC_FEE_REQUEST_MESSAGE }
  }
  const term = await prisma.term.findFirst({
    where: {
      id: input.termId,
      sessionId: input.sessionId,
      schoolId: school.id,
    },
    include: { session: { select: { id: true, feesEnabled: true } } },
  })
  if (!term || !term.session.feesEnabled) {
    return { message: PUBLIC_FEE_REQUEST_MESSAGE }
  }
  const student = await prisma.studentProfile.findFirst({
    where: {
      schoolId: school.id,
      admissionNo: { equals: input.admissionNo.trim(), mode: 'insensitive' },
    },
    select: { id: true, status: true },
  })
  if (!student || student.status !== 'ACTIVE') {
    return { message: PUBLIC_FEE_REQUEST_MESSAGE }
  }
  const enrollment = await prisma.studentEnrollment.findUnique({
    where: {
      studentId_sessionId: { studentId: student.id, sessionId: term.sessionId },
    },
    select: { classArmId: true },
  })
  if (!enrollment) {
    return { message: PUBLIC_FEE_REQUEST_MESSAGE }
  }
  const schedule = await prisma.termFeeSchedule.findUnique({
    where: {
      termId_classArmId: { termId: term.id, classArmId: enrollment.classArmId },
    },
    select: { status: true },
  })
  if (!schedule || schedule.status !== 'PUBLISHED') {
    return { message: PUBLIC_FEE_REQUEST_MESSAGE }
  }
  try {
    await ensureFeeRrrForStudentTerm(school.id, student.id, term.id, { actorUserId: null })
  } catch (error) {
    logger.warn('public fee request could not generate RRR', {
      schoolId: school.id,
      code: error instanceof AppError ? error.code : 'UNKNOWN',
    })
  }
  return { message: PUBLIC_FEE_REQUEST_MESSAGE }
}

export async function getPublicFeeSlip(slipToken: string) {
  const token = slipToken.trim()
  let rrr = await prisma.feeRrr.findUnique({
    where: { slipToken: token },
    include: {
      school: { select: { id: true, name: true, slug: true, status: true, settings: true } },
      student: { include: { user: { select: { name: true } } } },
      studentTermFee: {
        include: {
          term: { include: { session: { select: { id: true, name: true, type: true } } } },
          classArm: { select: { id: true, level: true, arm: true } },
        },
      },
      payment: true,
    },
  })
  if (!rrr || rrr.school.status !== 'ACTIVE') {
    throw new AppError(404, 'FEE_SLIP_NOT_FOUND', 'Fee slip not found')
  }
  if (
    rrr.status === 'ACTIVE' &&
    rrr.expiresAt &&
    rrr.expiresAt.getTime() <= Date.now()
  ) {
    await prisma.feeRrr.update({
      where: { id: rrr.id },
      data: { status: 'EXPIRED', lastCheckedAt: new Date() },
    })
    rrr = await prisma.feeRrr.findUniqueOrThrow({
      where: { id: rrr.id },
      include: {
        school: { select: { id: true, name: true, slug: true, status: true, settings: true } },
        student: { include: { user: { select: { name: true } } } },
        studentTermFee: {
          include: {
            term: { include: { session: { select: { id: true, name: true, type: true } } } },
            classArm: { select: { id: true, level: true, arm: true } },
          },
        },
        payment: true,
      },
    })
  }
  const settings = asRecord(rrr.school.settings)
  const classLabel = formatClassLabel(
    rrr.studentTermFee.classArm.level,
    rrr.studentTermFee.classArm.arm,
  )
  return {
    slipToken: rrr.slipToken,
    slipUrl: slipUrl(rrr.slipToken),
    rrr: rrr.rrr,
    amount: rrr.amount,
    status: rrr.status,
    provider: rrr.provider,
    mock: rrr.provider === 'MOCK',
    expiresAt: rrr.expiresAt,
    paidAt: rrr.paidAt,
    createdAt: rrr.createdAt,
    canMockPay: rrr.provider === 'MOCK' && rrr.status === 'ACTIVE',
    school: {
      id: rrr.school.id,
      name: rrr.school.name,
      slug: rrr.school.slug,
      logoUrl: typeof settings.logoUrl === 'string' && settings.logoUrl ? settings.logoUrl : null,
      address: typeof settings.address === 'string' && settings.address ? settings.address : null,
      motto: typeof settings.motto === 'string' && settings.motto ? settings.motto : null,
      primaryColor:
        typeof settings.primaryColor === 'string' ? settings.primaryColor : undefined,
      secondaryColor:
        typeof settings.secondaryColor === 'string' ? settings.secondaryColor : undefined,
    },
    student: {
      fullName: rrr.student.user.name,
      admissionNo: rrr.student.admissionNo,
    },
    session: {
      id: rrr.studentTermFee.term.session.id,
      name: rrr.studentTermFee.term.session.name,
      type: rrr.studentTermFee.term.session.type,
    },
    term: {
      id: rrr.studentTermFee.term.id,
      name: rrr.studentTermFee.term.name,
      startsAt: rrr.studentTermFee.term.startsAt,
      endsAt: rrr.studentTermFee.term.endsAt,
    },
    classArm: {
      id: rrr.studentTermFee.classArm.id,
      label: classLabel,
    },
    payment: rrr.payment
      ? {
          receiptNo: rrr.payment.receiptNo,
          amount: rrr.payment.amount,
          paidAt: rrr.payment.paidAt,
        }
      : null,
  }
}

export async function mockPayPublicFeeSlip(slipToken: string) {
  const rrr = await prisma.feeRrr.findUnique({
    where: { slipToken: slipToken.trim() },
    select: { id: true, provider: true, status: true, schoolId: true },
  })
  if (!rrr) {
    throw new AppError(404, 'FEE_SLIP_NOT_FOUND', 'Fee slip not found')
  }
  if (rrr.provider !== 'MOCK') {
    throw new AppError(
      409,
      'MOCK_PAYMENT_UNAVAILABLE',
      'Only mock RRRs can be settled with the simulator',
    )
  }
  if (rrr.status === 'ACTIVE') {
    await mockPayFeeRrr(rrr.schoolId, null, rrr.id)
  } else if (rrr.status !== 'PAID') {
    throw new AppError(409, 'RRR_NOT_PAYABLE', 'This RRR is no longer active')
  }
  return getPublicFeeSlip(slipToken)
}
