import ExcelJS from 'exceljs'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { grantTestModules, testPrisma } from './db.js'

const PASSWORD = 'password123'

type AdminSession = {
  user: { id: string; email: string }
  activeSchool: { id: string; name: string; slug: string }
  accessToken: string
}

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
  await grantTestModules(admin.activeSchool.id, ['results', 'sessionsFees'])
  return admin
}

async function createSession(admin: AdminSession, name = '2025/2026') {
  const res = await request(app)
    .post(`${base(admin)}/academic/sessions`)
    .set(auth(admin.accessToken))
    .send({ name })
  expect(res.status).toBe(201)
  return res.body as { id: string; name: string }
}

async function createClass(
  admin: AdminSession,
  sessionId: string,
  level = 'JSS 1',
  arm = 'A',
) {
  const res = await request(app)
    .post(`${base(admin)}/academic/classes`)
    .set(auth(admin.accessToken))
    .send({ sessionId, level, arm })
  expect(res.status).toBe(201)
  return res.body as { id: string; level: string; arm: string }
}

async function createStudent(
  admin: AdminSession,
  input: { admissionNo: string; fullName: string; classArmId?: string },
) {
  const res = await request(app)
    .post(`${base(admin)}/students`)
    .set(auth(admin.accessToken))
    .send({
      admissionNo: input.admissionNo,
      fullName: input.fullName,
      classArmId: input.classArmId,
      email: `${input.admissionNo.toLowerCase()}@students.example.com`,
      phone: '+2348012345678',
      passwordFields: ['admissionNo', 'fullName'],
    })
  expect(res.status).toBe(201)
  return res.body.student as { id: string; admissionNo: string; fullName: string }
}

function parseJsonBody(res: request.Response): Record<string, any> {
  if (typeof res.body === 'object' && res.body !== null && Object.keys(res.body).length > 0) {
    return res.body
  }
  return JSON.parse(res.text)
}

describe('Phase 8 — exports', () => {
  it('exports students Excel, site JSON (including drafts) and a full safe school bundle', async () => {
    const admin = await createAdmin()
    const session = await createSession(admin)
    const classArm = await createClass(admin, session.id)
    const studentA = await createStudent(admin, {
      admissionNo: 'EXP001',
      fullName: 'Ada Student',
      classArmId: classArm.id,
    })
    const studentB = await createStudent(admin, {
      admissionNo: 'EXP002',
      fullName: 'Bola Student',
      classArmId: classArm.id,
    })
    expect(studentA.id).toBeTruthy()
    expect(studentB.id).toBeTruthy()

    const draftPageRes = await request(app)
      .post(`${base(admin)}/site/pages`)
      .set(auth(admin.accessToken))
      .send({ title: 'Draft Page', slug: 'draft-page' })
    expect(draftPageRes.status).toBe(201)
    const blockRes = await request(app)
      .post(`${base(admin)}/site/pages/${draftPageRes.body.id}/blocks`)
      .set(auth(admin.accessToken))
      .send({ type: 'richText', config: { heading: 'Draft', body: 'Draft body text' } })
    expect(blockRes.status).toBe(201)

    // Students Excel export
    const studentsExport = await request(app)
      .get(`${base(admin)}/students/export`)
      .set(auth(admin.accessToken))
      .buffer(true)
      .parse(binaryParser)
    expect(studentsExport.status).toBe(200)
    expect(studentsExport.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    expect(studentsExport.headers['content-disposition']).toBe(
      'attachment; filename="students.xlsx"',
    )
    const studentsBuffer = studentsExport.body as Buffer
    expect(studentsBuffer.subarray(0, 2).toString()).toBe('PK')
    const studentsWorkbook = new ExcelJS.Workbook()
    await studentsWorkbook.xlsx.load(studentsBuffer as any)
    const studentsSheet = studentsWorkbook.worksheets[0]!
    expect(studentsSheet.rowCount).toBe(3)
    expect(studentsSheet.getRow(1).getCell(1).value).toBe('Admission No')
    expect(studentsSheet.getRow(1).getCell(2).value).toBe('Full Name')
    const exportedAdmissions = [2, 3].map((row) => studentsSheet.getRow(row).getCell(1).value)
    expect(exportedAdmissions.sort()).toEqual(['EXP001', 'EXP002'])
    expect(
      await testPrisma.auditLog.findFirst({
        where: { schoolId: admin.activeSchool.id, action: 'students.exported' },
      }),
    ).toMatchObject({ actorUserId: admin.user.id, metadata: { count: 2 } })

    // Site JSON export includes drafts and theme
    const siteExport = await request(app)
      .get(`${base(admin)}/site/export`)
      .set(auth(admin.accessToken))
    expect(siteExport.status).toBe(200)
    expect(siteExport.headers['content-disposition']).toBe(
      `attachment; filename="site-${admin.activeSchool.slug}.json"`,
    )
    const sitePayload = parseJsonBody(siteExport)
    expect(sitePayload.school.name).toBe(admin.activeSchool.name)
    expect(sitePayload.school.theme).toMatchObject({
      primaryColor: expect.any(String),
      secondaryColor: expect.any(String),
    })
    expect(sitePayload.pages.map((page: { slug: string }) => page.slug)).toEqual(
      expect.arrayContaining(['home', 'draft-page']),
    )
    const draftPage = sitePayload.pages.find(
      (page: { slug: string }) => page.slug === 'draft-page',
    )
    expect(draftPage.status).toBe('DRAFT')
    expect(draftPage.blocks).toHaveLength(1)
    expect(draftPage.blocks[0].config.body).toBe('Draft body text')
    expect(
      await testPrisma.auditLog.findFirst({
        where: { schoolId: admin.activeSchool.id, action: 'site.exported' },
      }),
    ).toBeTruthy()

    // Full school export
    const fullExport = await request(app)
      .get(`${base(admin)}/export`)
      .set(auth(admin.accessToken))
    expect(fullExport.status).toBe(200)
    expect(fullExport.headers['content-disposition']).toBe(
      `attachment; filename="school-${admin.activeSchool.slug}-export.json"`,
    )
    const fullText = JSON.stringify(parseJsonBody(fullExport))
    const fullPayload = JSON.parse(fullText)
    expect(fullPayload.school).toMatchObject({
      id: admin.activeSchool.id,
      name: admin.activeSchool.name,
      slug: admin.activeSchool.slug,
    })
    expect(fullPayload.students).toHaveLength(2)
    expect(fullPayload.students.map((s: { admissionNo: string }) => s.admissionNo)).toEqual(
      expect.arrayContaining(['EXP001', 'EXP002']),
    )
    expect(fullPayload.students[0]).not.toHaveProperty('passwordHash')
    expect(fullPayload.academic.classArms).toHaveLength(1)
    expect(fullPayload.site.pages.map((page: { slug: string }) => page.slug)).toContain(
      'draft-page',
    )
    expect(fullPayload.billing.subscription.status).toBe('ACTIVE')
    expect(fullText).not.toMatch(/passwordHash|tokenHash|refreshToken|accessToken|resetToken/)
    const adminUser = await testPrisma.user.findUniqueOrThrow({
      where: { id: admin.user.id },
    })
    expect(fullText).not.toContain(adminUser.passwordHash)
    const studentUser = await testPrisma.user.findUniqueOrThrow({
      where: { id: (await testPrisma.studentProfile.findUniqueOrThrow({ where: { id: studentA.id } })).userId },
    })
    expect(fullText).not.toContain(studentUser.passwordHash)
    expect(
      await testPrisma.auditLog.findFirst({
        where: { schoolId: admin.activeSchool.id, action: 'school.data_exported' },
      }),
    ).toMatchObject({
      actorUserId: admin.user.id,
      targetType: 'School',
      targetId: admin.activeSchool.id,
      metadata: expect.objectContaining({ students: 2 }),
    })
  })

  it('exports report cards and fee payments workbooks with validation and audits', async () => {
    const admin = await createAdmin()
    const session = await createSession(admin)
    const classA = await createClass(admin, session.id, 'JSS 1', 'A')
    const classB = await createClass(admin, session.id, 'JSS 2', 'A')

    const termRes = await request(app)
      .post(`${base(admin)}/academic/terms`)
      .set(auth(admin.accessToken))
      .send({ sessionId: session.id, name: 'First Term', isCurrent: true })
    expect(termRes.status).toBe(201)
    const termId = termRes.body.id as string

    const student = await createStudent(admin, {
      admissionNo: 'EXP101',
      fullName: 'Chidi Result',
      classArmId: classA.id,
    })
    const summary = await testPrisma.resultSummary.create({
      data: {
        schoolId: admin.activeSchool.id,
        studentId: student.id,
        classArmId: classA.id,
        termId,
        total: 345,
        average: 86.25,
        grade: 'A',
        position: 1,
        subjectCount: 4,
        subjects: [
          {
            subjectId: 'sub-1',
            subjectName: 'Mathematics',
            components: [],
            total: 92,
            grade: 'A',
            remark: 'Excellent',
          },
          {
            subjectId: 'sub-2',
            subjectName: 'English Language',
            components: [],
            total: 78,
            grade: 'A',
            remark: 'Excellent',
          },
        ] as any,
        attendancePresent: 58,
        attendanceTotal: 60,
        classTeacherRemark: 'Outstanding term',
        principalRemark: 'Keep soaring',
      },
    })
    await testPrisma.resultPublication.create({
      data: {
        schoolId: admin.activeSchool.id,
        classArmId: classA.id,
        termId,
        status: 'PUBLISHED',
        publishedById: admin.user.id,
        publishedAt: new Date(),
      },
    })

    const reportRes = await request(app)
      .get(
        `${base(admin)}/results/report-cards/export?classArmId=${classA.id}&termId=${termId}`,
      )
      .set(auth(admin.accessToken))
      .buffer(true)
      .parse(binaryParser)
    expect(reportRes.status).toBe(200)
    expect(reportRes.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    expect(reportRes.headers['content-disposition']).toBe(
      'attachment; filename="report-cards-JSS-1-A-First-Term.xlsx"',
    )
    const reportWorkbook = new ExcelJS.Workbook()
    await reportWorkbook.xlsx.load(reportRes.body as Buffer as any)
    const reportSheet = reportWorkbook.worksheets[0]!
    expect(reportSheet.rowCount).toBe(2)
    const rowValues = reportSheet
      .getRow(2)
      .values as Array<string | number | null>
    expect(rowValues).toEqual(
      expect.arrayContaining([
        'Chidi Result',
        'EXP101',
        'JSS 1 A',
        'First Term',
        345,
        86.25,
        1,
        '58/60',
        'Outstanding term',
        'Keep soaring',
      ]),
    )
    expect(String(rowValues.find((value) => typeof value === 'string' && value.includes('Mathematics')))).toContain(
      'Mathematics: 92 (A)',
    )
    expect(summary.position).toBe(1)
    expect(
      await testPrisma.auditLog.findFirst({
        where: { schoolId: admin.activeSchool.id, action: 'results.report_cards_exported' },
      }),
    ).toMatchObject({ actorUserId: admin.user.id, metadata: expect.objectContaining({ count: 1 }) })

    // Validation and no-summary handling
    const missingQuery = await request(app)
      .get(`${base(admin)}/results/report-cards/export`)
      .set(auth(admin.accessToken))
    expect(missingQuery.status).toBe(400)
    expect(missingQuery.body.error.code).toBe('VALIDATION_ERROR')

    const badClass = await request(app)
      .get(`${base(admin)}/results/report-cards/export?classArmId=missing-class&termId=${termId}`)
      .set(auth(admin.accessToken))
    expect(badClass.status).toBe(404)
    expect(badClass.body.error.code).toBe('CLASS_NOT_FOUND')

    const noSummaries = await request(app)
      .get(`${base(admin)}/results/report-cards/export?classArmId=${classB.id}&termId=${termId}`)
      .set(auth(admin.accessToken))
    expect(noSummaries.status).toBe(404)
    expect(noSummaries.body.error.code).toBe('RESULT_NOT_AVAILABLE')

    // Fee payments export
    const schedule = await testPrisma.termFeeSchedule.create({
      data: {
        schoolId: admin.activeSchool.id,
        termId,
        classArmId: classA.id,
        amount: 25000,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    })
    const termFee = await testPrisma.studentTermFee.create({
      data: {
        schoolId: admin.activeSchool.id,
        studentId: student.id,
        termId,
        classArmId: classA.id,
        scheduleId: schedule.id,
        amount: 25000,
      },
    })
    const rrr = await testPrisma.feeRrr.create({
      data: {
        schoolId: admin.activeSchool.id,
        studentId: student.id,
        studentTermFeeId: termFee.id,
        rrr: 'RRR-EXP-0001',
        orderId: 'ORD-EXP-0001',
        amount: 25000,
        status: 'PAID',
        slipToken: 'slip-exp-0001',
        paidAt: new Date(),
      },
    })
    await testPrisma.feePayment.create({
      data: {
        schoolId: admin.activeSchool.id,
        studentId: student.id,
        studentTermFeeId: termFee.id,
        feeRrrId: rrr.id,
        rrr: rrr.rrr,
        amount: 25000,
        status: 'SUCCESS',
        receiptNo: 'RCPT-EXP-0001',
        paidAt: new Date(),
      },
    })

    const paymentsRes = await request(app)
      .get(`${base(admin)}/fees/payments/export`)
      .set(auth(admin.accessToken))
      .buffer(true)
      .parse(binaryParser)
    expect(paymentsRes.status).toBe(200)
    expect(paymentsRes.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    expect(paymentsRes.headers['content-disposition']).toBe(
      'attachment; filename="fees-payments.xlsx"',
    )
    const paymentsWorkbook = new ExcelJS.Workbook()
    await paymentsWorkbook.xlsx.load(paymentsRes.body as Buffer as any)
    const paymentsSheet = paymentsWorkbook.worksheets[0]!
    expect(paymentsSheet.rowCount).toBe(2)
    const paymentRow = paymentsSheet.getRow(2).values as Array<string | number | null>
    expect(paymentRow).toEqual(
      expect.arrayContaining(['RCPT-EXP-0001', 'EXP101', 'Chidi Result', 25000, 'RRR-EXP-0001']),
    )
    expect(
      await testPrisma.auditLog.findFirst({
        where: { schoolId: admin.activeSchool.id, action: 'fee.payments_exported' },
      }),
    ).toMatchObject({ actorUserId: admin.user.id, metadata: { count: 1 } })
  })
})
