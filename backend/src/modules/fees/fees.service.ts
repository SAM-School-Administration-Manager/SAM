import type { MembershipRole, Prisma } from '@prisma/client'
import ExcelJS from 'exceljs'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import {
  asRecord,
  formatClassLabel,
  generateManualProviderRef,
  generateReceiptNo,
  invoiceInclude,
  recomputeInvoiceStatus,
  recordPaymentSideEffects,
  serializeInvoice,
  serializePayment,
  type InvoiceWithRelations,
} from './fees.shared.js'
import type {
  CreateFeeItemInput,
  GenerateInvoicesInput,
  InvoiceExportQuery,
  InvoiceListQuery,
  InvoiceSummaryQuery,
  ManualPaymentInput,
  UpdateFeeItemInput,
} from './fees.schemas.js'

const feeItemInclude = {
  term: { include: { session: { select: { id: true, name: true } } } },
  classArm: { select: { id: true, level: true, arm: true } },
} as const

type FeeItemWithRelations = Prisma.FeeItemGetPayload<{ include: typeof feeItemInclude }>

function serializeFeeItem(item: FeeItemWithRelations) {
  return {
    id: item.id,
    schoolId: item.schoolId,
    name: item.name,
    amount: item.amount,
    termId: item.termId,
    classArmId: item.classArmId,
    dueDate: item.dueDate,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    term: item.term
      ? {
          id: item.term.id,
          name: item.term.name,
          sessionId: item.term.session.id,
          sessionName: item.term.session.name,
        }
      : null,
    classArm: item.classArm
      ? {
          id: item.classArm.id,
          level: item.classArm.level,
          arm: item.classArm.arm,
          label: formatClassLabel(item.classArm.level, item.classArm.arm),
        }
      : null,
    classLabel: item.classArm
      ? formatClassLabel(item.classArm.level, item.classArm.arm)
      : null,
  }
}

async function ensureTermBelongsToSchool(
  db: Prisma.TransactionClient | typeof prisma,
  schoolId: string,
  termId: string,
) {
  const term = await db.term.findFirst({ where: { id: termId, schoolId }, select: { id: true } })
  if (!term) {
    throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
  }
  return term
}

async function ensureClassBelongsToSchool(
  db: Prisma.TransactionClient | typeof prisma,
  schoolId: string,
  classArmId: string,
) {
  const classArm = await db.classArm.findFirst({
    where: { id: classArmId, schoolId },
    select: { id: true },
  })
  if (!classArm) {
    throw new AppError(404, 'CLASS_NOT_FOUND', 'Class not found')
  }
  return classArm
}

export async function listFeeItems(schoolId: string) {
  const items = await prisma.feeItem.findMany({
    where: { schoolId },
    include: feeItemInclude,
    orderBy: [{ createdAt: 'desc' }],
  })
  return { items: items.map(serializeFeeItem) }
}

export async function createFeeItem(
  schoolId: string,
  actorUserId: string,
  input: CreateFeeItemInput,
) {
  if (input.termId) await ensureTermBelongsToSchool(prisma, schoolId, input.termId)
  if (input.classArmId) await ensureClassBelongsToSchool(prisma, schoolId, input.classArmId)

  const created = await prisma.$transaction(async (tx) => {
    const item = await tx.feeItem.create({
      data: {
        schoolId,
        name: input.name,
        amount: input.amount,
        termId: input.termId ?? null,
        classArmId: input.classArmId ?? null,
        dueDate: input.dueDate ?? null,
      },
      include: feeItemInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'fee_item.created',
      targetType: 'FeeItem',
      targetId: item.id,
      metadata: {
        name: item.name,
        amount: item.amount,
        termId: item.termId,
        classArmId: item.classArmId,
      },
    })
    return item
  })

  return { item: serializeFeeItem(created) }
}

export async function updateFeeItem(
  schoolId: string,
  actorUserId: string,
  feeItemId: string,
  input: UpdateFeeItemInput,
) {
  const existing = await prisma.feeItem.findFirst({ where: { id: feeItemId, schoolId } })
  if (!existing) {
    throw new AppError(404, 'FEE_ITEM_NOT_FOUND', 'Fee item not found')
  }
  if (input.termId) await ensureTermBelongsToSchool(prisma, schoolId, input.termId)
  if (input.classArmId) await ensureClassBelongsToSchool(prisma, schoolId, input.classArmId)

  const updated = await prisma.$transaction(async (tx) => {
    const item = await tx.feeItem.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
        ...(input.termId !== undefined ? { termId: input.termId } : {}),
        ...(input.classArmId !== undefined ? { classArmId: input.classArmId } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      },
      include: feeItemInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'fee_item.updated',
      targetType: 'FeeItem',
      targetId: item.id,
      metadata: { fields: Object.keys(input), name: item.name, amount: item.amount },
    })
    return item
  })

  return { item: serializeFeeItem(updated) }
}

export async function deleteFeeItem(schoolId: string, actorUserId: string, feeItemId: string) {
  const existing = await prisma.feeItem.findFirst({ where: { id: feeItemId, schoolId } })
  if (!existing) {
    throw new AppError(404, 'FEE_ITEM_NOT_FOUND', 'Fee item not found')
  }
  const lineCount = await prisma.invoiceLine.count({ where: { feeItemId: existing.id } })
  if (lineCount > 0) {
    throw new AppError(
      409,
      'FEE_ITEM_IN_USE',
      'This fee item is used on existing invoices and cannot be deleted',
    )
  }

  await prisma.$transaction(async (tx) => {
    await tx.feeItem.delete({ where: { id: existing.id } })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'fee_item.deleted',
      targetType: 'FeeItem',
      targetId: existing.id,
      metadata: { name: existing.name, amount: existing.amount },
    })
  })
}

export async function generateInvoices(
  schoolId: string,
  actorUserId: string,
  input: GenerateInvoicesInput,
) {
  return prisma.$transaction(async (tx) => {
    await ensureTermBelongsToSchool(tx, schoolId, input.termId)
    if (input.classArmId) {
      await ensureClassBelongsToSchool(tx, schoolId, input.classArmId)
    }

    const [items, students] = await Promise.all([
      tx.feeItem.findMany({
        where: { schoolId, termId: input.termId },
        orderBy: [{ createdAt: 'asc' }],
      }),
      tx.studentProfile.findMany({
        where: {
          schoolId,
          status: 'ACTIVE',
          ...(input.classArmId ? { classArmId: input.classArmId } : {}),
        },
        select: { id: true, classArmId: true, admissionNo: true },
        orderBy: [{ admissionNo: 'asc' }],
      }),
    ])

    const studentIds = students.map((student) => student.id)
    const existingInvoices =
      studentIds.length > 0
        ? await tx.invoice.findMany({
            where: { schoolId, termId: input.termId, studentId: { in: studentIds } },
            select: { studentId: true },
          })
        : []
    const existingStudentIds = new Set(existingInvoices.map((invoice) => invoice.studentId))

    let created = 0
    let skippedExisting = 0
    let skippedNoItems = 0
    const createdInvoiceIds: string[] = []

    for (const student of students) {
      if (existingStudentIds.has(student.id)) {
        skippedExisting += 1
        continue
      }
      const matchingItems = items.filter(
        (item) => item.classArmId === null || item.classArmId === student.classArmId,
      )
      if (matchingItems.length === 0) {
        skippedNoItems += 1
        continue
      }

      const total = matchingItems.reduce((sum, item) => sum + item.amount, 0)
      const dueDates = matchingItems
        .map((item) => item.dueDate)
        .filter((date): date is Date => date !== null)
      const dueDate =
        dueDates.length > 0
          ? new Date(Math.min(...dueDates.map((date) => date.getTime())))
          : null

      const invoice = await tx.invoice.create({
        data: {
          schoolId,
          studentId: student.id,
          termId: input.termId,
          total,
          status: 'UNPAID',
          dueDate,
          lines: {
            create: matchingItems.map((item) => ({
              feeItemId: item.id,
              description: item.name,
              amount: item.amount,
            })),
          },
        },
        select: { id: true },
      })
      created += 1
      createdInvoiceIds.push(invoice.id)
    }

    const skipped = skippedExisting + skippedNoItems
    const summary = {
      created,
      skipped,
      total: students.length,
      skippedExisting,
      skippedNoItems,
      invoiceIds: createdInvoiceIds,
    }

    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'fee_invoices.generated',
      targetType: 'Invoice',
      targetId: input.termId,
      metadata: {
        termId: input.termId,
        classArmId: input.classArmId ?? null,
        created,
        skipped,
        skippedExisting,
        skippedNoItems,
        totalStudents: students.length,
      },
    })

    return summary
  })
}

function buildInvoiceWhere(
  schoolId: string,
  filters: {
    termId?: string
    classArmId?: string
    status?: 'UNPAID' | 'PARTIAL' | 'PAID'
    search?: string
  },
): Prisma.InvoiceWhereInput {
  const studentFilter: Prisma.StudentProfileWhereInput = {
    ...(filters.classArmId ? { classArmId: filters.classArmId } : {}),
    ...(filters.search
      ? {
          OR: [
            { admissionNo: { contains: filters.search, mode: 'insensitive' } },
            { user: { name: { contains: filters.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  }
  const hasStudentFilter = Boolean(filters.classArmId || filters.search)

  return {
    schoolId,
    ...(filters.termId ? { termId: filters.termId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(hasStudentFilter ? { student: studentFilter } : {}),
  }
}

export async function listInvoices(schoolId: string, query: InvoiceListQuery) {
  const where = buildInvoiceWhere(schoolId, query)
  const [total, invoices] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      include: invoiceInclude,
      orderBy: [{ createdAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ])

  return {
    invoices: invoices.map(serializeInvoice),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
  }
}

export async function getInvoiceForAdmin(schoolId: string, invoiceId: string) {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, schoolId },
    include: invoiceInclude,
  })
  if (!invoice) {
    throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found')
  }
  return { invoice: serializeInvoice(invoice) }
}

export async function getFeesSummary(schoolId: string, query: InvoiceSummaryQuery) {
  const studentFilter: Prisma.StudentProfileWhereInput | undefined = query.classArmId
    ? { classArmId: query.classArmId }
    : undefined
  const invoices = await prisma.invoice.findMany({
    where: {
      schoolId,
      ...(query.termId ? { termId: query.termId } : {}),
      ...(studentFilter ? { student: studentFilter } : {}),
    },
    select: {
      total: true,
      status: true,
      payments: { where: { status: 'SUCCESS' }, select: { amount: true } },
    },
  })

  const counts = { UNPAID: 0, PARTIAL: 0, PAID: 0 }
  let billed = 0
  let collected = 0
  let outstanding = 0
  for (const invoice of invoices) {
    counts[invoice.status] += 1
    const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0)
    billed += invoice.total
    collected += paid
    outstanding += Math.max(0, invoice.total - paid)
  }

  return {
    counts: {
      UNPAID: counts.UNPAID,
      PARTIAL: counts.PARTIAL,
      PAID: counts.PAID,
      total: invoices.length,
    },
    totals: { billed, collected, outstanding },
  }
}

export async function exportInvoicesExcel(schoolId: string, query: InvoiceExportQuery) {
  const invoices = await prisma.invoice.findMany({
    where: buildInvoiceWhere(schoolId, query),
    include: invoiceInclude,
    orderBy: [{ createdAt: 'desc' }],
    take: 5000,
  })

  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'SAM'
  workbook.title = 'Fee invoices'
  const sheet = workbook.addWorksheet('Invoices')
  sheet.columns = [
    { header: 'Admission No', key: 'admissionNo', width: 16 },
    { header: 'Student', key: 'student', width: 28 },
    { header: 'Class', key: 'className', width: 16 },
    { header: 'Term', key: 'term', width: 18 },
    { header: 'Session', key: 'session', width: 14 },
    { header: 'Total (NGN)', key: 'total', width: 14 },
    { header: 'Paid (NGN)', key: 'paid', width: 14 },
    { header: 'Balance (NGN)', key: 'balance', width: 14 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Due date', key: 'dueDate', width: 14 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]

  for (const invoice of invoices) {
    const serialized = serializeInvoice(invoice)
    sheet.addRow({
      admissionNo: serialized.student.admissionNo,
      student: serialized.student.fullName,
      className: serialized.student.classLabel ?? '',
      term: serialized.term.name,
      session: serialized.term.sessionName,
      total: serialized.total,
      paid: serialized.paid,
      balance: serialized.balance,
      status: serialized.status,
      dueDate: serialized.dueDate ? serialized.dueDate.toISOString().slice(0, 10) : '',
    })
  }

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
  return { buffer, fileName: 'fees-invoices.xlsx' }
}

export async function exportPaymentsExcel(schoolId: string, actorUserId: string) {
  const payments = await prisma.payment.findMany({
    where: { schoolId },
    include: {
      student: {
        include: {
          user: { select: { name: true } },
          classArm: { select: { level: true, arm: true } },
        },
      },
      invoice: { include: { term: { include: { session: true } } } },
    },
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
    { header: 'Amount (NGN)', key: 'amount', width: 14 },
    { header: 'Method', key: 'method', width: 12 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Reference', key: 'reference', width: 24 },
    { header: 'Paid At', key: 'paidAt', width: 20 },
    { header: 'Recorded At', key: 'createdAt', width: 20 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  for (const payment of payments) {
    const classArm = payment.student.classArm
    sheet.addRow({
      receiptNo: payment.receiptNo ?? '',
      admissionNo: payment.student.admissionNo,
      student: payment.student.user.name,
      className: classArm ? formatClassLabel(classArm.level, classArm.arm) : '',
      term: payment.invoice.term.name,
      session: payment.invoice.term.session.name,
      amount: payment.amount,
      method: payment.method,
      status: payment.status,
      reference: payment.reference ?? payment.providerRef,
      paidAt: payment.paidAt ? payment.paidAt.toISOString() : '',
      createdAt: payment.createdAt.toISOString(),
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

export async function recordManualPayment(
  schoolId: string,
  actorUserId: string,
  invoiceId: string,
  input: ManualPaymentInput,
) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, schoolId },
      include: {
        student: { include: { user: { select: { id: true, name: true, email: true } } } },
        term: { include: { session: true } },
      },
    })
    if (!invoice) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found')
    }

    const aggregate = await tx.payment.aggregate({
      where: { invoiceId: invoice.id, status: 'SUCCESS' },
      _sum: { amount: true },
    })
    const paid = aggregate._sum.amount ?? 0
    const remaining = invoice.total - paid
    if (remaining <= 0) {
      throw new AppError(409, 'INVOICE_ALREADY_PAID', 'Invoice is already fully paid')
    }
    if (input.amount > remaining) {
      throw new AppError(
        409,
        'OVERPAYMENT',
        `Amount exceeds the remaining balance of ${remaining}`,
      )
    }

    const school = await tx.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { id: true, name: true, slug: true },
    })
    const receiptNo = await generateReceiptNo(tx, schoolId, school.slug)
    const paidAt = input.paidAt ?? new Date()
    const payment = await tx.payment.create({
      data: {
        schoolId,
        invoiceId: invoice.id,
        studentId: invoice.studentId,
        amount: input.amount,
        method: input.method,
        providerRef: generateManualProviderRef(),
        reference: input.reference?.trim() || null,
        status: 'SUCCESS',
        paidAt,
        recordedBy: actorUserId,
        receiptNo,
        note: input.note?.trim() || null,
      },
    })

    const invoiceStatus = await recomputeInvoiceStatus(tx, invoice.id, invoice.total)
    const balanceAfter = remaining - input.amount
    await recordPaymentSideEffects(tx, {
      school,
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
      schoolId,
      actorUserId,
      action: 'fee.payment_recorded',
      targetType: 'Payment',
      targetId: payment.id,
      metadata: {
        invoiceId: invoice.id,
        studentId: invoice.studentId,
        amount: payment.amount,
        method: payment.method,
        receiptNo,
        reference: payment.reference,
        invoiceStatus,
      },
    })

    const updatedInvoice = await tx.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: invoiceInclude,
    })
    return {
      payment: serializePayment(payment),
      invoice: serializeInvoice(updatedInvoice),
    }
  })
}

async function getStudentProfileForUser(schoolId: string, userId: string) {
  const profile = await prisma.studentProfile.findFirst({
    where: { schoolId, userId },
    include: { user: { select: { name: true } } },
  })
  if (!profile) {
    throw new AppError(404, 'STUDENT_PROFILE_NOT_FOUND', 'Student profile not found for this school')
  }
  return profile
}

export async function getMyFees(schoolId: string, userId: string) {
  const profile = await getStudentProfileForUser(schoolId, userId)
  const invoices = await prisma.invoice.findMany({
    where: { schoolId, studentId: profile.id },
    include: invoiceInclude,
    orderBy: [{ createdAt: 'desc' }],
  })

  const serialized = invoices.map(serializeInvoice)
  const counts = { UNPAID: 0, PARTIAL: 0, PAID: 0 }
  let billed = 0
  let paid = 0
  let outstanding = 0
  for (const invoice of serialized) {
    counts[invoice.status] += 1
    billed += invoice.total
    paid += invoice.paid
    outstanding += invoice.balance
  }

  const payments = invoices
    .flatMap((invoice) =>
      invoice.payments.map((payment) => ({
        ...serializePayment(payment),
        invoiceId: invoice.id,
        termName: invoice.term.name,
        sessionName: invoice.term.session.name,
      })),
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

  return {
    student: {
      id: profile.id,
      admissionNo: profile.admissionNo,
      fullName: profile.user.name,
    },
    invoices: serialized,
    summary: {
      invoiceCount: serialized.length,
      counts,
      totals: { billed, paid, outstanding },
    },
    payments,
  }
}

export async function getMyInvoice(schoolId: string, userId: string, invoiceId: string) {
  const profile = await getStudentProfileForUser(schoolId, userId)
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, schoolId, studentId: profile.id },
    include: invoiceInclude,
  })
  if (!invoice) {
    throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found')
  }
  return { invoice: serializeInvoice(invoice) }
}

export async function getPaymentReceipt(
  schoolId: string,
  actor: { userId: string; role: MembershipRole },
  paymentId: string,
) {
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, schoolId },
    include: {
      recordedByUser: { select: { name: true } },
      invoice: { include: invoiceInclude },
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
  if (payment.status !== 'SUCCESS' || !payment.receiptNo) {
    throw new AppError(409, 'RECEIPT_NOT_AVAILABLE', 'A receipt is only available for successful payments')
  }

  const school = await prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { id: true, name: true, slug: true, settings: true },
  })
  const settings = asRecord(school.settings)
  const invoice: InvoiceWithRelations = payment.invoice

  return {
    receiptNo: payment.receiptNo,
    issuedAt: payment.paidAt ?? payment.createdAt,
    payment: {
      ...serializePayment(payment),
      recordedByName: payment.recordedByUser?.name ?? null,
    },
    invoice: serializeInvoice(invoice),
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
