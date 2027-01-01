import { createHmac } from 'node:crypto'
import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { resetMockPaystackTransactions } from '../src/lib/payments/index.js'
import { getMockPaystackTransaction } from '../src/lib/payments/mock.js'
import { hashPassword } from '../src/lib/password.js'
import { schoolShortCode } from '../src/modules/fees/fees.shared.js'
import { grantTestModules, testPrisma } from './db.js'

type AdminSession = {
  user: { id: string }
  activeSchool: { id: string; slug: string; name: string }
  accessToken: string
}

const PASSWORD = 'password123'
const STUDENT_PASSWORD = 'StudentPass123!'

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

function base(admin: AdminSession) {
  return `/api/schools/${admin.activeSchool.id}`
}

function binaryParser(
  res: NodeJS.ReadableStream,
  callback: (err: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = []
  res.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
  res.on('end', () => callback(null, Buffer.concat(chunks)))
}

async function createAdmin(email = 'admin@example.com', schoolName = 'Oak Ridge School') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: PASSWORD,
    schoolName,
  })
  expect(res.status).toBe(201)
  const admin = res.body as AdminSession
  await grantTestModules(admin.activeSchool.id, 'fees')
  return admin
}

async function createClass(admin: AdminSession, level = 'JSS 1', arm = 'A') {
  const res = await request(app)
    .post(`${base(admin)}/academic/classes`)
    .set(auth(admin.accessToken))
    .send({ level, arm })
  expect(res.status).toBe(201)
  return res.body as { id: string; level: string; arm: string }
}

async function createTerm(
  admin: AdminSession,
  name = 'First Term',
  isCurrent = true,
  sessionName = '2026/2027',
) {
  const session = await request(app)
    .post(`${base(admin)}/academic/sessions`)
    .set(auth(admin.accessToken))
    .send({ name: sessionName })
  expect(session.status).toBe(201)
  const term = await request(app)
    .post(`${base(admin)}/academic/terms`)
    .set(auth(admin.accessToken))
    .send({ sessionId: session.body.id, name, isCurrent })
  expect(term.status).toBe(201)
  return term.body as { id: string; name: string; sessionId: string }
}

async function addStaff(admin: AdminSession, email = 'teacher@example.com') {
  const passwordHash = await hashPassword(PASSWORD)
  const user = await testPrisma.user.create({
    data: { email, name: 'Teacher One', passwordHash },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STAFF' },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: PASSWORD })
  expect(login.status).toBe(200)
  return { userId: user.id, token: login.body.accessToken as string }
}

async function addVerifiedChannel(
  userId: string,
  schoolId: string,
  type: 'EMAIL' | 'SMS' | 'WHATSAPP',
  value: string,
) {
  const channel = await testPrisma.announcementChannel.create({
    data: { schoolId, type, value, verifiedAt: new Date() },
  })
  const link = await testPrisma.channelLink.create({
    data: { channelId: channel.id, userId, relationship: 'SELF', verifiedAt: new Date() },
  })
  return { channel, link }
}

let studentCounter = 0

async function addStudent(
  admin: AdminSession,
  options: { admissionNo: string; name: string; classArmId: string; channels?: boolean },
) {
  studentCounter += 1
  const passwordHash = await hashPassword(STUDENT_PASSWORD)
  const user = await testPrisma.user.create({
    data: {
      username: options.admissionNo.toLowerCase(),
      email: `${options.admissionNo.toLowerCase()}@students.example.com`,
      name: options.name,
      passwordHash,
    },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STUDENT' },
  })
  const profile = await testPrisma.studentProfile.create({
    data: {
      schoolId: admin.activeSchool.id,
      userId: user.id,
      admissionNo: options.admissionNo,
      classArmId: options.classArmId,
    },
  })
  if (options.channels !== false) {
    await addVerifiedChannel(
      user.id,
      admin.activeSchool.id,
      'SMS',
      `+2348010${String(studentCounter).padStart(6, '0')}`,
    )
    await addVerifiedChannel(
      user.id,
      admin.activeSchool.id,
      'EMAIL',
      `${options.admissionNo.toLowerCase()}@families.example.com`,
    )
    // An unverified channel must never receive receipt outbox messages.
    const unverified = await testPrisma.announcementChannel.create({
      data: {
        schoolId: admin.activeSchool.id,
        type: 'SMS',
        value: `+2348099${String(studentCounter).padStart(6, '0')}`,
        verifiedAt: null,
      },
    })
    await testPrisma.channelLink.create({
      data: {
        channelId: unverified.id,
        userId: user.id,
        relationship: 'PARENT',
        verifiedAt: new Date(),
      },
    })
  }
  const login = await request(app).post('/api/auth/student-login').send({
    schoolSlug: admin.activeSchool.slug,
    admissionNumber: options.admissionNo,
    password: STUDENT_PASSWORD,
  })
  expect(login.status).toBe(200)
  return {
    userId: user.id,
    profileId: profile.id,
    token: login.body.accessToken as string,
  }
}

async function createFeeItem(
  admin: AdminSession,
  input: { name?: string; amount: number; termId?: string; classArmId?: string | null },
) {
  const res = await request(app)
    .post(`${base(admin)}/fees/items`)
    .set(auth(admin.accessToken))
    .send({ name: input.name ?? 'Tuition', ...input })
  expect(res.status).toBe(201)
  return res.body.item as {
    id: string
    name: string
    amount: number
    termId: string | null
    classArmId: string | null
    classLabel: string | null
  }
}

async function generateInvoices(
  admin: AdminSession,
  input: { termId: string; classArmId?: string | null },
) {
  const res = await request(app)
    .post(`${base(admin)}/fees/invoices/generate`)
    .set(auth(admin.accessToken))
    .send(input)
  expect(res.status).toBe(201)
  return res.body as {
    created: number
    skipped: number
    total: number
    skippedExisting: number
    skippedNoItems: number
    invoiceIds: string[]
  }
}

async function listInvoices(admin: AdminSession, query: Record<string, string> = {}) {
  const res = await request(app)
    .get(`${base(admin)}/fees/invoices`)
    .query(query)
    .set(auth(admin.accessToken))
  expect(res.status).toBe(200)
  return res.body as {
    invoices: Array<{
      id: string
      total: number
      paid: number
      balance: number
      status: 'UNPAID' | 'PARTIAL' | 'PAID'
      student: { id: string; admissionNo: string; fullName: string; classLabel: string | null }
      term: { id: string; name: string; sessionName: string }
      lines: Array<{ description: string; amount: number }>
      payments: Array<{ id: string; amount: number; status: string; receiptNo: string | null }>
    }>
    pagination: { page: number; pageSize: number; total: number; totalPages: number }
  }
}

async function setupInvoice(
  options: { total?: number; withChannels?: boolean; slugName?: string } = {},
) {
  const admin = await createAdmin()
  const classArm = await createClass(admin)
  const term = await createTerm(admin)
  const student = await addStudent(admin, {
    admissionNo: 'ADM101',
    name: 'Ada Student',
    classArmId: classArm.id,
    channels: options.withChannels,
  })
  await createFeeItem(admin, {
    name: 'Tuition',
    amount: options.total ?? 20000,
    termId: term.id,
  })
  await generateInvoices(admin, { termId: term.id, classArmId: classArm.id })
  const listed = await listInvoices(admin, { termId: term.id })
  const invoice = listed.invoices[0]!
  return { admin, classArm, term, student, invoice }
}

describe('Phase 4 fees and Paystack', () => {
  beforeEach(() => {
    studentCounter = 0
    resetMockPaystackTransactions()
  })

  it('manages fee items with validation, role guards, tenant isolation and in-use protection', async () => {
    const admin = await createAdmin()
    const otherAdmin = await createAdmin('other@example.com', 'Other School')
    const classArm = await createClass(admin)
    const term = await createTerm(admin)

    const created = await request(app)
      .post(`${base(admin)}/fees/items`)
      .set(auth(admin.accessToken))
      .send({
        name: 'Tuition',
        amount: 50000,
        termId: term.id,
        classArmId: classArm.id,
        dueDate: '2026-10-01',
      })
    expect(created.status).toBe(201)
    expect(created.body.item).toMatchObject({
      name: 'Tuition',
      amount: 50000,
      termId: term.id,
      classArmId: classArm.id,
      classLabel: 'JSS 1 A',
    })
    expect(created.body.item.term.sessionName).toBe('2026/2027')
    const feeItemId = created.body.item.id as string

    const fractional = await request(app)
      .post(`${base(admin)}/fees/items`)
      .set(auth(admin.accessToken))
      .send({ name: 'Bad', amount: 100.5, termId: term.id })
    expect(fractional.status).toBe(400)
    expect(fractional.body.error.code).toBe('VALIDATION_ERROR')

    const zero = await request(app)
      .post(`${base(admin)}/fees/items`)
      .set(auth(admin.accessToken))
      .send({ name: 'Bad', amount: 0 })
    expect(zero.status).toBe(400)

    const foreignTerm = await createTerm(otherAdmin)
    const badTerm = await request(app)
      .post(`${base(admin)}/fees/items`)
      .set(auth(admin.accessToken))
      .send({ name: 'Bad', amount: 100, termId: foreignTerm.id })
    expect(badTerm.status).toBe(404)
    expect(badTerm.body.error.code).toBe('TERM_NOT_FOUND')

    const list = await request(app)
      .get(`${base(admin)}/fees/items`)
      .set(auth(admin.accessToken))
    expect(list.status).toBe(200)
    expect(list.body.items).toHaveLength(1)

    const updated = await request(app)
      .patch(`${base(admin)}/fees/items/${feeItemId}`)
      .set(auth(admin.accessToken))
      .send({ name: 'Updated Tuition', amount: 55000, dueDate: null })
    expect(updated.status).toBe(200)
    expect(updated.body.item).toMatchObject({
      name: 'Updated Tuition',
      amount: 55000,
      dueDate: null,
    })

    const emptyPatch = await request(app)
      .patch(`${base(admin)}/fees/items/${feeItemId}`)
      .set(auth(admin.accessToken))
      .send({})
    expect(emptyPatch.status).toBe(400)

    // Staff and students cannot manage fees; unauthenticated is rejected.
    const staff = await addStaff(admin)
    const student = await addStudent(admin, {
      admissionNo: 'ADM201',
      name: 'Student One',
      classArmId: classArm.id,
    })
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/items`)
          .set(auth(staff.token))
      ).status,
    ).toBe(403)
    expect(
      (
        await request(app)
          .post(`${base(admin)}/fees/items`)
          .set(auth(staff.token))
          .send({ name: 'Nope', amount: 100 })
      ).status,
    ).toBe(403)
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/items`)
          .set(auth(student.token))
      ).status,
    ).toBe(403)
    expect((await request(app).get(`${base(admin)}/fees/items`)).status).toBe(401)

    // Tenant isolation: other school cannot read or mutate this item.
    const otherList = await request(app)
      .get(`${base(otherAdmin)}/fees/items`)
      .set(auth(otherAdmin.accessToken))
    expect(otherList.status).toBe(200)
    expect(otherList.body.items).toHaveLength(0)
    expect(
      (
        await request(app)
          .patch(`${base(otherAdmin)}/fees/items/${feeItemId}`)
          .set(auth(otherAdmin.accessToken))
          .send({ name: 'Stolen' })
      ).status,
    ).toBe(404)
    expect(
      (
        await request(app)
          .delete(`${base(otherAdmin)}/fees/items/${feeItemId}`)
          .set(auth(otherAdmin.accessToken))
      ).status,
    ).toBe(404)

    // Once an invoice line references the item, deletion is blocked.
    await generateInvoices(admin, { termId: term.id, classArmId: classArm.id })
    const inUse = await request(app)
      .delete(`${base(admin)}/fees/items/${feeItemId}`)
      .set(auth(admin.accessToken))
    expect(inUse.status).toBe(409)
    expect(inUse.body.error.code).toBe('FEE_ITEM_IN_USE')

    const unused = await createFeeItem(admin, { name: 'Bus', amount: 5000 })
    const removed = await request(app)
      .delete(`${base(admin)}/fees/items/${unused.id}`)
      .set(auth(admin.accessToken))
    expect(removed.status).toBe(204)
    expect(await testPrisma.feeItem.findUnique({ where: { id: unused.id } })).toBeNull()

    const actions = await testPrisma.auditLog.findMany({
      where: { schoolId: admin.activeSchool.id, targetType: 'FeeItem' },
    })
    expect(actions.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['fee_item.created', 'fee_item.updated', 'fee_item.deleted']),
    )
  })

  it('generates invoices idempotently with general and class-specific fee items', async () => {
    const admin = await createAdmin()
    const classA = await createClass(admin, 'JSS 1', 'A')
    const classB = await createClass(admin, 'JSS 1', 'B')
    const term = await createTerm(admin)
    const studentA1 = await addStudent(admin, {
      admissionNo: 'ADM101',
      name: 'Ada One',
      classArmId: classA.id,
    })
    const studentA2 = await addStudent(admin, {
      admissionNo: 'ADM102',
      name: 'Bola Two',
      classArmId: classA.id,
    })
    const studentB = await addStudent(admin, {
      admissionNo: 'ADM103',
      name: 'Chi Three',
      classArmId: classB.id,
    })

    await createFeeItem(admin, { name: 'Tuition', amount: 30000, termId: term.id })
    await createFeeItem(admin, {
      name: 'Science lab',
      amount: 5000,
      termId: term.id,
      classArmId: classA.id,
    })
    await createFeeItem(admin, {
      name: 'Sports',
      amount: 2000,
      termId: term.id,
      classArmId: classB.id,
    })

    const first = await generateInvoices(admin, { termId: term.id })
    expect(first).toMatchObject({ created: 3, skipped: 0, total: 3 })
    expect(first.invoiceIds).toHaveLength(3)

    const listed = await listInvoices(admin, { termId: term.id })
    expect(listed.pagination.total).toBe(3)
    const invoiceA1 = listed.invoices.find((inv) => inv.student.id === studentA1.profileId)!
    const invoiceA2 = listed.invoices.find((inv) => inv.student.id === studentA2.profileId)!
    const invoiceB = listed.invoices.find((inv) => inv.student.id === studentB.profileId)!
    expect(invoiceA1.total).toBe(35000)
    expect(invoiceA1.lines).toHaveLength(2)
    expect(invoiceA1.lines.map((line) => line.description).sort()).toEqual([
      'Science lab',
      'Tuition',
    ])
    expect(invoiceA2.total).toBe(35000)
    expect(invoiceB.total).toBe(32000)
    expect(invoiceB.lines.map((line) => line.description).sort()).toEqual(['Sports', 'Tuition'])

    // Re-running is idempotent: all students already have an invoice.
    const second = await generateInvoices(admin, { termId: term.id })
    expect(second).toMatchObject({
      created: 0,
      skipped: 3,
      skippedExisting: 3,
      skippedNoItems: 0,
      invoiceIds: [],
    })
    expect(await testPrisma.invoice.count({ where: { schoolId: admin.activeSchool.id } })).toBe(3)

    // A term with no fee items skips students without creating invoices.
    const term2 = await createTerm(admin, 'Second Term', false, '2027/2028')
    const noItems = await generateInvoices(admin, { termId: term2.id })
    expect(noItems).toMatchObject({
      created: 0,
      skipped: 3,
      skippedExisting: 0,
      skippedNoItems: 3,
    })

    // Class-scoped generation only touches that class; later widening creates the rest.
    await createFeeItem(admin, { name: 'Tuition', amount: 10000, termId: term2.id })
    const classOnly = await generateInvoices(admin, {
      termId: term2.id,
      classArmId: classA.id,
    })
    expect(classOnly).toMatchObject({ created: 2, total: 2, skipped: 0 })
    const rest = await generateInvoices(admin, { termId: term2.id })
    expect(rest).toMatchObject({ created: 1, total: 3, skippedExisting: 2 })

    const audit = await testPrisma.auditLog.findFirst({
      where: {
        schoolId: admin.activeSchool.id,
        action: 'fee_invoices.generated',
        targetId: term.id,
      },
    })
    expect(audit).not.toBeNull()
    expect(audit?.actorUserId).toBe(admin.user.id)
    expect(audit?.metadata).toMatchObject({ created: 3, skippedExisting: 0, skippedNoItems: 0 })
  })

  it('lists, filters, summarizes and exports invoices', async () => {
    const { admin, classArm, term, invoice } = await setupInvoice({ total: 20000 })
    const secondStudent = await addStudent(admin, {
      admissionNo: 'ADM102',
      name: 'Bola Two',
      classArmId: classArm.id,
    })
    await generateInvoices(admin, { termId: term.id, classArmId: classArm.id })

    const paged = await request(app)
      .get(`${base(admin)}/fees/invoices`)
      .query({ page: 1, pageSize: 1 })
      .set(auth(admin.accessToken))
    expect(paged.status).toBe(200)
    expect(paged.body.invoices).toHaveLength(1)
    expect(paged.body.pagination).toMatchObject({ page: 1, pageSize: 1, total: 2, totalPages: 2 })

    const bySearch = await request(app)
      .get(`${base(admin)}/fees/invoices`)
      .query({ search: 'ADM102' })
      .set(auth(admin.accessToken))
    expect(bySearch.body.invoices).toHaveLength(1)
    expect(bySearch.body.invoices[0].student.id).toBe(secondStudent.profileId)

    const byClass = await listInvoices(admin, { classArmId: classArm.id, termId: term.id })
    expect(byClass.invoices).toHaveLength(2)

    const emptyClass = await createClass(admin, 'JSS 3', 'C')
    const none = await listInvoices(admin, { classArmId: emptyClass.id })
    expect(none.invoices).toHaveLength(0)

    // Record a partial payment and verify status filter + dashboard summary.
    const payment = await request(app)
      .post(`${base(admin)}/fees/invoices/${invoice.id}/payments`)
      .set(auth(admin.accessToken))
      .send({ amount: 5000, method: 'CASH' })
    expect(payment.status).toBe(201)

    const partialFilter = await listInvoices(admin, { status: 'PARTIAL' })
    expect(partialFilter.invoices).toHaveLength(1)
    expect(partialFilter.invoices[0].id).toBe(invoice.id)
    const unpaidFilter = await listInvoices(admin, { status: 'UNPAID' })
    expect(unpaidFilter.invoices).toHaveLength(1)
    expect(unpaidFilter.invoices[0]!.student.id).toBe(secondStudent.profileId)
    expect(unpaidFilter.invoices[0]!.id).not.toBe(invoice.id)

    const summary = await request(app)
      .get(`${base(admin)}/fees/summary`)
      .query({ termId: term.id })
      .set(auth(admin.accessToken))
    expect(summary.status).toBe(200)
    expect(summary.body).toEqual({
      counts: { UNPAID: 1, PARTIAL: 1, PAID: 0, total: 2 },
      totals: { billed: 40000, collected: 5000, outstanding: 35000 },
    })

    const badQuery = await request(app)
      .get(`${base(admin)}/fees/invoices`)
      .query({ status: 'BOGUS' })
      .set(auth(admin.accessToken))
    expect(badQuery.status).toBe(400)

    const exported = await request(app)
      .get(`${base(admin)}/fees/invoices/export`)
      .query({ termId: term.id })
      .set(auth(admin.accessToken))
      .buffer(true)
      .parse(binaryParser)
    expect(exported.status).toBe(200)
    expect(exported.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    expect(exported.headers['content-disposition']).toContain('attachment')
    expect((exported.body as Buffer).subarray(0, 2).toString()).toBe('PK')
    expect((exported.body as Buffer).length).toBeGreaterThan(100)

    // Student and staff cannot access admin invoice endpoints.
    const studentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'adm101@students.example.com', password: STUDENT_PASSWORD })
    expect(studentLogin.status).toBe(200)
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/invoices`)
          .set(auth(studentLogin.body.accessToken))
      ).status,
    ).toBe(403)
    const staff = await addStaff(admin)
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/summary`)
          .set(auth(staff.token))
      ).status,
    ).toBe(403)
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/invoices/export`)
          .set(auth(staff.token))
      ).status,
    ).toBe(403)
  })

  it('records manual payments with transitions, receipts, audit, notifications and rejects overpayment', async () => {
    const { admin, student, invoice } = await setupInvoice({
      total: 20000,
      withChannels: true,
    })
    const shortCode = schoolShortCode(admin.activeSchool.slug)
    const receiptPrefix = `RCPT-${shortCode}-`

    const partial = await request(app)
      .post(`${base(admin)}/fees/invoices/${invoice.id}/payments`)
      .set(auth(admin.accessToken))
      .send({
        amount: 8000,
        method: 'CASH',
        reference: 'CASH-001',
        note: 'Front desk',
        paidAt: '2026-09-15T10:00:00.000Z',
      })
    expect(partial.status).toBe(201)
    expect(partial.body.payment).toMatchObject({
      amount: 8000,
      method: 'CASH',
      status: 'SUCCESS',
      reference: 'CASH-001',
      note: 'Front desk',
      recordedBy: admin.user.id,
      receiptNo: `${receiptPrefix}0001`,
    })
    expect(partial.body.payment.providerRef).toMatch(/^MAN-/)
    expect(partial.body.invoice).toMatchObject({
      status: 'PARTIAL',
      total: 20000,
      paid: 8000,
      balance: 12000,
    })
    const firstPaymentId = partial.body.payment.id as string

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'fee.payment_recorded', targetId: firstPaymentId },
    })
    expect(audit).not.toBeNull()
    expect(audit?.actorUserId).toBe(admin.user.id)
    expect(audit?.metadata).toMatchObject({
      invoiceId: invoice.id,
      amount: 8000,
      method: 'CASH',
      receiptNo: `${receiptPrefix}0001`,
      invoiceStatus: 'PARTIAL',
    })

    const notification = await testPrisma.notification.findFirst({
      where: { userId: student.userId, schoolId: admin.activeSchool.id, type: 'FEE_PAYMENT' },
    })
    expect(notification).not.toBeNull()
    expect(notification?.link).toBe('/student/fees')
    expect(notification?.title).toContain(`${receiptPrefix}0001`)

    const outbox = await testPrisma.outboxMessage.findMany({
      where: {
        schoolId: admin.activeSchool.id,
        recipientUserId: student.userId,
        kind: 'FEE_RECEIPT',
      },
    })
    expect(outbox).toHaveLength(2)
    expect(outbox.map((message) => message.provider).sort()).toEqual(['EMAIL', 'SMS'])
    expect(outbox.every((message) => message.body.includes(`${receiptPrefix}0001`))).toBe(true)
    expect(outbox.every((message) => message.payload && (message.payload as { paymentId?: string }).paymentId === firstPaymentId)).toBe(true)

    const overpay = await request(app)
      .post(`${base(admin)}/fees/invoices/${invoice.id}/payments`)
      .set(auth(admin.accessToken))
      .send({ amount: 12001, method: 'TRANSFER', reference: 'BANK-OVER' })
    expect(overpay.status).toBe(409)
    expect(overpay.body.error.code).toBe('OVERPAYMENT')

    const invalidAmount = await request(app)
      .post(`${base(admin)}/fees/invoices/${invoice.id}/payments`)
      .set(auth(admin.accessToken))
      .send({ amount: 0, method: 'CASH' })
    expect(invalidAmount.status).toBe(400)

    const finalPayment = await request(app)
      .post(`${base(admin)}/fees/invoices/${invoice.id}/payments`)
      .set(auth(admin.accessToken))
      .send({ amount: 12000, method: 'TRANSFER', reference: 'BANK-002' })
    expect(finalPayment.status).toBe(201)
    expect(finalPayment.body.payment.receiptNo).toBe(`${receiptPrefix}0002`)
    expect(finalPayment.body.invoice).toMatchObject({
      status: 'PAID',
      paid: 20000,
      balance: 0,
    })

    const alreadyPaid = await request(app)
      .post(`${base(admin)}/fees/invoices/${invoice.id}/payments`)
      .set(auth(admin.accessToken))
      .send({ amount: 1, method: 'CASH' })
    expect(alreadyPaid.status).toBe(409)
    expect(alreadyPaid.body.error.code).toBe('INVOICE_ALREADY_PAID')

    // Receipt is available to the owning student and admin, not other students or staff.
    const receipt = await request(app)
      .get(`${base(admin)}/fees/payments/${firstPaymentId}/receipt`)
      .set(auth(student.token))
    expect(receipt.status).toBe(200)
    expect(receipt.body.receiptNo).toBe(`${receiptPrefix}0001`)
    expect(receipt.body.school.name).toBe(admin.activeSchool.name)
    expect(receipt.body.invoice.lines).toHaveLength(1)
    expect(receipt.body.payment).toMatchObject({
      amount: 8000,
      method: 'CASH',
      recordedByName: 'School Admin',
    })

    const adminReceipt = await request(app)
      .get(`${base(admin)}/fees/payments/${firstPaymentId}/receipt`)
      .set(auth(admin.accessToken))
    expect(adminReceipt.status).toBe(200)

    const staff = await addStaff(admin)
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/payments/${firstPaymentId}/receipt`)
          .set(auth(staff.token))
      ).status,
    ).toBe(403)

    const otherStudent = await addStudent(admin, {
      admissionNo: 'ADM999',
      name: 'Other Student',
      classArmId: invoice.student.classArmId as string,
    })
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/payments/${firstPaymentId}/receipt`)
          .set(auth(otherStudent.token))
      ).status,
    ).toBe(404)

    // Student fees endpoints expose only the student's own data.
    const myFees = await request(app)
      .get(`${base(admin)}/fees/me`)
      .set(auth(student.token))
    expect(myFees.status).toBe(200)
    expect(myFees.body.student.admissionNo).toBe('ADM101')
    expect(myFees.body.invoices).toHaveLength(1)
    expect(myFees.body.invoices[0]).toMatchObject({ status: 'PAID', paid: 20000, balance: 0 })
    expect(myFees.body.payments).toHaveLength(2)
    expect(myFees.body.summary).toMatchObject({
      invoiceCount: 1,
      counts: { UNPAID: 0, PARTIAL: 0, PAID: 1 },
      totals: { billed: 20000, paid: 20000, outstanding: 0 },
    })

    const ownInvoice = await request(app)
      .get(`${base(admin)}/fees/me/invoices/${invoice.id}`)
      .set(auth(student.token))
    expect(ownInvoice.status).toBe(200)
    expect(ownInvoice.body.invoice.id).toBe(invoice.id)

    const foreignInvoice = await request(app)
      .get(`${base(admin)}/fees/me/invoices/${invoice.id}`)
      .set(auth(otherStudent.token))
    expect(foreignInvoice.status).toBe(404)
    expect(foreignInvoice.body.error.code).toBe('INVOICE_NOT_FOUND')

    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/me`)
          .set(auth(admin.accessToken))
      ).status,
    ).toBe(403)
  })

  it('initializes Paystack with server-computed amount and verifies idempotently', async () => {
    const { admin, invoice, student, classArm, term } = await setupInvoice({ total: 20000 })

    // Paystack settings validation + persistence.
    const invalidSettings = await request(app)
      .patch(`${base(admin)}`)
      .set(auth(admin.accessToken))
      .send({ settings: { paystackSubaccountCode: 'bad code!' } })
    expect(invalidSettings.status).toBe(400)
    const invalidAccount = await request(app)
      .patch(`${base(admin)}`)
      .set(auth(admin.accessToken))
      .send({ settings: { paystackAccountNumber: 'abc' } })
    expect(invalidAccount.status).toBe(400)
    const settingsRes = await request(app)
      .patch(`${base(admin)}`)
      .set(auth(admin.accessToken))
      .send({
        settings: {
          paystackSubaccountCode: 'ACCT_test123',
          paystackSubaccountName: 'Oak Ridge School',
          paystackBankName: 'Test Bank',
          paystackAccountNumber: '0123456789',
        },
      })
    expect(settingsRes.status).toBe(200)
    expect(settingsRes.body.settings).toMatchObject({
      paystackSubaccountCode: 'ACCT_test123',
      paystackSubaccountName: 'Oak Ridge School',
      paystackBankName: 'Test Bank',
      paystackAccountNumber: '0123456789',
    })

    const initialize = await request(app)
      .post('/api/payments/paystack/initialize')
      .set(auth(student.token))
      .send({ invoiceId: invoice.id, amount: 1 })
    expect(initialize.status).toBe(200)
    expect(initialize.body).toMatchObject({
      amount: 20000,
      mock: true,
      provider: 'mock',
    })
    const reference = initialize.body.reference as string
    expect(reference).toMatch(/^SAM-/)
    expect(initialize.body.authorizationUrl).toContain(
      `/student/fees/callback?reference=${encodeURIComponent(reference)}`,
    )

    const pending = await testPrisma.payment.findUniqueOrThrow({ where: { providerRef: reference } })
    expect(pending).toMatchObject({
      invoiceId: invoice.id,
      amount: 20000,
      method: 'PAYSTACK',
      status: 'PENDING',
    })
    const mockTxn = getMockPaystackTransaction(reference)
    expect(mockTxn).toMatchObject({ amountKobo: 2000000, subaccount: 'ACCT_test123' })

    const auditInit = await testPrisma.auditLog.findFirst({
      where: { action: 'fee.paystack_initialized', targetId: pending.id },
    })
    expect(auditInit?.metadata).toMatchObject({ amount: 20000, amountKobo: 2000000 })

    // Access control on verify: staff forbidden, other student 404.
    const staff = await addStaff(admin)
    const staffVerify = await request(app)
      .post('/api/payments/paystack/verify')
      .set(auth(staff.token))
      .send({ reference })
    expect(staffVerify.status).toBe(403)

    const otherStudent = await addStudent(admin, {
      admissionNo: 'ADM202',
      name: 'Other Student',
      classArmId: classArm.id,
    })
    const otherVerify = await request(app)
      .post('/api/payments/paystack/verify')
      .set(auth(otherStudent.token))
      .send({ reference })
    expect(otherVerify.status).toBe(404)
    expect(otherVerify.body.error.code).toBe('INVOICE_NOT_FOUND')

    const strangerAdmin = await createAdmin('stranger@example.com', 'Stranger School')
    const strangerVerify = await request(app)
      .post('/api/payments/paystack/verify')
      .set(auth(strangerAdmin.accessToken))
      .send({ reference })
    expect(strangerVerify.status).toBe(403)

    const unknown = await request(app)
      .post('/api/payments/paystack/verify')
      .set(auth(student.token))
      .send({ reference: 'SAM-DOES-NOT-EXIST' })
    expect(unknown.status).toBe(404)

    const verify = await request(app)
      .post('/api/payments/paystack/verify')
      .set(auth(student.token))
      .send({ reference })
    expect(verify.status).toBe(200)
    expect(verify.body.status).toBe('SUCCESS')
    expect(verify.body.alreadyProcessed).toBe(false)
    expect(verify.body.payment).toMatchObject({ status: 'SUCCESS', amount: 20000 })
    expect(verify.body.payment.receiptNo).toMatch(/^RCPT-[A-Z0-9]+-0001$/)
    expect(verify.body.invoice).toMatchObject({ status: 'PAID', paid: 20000, balance: 0 })

    const settledAudit = await testPrisma.auditLog.findFirst({
      where: { action: 'fee.paystack_settled', targetId: pending.id },
    })
    expect(settledAudit?.metadata).toMatchObject({ amount: 20000, source: 'verify' })

    const notificationsAfterFirst = await testPrisma.notification.count({
      where: { userId: student.userId, type: 'FEE_PAYMENT' },
    })
    const outboxAfterFirst = await testPrisma.outboxMessage.count({
      where: { recipientUserId: student.userId, kind: 'FEE_RECEIPT' },
    })
    expect(notificationsAfterFirst).toBe(1)
    expect(outboxAfterFirst).toBe(2)

    // Replaying verify is idempotent and does not duplicate side effects.
    const replay = await request(app)
      .post('/api/payments/paystack/verify')
      .set(auth(student.token))
      .send({ reference })
    expect(replay.status).toBe(200)
    expect(replay.body.status).toBe('SUCCESS')
    expect(replay.body.alreadyProcessed).toBe(true)
    expect(replay.body.payment.id).toBe(verify.body.payment.id)
    expect(replay.body.payment.receiptNo).toBe(verify.body.payment.receiptNo)
    expect(
      await testPrisma.notification.count({
        where: { userId: student.userId, type: 'FEE_PAYMENT' },
      }),
    ).toBe(1)
    expect(
      await testPrisma.outboxMessage.count({
        where: { recipientUserId: student.userId, kind: 'FEE_RECEIPT' },
      }),
    ).toBe(2)
    expect(
      await testPrisma.payment.count({ where: { invoiceId: invoice.id, status: 'SUCCESS' } }),
    ).toBe(1)

    const paidInit = await request(app)
      .post('/api/payments/paystack/initialize')
      .set(auth(student.token))
      .send({ invoiceId: invoice.id })
    expect(paidInit.status).toBe(409)
    expect(paidInit.body.error.code).toBe('INVOICE_ALREADY_PAID')

    // Admin of the school can also initialize/verify for another student's invoice.
    const secondStudent = await addStudent(admin, {
      admissionNo: 'ADM303',
      name: 'Third Student',
      classArmId: classArm.id,
    })
    const term2 = await createTerm(admin, 'Second Term', false, '2027/2028')
    await createFeeItem(admin, { name: 'Tuition', amount: 15000, termId: term2.id })
    await generateInvoices(admin, { termId: term2.id, classArmId: classArm.id })
    const term2Invoices = await listInvoices(admin, { termId: term2.id })
    const secondInvoice = term2Invoices.invoices.find(
      (inv) => inv.student.id === secondStudent.profileId,
    )!
    const adminInit = await request(app)
      .post('/api/payments/paystack/initialize')
      .set(auth(admin.accessToken))
      .send({ invoiceId: secondInvoice.id })
    expect(adminInit.status).toBe(200)
    expect(adminInit.body.amount).toBe(15000)
    const adminVerify = await request(app)
      .post('/api/payments/paystack/verify')
      .set(auth(admin.accessToken))
      .send({ reference: adminInit.body.reference })
    expect(adminVerify.status).toBe(200)
    expect(adminVerify.body.status).toBe('SUCCESS')
    expect(adminVerify.body.invoice.status).toBe('PAID')
  })

  it('accepts only signed Paystack webhooks and settles idempotently', async () => {
    const { admin, invoice, student } = await setupInvoice({ total: 12000 })

    const initialize = await request(app)
      .post('/api/payments/paystack/initialize')
      .set(auth(student.token))
      .send({ invoiceId: invoice.id })
    expect(initialize.status).toBe(200)
    const reference = initialize.body.reference as string
    const payment = await testPrisma.payment.findUniqueOrThrow({ where: { providerRef: reference } })

    const payload = JSON.stringify({
      event: 'charge.success',
      data: { reference, amount: 1200000, status: 'success' },
    })
    const sign = (body: string) =>
      createHmac('sha512', env.PAYSTACK_SECRET_KEY).update(body).digest('hex')

    const invalid = await request(app)
      .post('/api/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', 'deadbeef')
      .send(payload)
    expect(invalid.status).toBe(401)
    expect(invalid.body.error.code).toBe('INVALID_SIGNATURE')
    expect((await testPrisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe(
      'PENDING',
    )

    const valid = await request(app)
      .post('/api/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', sign(payload))
      .send(payload)
    expect(valid.status).toBe(200)
    expect(valid.body).toMatchObject({ received: true, settled: true, duplicate: false })

    const settled = await testPrisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(settled.status).toBe('SUCCESS')
    expect(settled.receiptNo).toMatch(/^RCPT-/)
    const updatedInvoice = await testPrisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })
    expect(updatedInvoice.status).toBe('PAID')
    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'fee.paystack_settled', targetId: payment.id },
    })
    expect(audit?.actorUserId).toBeNull()
    expect(audit?.metadata).toMatchObject({ source: 'webhook', amount: 12000 })
    expect(
      await testPrisma.notification.count({ where: { userId: student.userId, type: 'FEE_PAYMENT' } }),
    ).toBe(1)
    expect(
      await testPrisma.outboxMessage.count({ where: { recipientUserId: student.userId, kind: 'FEE_RECEIPT' } }),
    ).toBe(2)

    // Replaying the same webhook is safe and creates no duplicate rows.
    const replay = await request(app)
      .post('/api/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', sign(payload))
      .send(payload)
    expect(replay.status).toBe(200)
    expect(replay.body).toMatchObject({ received: true, duplicate: true })
    expect(
      await testPrisma.notification.count({ where: { userId: student.userId, type: 'FEE_PAYMENT' } }),
    ).toBe(1)
    expect(
      await testPrisma.outboxMessage.count({ where: { recipientUserId: student.userId, kind: 'FEE_RECEIPT' } }),
    ).toBe(2)

    // Unknown references and unrelated events are acknowledged but ignored.
    const unknownPayload = JSON.stringify({
      event: 'charge.success',
      data: { reference: 'SAM-UNKNOWN', amount: 100, status: 'success' },
    })
    const unknownRes = await request(app)
      .post('/api/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', sign(unknownPayload))
      .send(unknownPayload)
    expect(unknownRes.status).toBe(200)
    expect(unknownRes.body.ignored).toBe(true)

    const otherEvent = JSON.stringify({ event: 'transfer.success', data: {} })
    const otherRes = await request(app)
      .post('/api/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', sign(otherEvent))
      .send(otherEvent)
    expect(otherRes.status).toBe(200)
    expect(otherRes.body.ignored).toBe(true)

    // Amount mismatch marks the pending payment FAILED and leaves the invoice unpaid.
    const term2 = await createTerm(admin, 'Second Term', false, '2027/2028')
    const classArm = await testPrisma.classArm.findFirstOrThrow({
      where: { schoolId: admin.activeSchool.id },
    })
    const termStudent = await addStudent(admin, {
      admissionNo: 'ADM404',
      name: 'Mismatch Student',
      classArmId: classArm.id,
    })
    await createFeeItem(admin, { name: 'Tuition', amount: 9000, termId: term2.id })
    await generateInvoices(admin, { termId: term2.id, classArmId: classArm.id })
    const term2Invoices = await listInvoices(admin, { termId: term2.id })
    const mismatchInvoice = term2Invoices.invoices.find(
      (inv) => inv.student.id === termStudent.profileId,
    )!
    const mismatchInit = await request(app)
      .post('/api/payments/paystack/initialize')
      .set(auth(termStudent.token))
      .send({ invoiceId: mismatchInvoice.id })
    expect(mismatchInit.status).toBe(200)
    const mismatchRef = mismatchInit.body.reference as string
    const mismatchPayment = await testPrisma.payment.findUniqueOrThrow({
      where: { providerRef: mismatchRef },
    })
    const mismatchPayload = JSON.stringify({
      event: 'charge.success',
      data: { reference: mismatchRef, amount: 100, status: 'success' },
    })
    const mismatchRes = await request(app)
      .post('/api/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', sign(mismatchPayload))
      .send(mismatchPayload)
    expect(mismatchRes.status).toBe(200)
    expect(mismatchRes.body.failed).toBe(true)
    expect(
      (await testPrisma.payment.findUniqueOrThrow({ where: { id: mismatchPayment.id } })).status,
    ).toBe('FAILED')
    expect(
      (await testPrisma.invoice.findUniqueOrThrow({ where: { id: mismatchInvoice.id } })).status,
    ).toBe('UNPAID')
  })

  it('enforces tenant isolation across schools on fee endpoints', async () => {
    const adminA = await createAdmin('admina@example.com', 'School A')
    const adminB = await createAdmin('adminb@example.com', 'School B')
    const classA = await createClass(adminA)
    const termA = await createTerm(adminA)
    const studentA = await addStudent(adminA, {
      admissionNo: 'ADM101',
      name: 'Tenant A Student',
      classArmId: classA.id,
    })
    await createFeeItem(adminA, { name: 'Tuition', amount: 15000, termId: termA.id })
    await generateInvoices(adminA, { termId: termA.id, classArmId: classA.id })
    const [invoiceA] = (await listInvoices(adminA, { termId: termA.id })).invoices

    // Admin B cannot use school A's path, and cannot reference A's records via own path.
    expect(
      (
        await request(app)
          .get(`${base(adminA)}/fees/invoices`)
          .set(auth(adminB.accessToken))
      ).status,
    ).toBe(403)
    expect(
      (
        await request(app)
          .post(`${base(adminB)}/fees/invoices/generate`)
          .set(auth(adminB.accessToken))
          .send({ termId: termA.id })
      ).status,
    ).toBe(404)
    expect(
      (
        await request(app)
          .post(`${base(adminB)}/fees/invoices/${invoiceA!.id}/payments`)
          .set(auth(adminB.accessToken))
          .send({ amount: 1000, method: 'CASH' })
      ).status,
    ).toBe(404)
    expect(
      (
        await request(app)
          .post('/api/payments/paystack/initialize')
          .set(auth(adminB.accessToken))
          .send({ invoiceId: invoiceA!.id })
      ).status,
    ).toBe(403)

    // School B has its own isolated fee list.
    expect((await listInvoices(adminB)).invoices).toHaveLength(0)
    const summaryB = await request(app)
      .get(`${base(adminB)}/fees/summary`)
      .set(auth(adminB.accessToken))
    expect(summaryB.status).toBe(200)
    expect(summaryB.body.counts.total).toBe(0)

    // Student A cannot read their invoice through school B's path.
    expect(
      (
        await request(app)
          .get(`${base(adminB)}/fees/me`)
          .set(auth(studentA.token))
      ).status,
    ).toBe(403)
  })
})
