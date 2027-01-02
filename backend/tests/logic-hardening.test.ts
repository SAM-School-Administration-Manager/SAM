import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import * as timetableService from '../src/modules/timetable/timetable.service.js'
import { grantTestModules, testPrisma } from './db.js'

const PASSWORD = 'password123'
const DAY_MS = 24 * 60 * 60 * 1000

type AdminSession = {
  user: { id: string; email: string }
  activeSchool: { id: string; slug: string }
  accessToken: string
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

async function signup(email = 'admin@example.com', schoolName = 'Oak Ridge School') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: PASSWORD,
    schoolName,
  })
  expect(res.status).toBe(201)
  return res.body as AdminSession
}

async function createPlatformAdmin(email = 'platform@sam.test') {
  const passwordHash = await hashPassword(PASSWORD)
  const user = await testPrisma.user.create({
    data: { email, name: 'Platform Admin', passwordHash, platformRole: 'PLATFORM_ADMIN' },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: PASSWORD })
  expect(login.status).toBe(200)
  return { id: user.id, token: login.body.accessToken as string }
}

describe('Logic hardening', () => {
  it('starts schools on the website-only baseline, ignores legacy module JSON and enforces module entitlements', async () => {
    const admin = await signup()
    const schoolId = admin.activeSchool.id
    const base = `/api/schools/${schoolId}`

    const paidPaths = [
      `${base}/results/grading`,
      `${base}/fees/schedules`,
      `${base}/announcements`,
      `${base}/admissions`,
    ]
    for (const path of paidPaths) {
      const res = await request(app).get(path).set(auth(admin.accessToken))
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('MODULE_DISABLED')
    }
    const timetableRes = await request(app)
      .get(`${base}/timetable/periods`)
      .set(auth(admin.accessToken))
    expect(timetableRes.status).toBe(403)
    expect(timetableRes.body.error.code).toBe('MODULE_DISABLED')

    // The website is core and always active, even if legacy JSON says otherwise.
    for (const path of [`${base}/site/pages`, `${base}/domains`]) {
      const res = await request(app).get(path).set(auth(admin.accessToken))
      expect(res.status).toBe(200)
    }

    // Legacy School.modules JSON is ignored for every module, including timed-out/removed ones.
    await testPrisma.school.update({
      where: { id: schoolId },
      data: {
        modules: {
          results: true,
          fees: true,
          announcements: true,
          admissions: true,
          timetable: true,
          website: false,
        },
      },
    })
    for (const path of paidPaths) {
      const res = await request(app).get(path).set(auth(admin.accessToken))
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('MODULE_DISABLED')
    }
    const timetableAfterLegacy = await request(app)
      .get(`${base}/timetable/periods`)
      .set(auth(admin.accessToken))
    expect(timetableAfterLegacy.status).toBe(403)
    expect(timetableAfterLegacy.body.error.code).toBe('MODULE_DISABLED')
    expect((await request(app).get(`${base}/site/pages`).set(auth(admin.accessToken))).status).toBe(
      200,
    )

    const hiddenSession = await testPrisma.academicSession.create({
      data: { schoolId, name: '2025/2026', type: 'MAIN', feesEnabled: true },
    })
    await testPrisma.announcement.create({
      data: {
        schoolId,
        authorId: admin.user.id,
        scope: 'SCHOOL',
        sessionId: hiddenSession.id,
        status: 'PUBLISHED',
        isPublic: true,
        title: 'Hidden Notice',
        body: 'Announcements module is off.',
        publishedAt: new Date(),
      },
    })
    const publicNews = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/announcements`,
    )
    expect(publicNews.status).toBe(200)
    expect(publicNews.body.announcements).toEqual([])

    // Granting the announcement module exposes the retained notice; revoking hides it again.
    await grantTestModules(schoolId, ['announcements', 'sessionsFees'])
    const publicNewsAfterGrant = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/announcements`,
    )
    expect(publicNewsAfterGrant.status).toBe(200)
    expect(publicNewsAfterGrant.body.announcements).toHaveLength(1)
    expect(publicNewsAfterGrant.body.announcements[0].title).toBe('Hidden Notice')

    await testPrisma.schoolModule.update({
      where: { schoolId_moduleKey: { schoolId, moduleKey: 'ANNOUNCEMENTS' } },
      data: { revokedAt: new Date() },
    })
    const publicNewsAfterRevoke = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/announcements`,
    )
    expect(publicNewsAfterRevoke.status).toBe(200)
    expect(publicNewsAfterRevoke.body.announcements).toEqual([])
  })

  it('refuses to cascade-delete academic records that are still referenced', async () => {
    const admin = await signup()
    const schoolId = admin.activeSchool.id
    const base = `/api/schools/${schoolId}/academic`

    const session = await request(app)
      .post(`${base}/sessions`)
      .set(auth(admin.accessToken))
      .send({ name: '2025/2026' })
    expect(session.status).toBe(201)
    const term = await request(app)
      .post(`${base}/terms`)
      .set(auth(admin.accessToken))
      .send({ sessionId: session.body.id, name: 'First Term', isCurrent: true })
    expect(term.status).toBe(201)
    const classRes = await request(app)
      .post(`${base}/classes`)
      .set(auth(admin.accessToken))
      .send({ sessionId: session.body.id, level: 'JSS 1', arm: 'A' })
    expect(classRes.status).toBe(201)
    const subject = await request(app)
      .post(`${base}/subjects`)
      .set(auth(admin.accessToken))
      .send({ sessionId: session.body.id, name: 'Mathematics' })
    expect(subject.status).toBe(201)

    const passwordHash = await hashPassword(PASSWORD)
    const studentUser = await testPrisma.user.create({
      data: { email: 'student@example.com', name: 'Student One', passwordHash },
    })
    const student = await testPrisma.studentProfile.create({
      data: {
        schoolId,
        userId: studentUser.id,
        admissionNo: 'ADM-001',
        phone: '+2348012345678',
        enrollments: {
          create: {
            schoolId,
            sessionId: session.body.id,
            classArmId: classRes.body.id,
          },
        },
      },
    })
    const schedule = await testPrisma.termFeeSchedule.create({
      data: {
        schoolId,
        termId: term.body.id,
        classArmId: classRes.body.id,
        amount: 10000,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    })
    const termFee = await testPrisma.studentTermFee.create({
      data: {
        schoolId,
        studentId: student.id,
        termId: term.body.id,
        classArmId: classRes.body.id,
        scheduleId: schedule.id,
        amount: 10000,
      },
    })
    const rrr = await testPrisma.feeRrr.create({
      data: {
        schoolId,
        studentId: student.id,
        studentTermFeeId: termFee.id,
        rrr: 'RRR-001',
        orderId: 'ORD-001',
        amount: 10000,
        status: 'PAID',
        slipToken: 'slip-token-001',
        paidAt: new Date(),
      },
    })
    const payment = await testPrisma.feePayment.create({
      data: {
        schoolId,
        studentId: student.id,
        studentTermFeeId: termFee.id,
        feeRrrId: rrr.id,
        rrr: rrr.rrr,
        amount: 10000,
        status: 'SUCCESS',
        receiptNo: 'RCP-001',
        paidAt: new Date(),
      },
    })
    const teacher = await testPrisma.user.create({
      data: { email: 'teacher@example.com', name: 'Teacher One', passwordHash },
    })
    await testPrisma.teachingAssignment.create({
      data: {
        schoolId,
        staffUserId: teacher.id,
        classArmId: classRes.body.id,
        subjectId: subject.body.id,
      },
    })

    const deleteTerm = await request(app)
      .delete(`${base}/terms/${term.body.id}`)
      .set(auth(admin.accessToken))
    expect(deleteTerm.status).toBe(409)
    expect(deleteTerm.body.error.code).toBe('TERM_IN_USE')
    expect(await testPrisma.termFeeSchedule.count({ where: { id: schedule.id } })).toBe(1)
    expect(await testPrisma.feePayment.count({ where: { id: payment.id } })).toBe(1)

    const deleteSession = await request(app)
      .delete(`${base}/sessions/${session.body.id}`)
      .set(auth(admin.accessToken))
    expect(deleteSession.status).toBe(409)
    expect(deleteSession.body.error.code).toBe('SESSION_IN_USE')
    expect(await testPrisma.term.count({ where: { sessionId: session.body.id } })).toBe(1)

    const deleteClass = await request(app)
      .delete(`${base}/classes/${classRes.body.id}`)
      .set(auth(admin.accessToken))
    expect(deleteClass.status).toBe(409)
    expect(deleteClass.body.error.code).toBe('CLASS_IN_USE')
    expect(
      await testPrisma.studentEnrollment.count({ where: { classArmId: classRes.body.id } }),
    ).toBe(1)

    const deleteSubject = await request(app)
      .delete(`${base}/subjects/${subject.body.id}`)
      .set(auth(admin.accessToken))
    expect(deleteSubject.status).toBe(409)
    expect(deleteSubject.body.error.code).toBe('SUBJECT_IN_USE')
    expect(await testPrisma.subject.count({ where: { id: subject.body.id } })).toBe(1)
  })

  it('preserves timetable slots when periods are edited and blocks removing a used period', async () => {
    const admin = await signup()
    const schoolId = admin.activeSchool.id
    const base = `/api/schools/${schoolId}`
    const sessionRes = await request(app)
      .post(`${base}/academic/sessions`)
      .set(auth(admin.accessToken))
      .send({ name: '2026/2027' })
    expect(sessionRes.status).toBe(201)
    const classRes = await request(app)
      .post(`${base}/academic/classes`)
      .set(auth(admin.accessToken))
      .send({ sessionId: sessionRes.body.id, level: 'JSS 1', arm: 'A' })
    expect(classRes.status).toBe(201)
    const subject = await request(app)
      .post(`${base}/academic/subjects`)
      .set(auth(admin.accessToken))
      .send({ sessionId: sessionRes.body.id, name: 'Mathematics' })
    expect(subject.status).toBe(201)

    const periods = await timetableService.replacePeriods(schoolId, admin.user.id, {
      periods: [
        { label: 'First', startTime: '08:00', endTime: '08:45', order: 0 },
        { label: 'Second', startTime: '08:45', endTime: '09:30', order: 1 },
      ],
    })
    const [first, second] = periods.periods as Array<{ id: string }>
    const saved = await timetableService.replaceSlots(schoolId, admin.user.id, classRes.body.id, {
      slots: [{ dayOfWeek: 1, periodId: first!.id, subjectId: subject.body.id }],
    })
    expect(saved.slots).toHaveLength(1)

    const updated = await timetableService.replacePeriods(schoolId, admin.user.id, {
      periods: [
        { id: second!.id, label: 'Second Renamed', startTime: '08:45', endTime: '09:30', order: 0 },
        { id: first!.id, label: 'First Renamed', startTime: '08:00', endTime: '08:45', order: 1 },
        { label: 'Third', startTime: '09:45', endTime: '10:30', order: 2 },
      ],
    })
    expect(updated.periods.map((period) => period.label)).toEqual([
      'Second Renamed',
      'First Renamed',
      'Third',
    ])
    const third = updated.periods.find((period) => period.label === 'Third') as { id: string }
    const slotsAfterEdit = await testPrisma.timetableSlot.findMany({
      where: { schoolId },
    })
    expect(slotsAfterEdit).toHaveLength(1)
    expect(slotsAfterEdit[0]?.periodId).toBe(first!.id)

    await expect(
      timetableService.replacePeriods(schoolId, admin.user.id, {
        periods: [
          { id: second!.id, label: 'Second Renamed', startTime: '08:45', endTime: '09:30', order: 0 },
          { id: third.id, label: 'Third', startTime: '09:45', endTime: '10:30', order: 1 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'PERIOD_IN_USE' })
    expect(await testPrisma.timetablePeriod.count({ where: { schoolId } })).toBe(3)

    const removeUnused = await timetableService.replacePeriods(schoolId, admin.user.id, {
      periods: [
        { id: first!.id, label: 'First Renamed', startTime: '08:00', endTime: '08:45', order: 0 },
        { id: third.id, label: 'Third', startTime: '09:45', endTime: '10:30', order: 1 },
      ],
    })
    expect(removeUnused.periods.map((period) => period.label)).toEqual([
      'First Renamed',
      'Third',
    ])
    expect(await testPrisma.timetableSlot.count({ where: { schoolId } })).toBe(1)
  })

  it('syncs expired subscriptions in the platform billing overview and validates manual payment amount', async () => {
    const admin = await signup()
    const platform = await createPlatformAdmin()
    const schoolId = admin.activeSchool.id
    const expiredAt = new Date(Date.now() - 10 * DAY_MS)
    const starterPlan = await testPrisma.plan.findUniqueOrThrow({ where: { code: 'starter' } })
    await testPrisma.subscription.update({
      where: { schoolId },
      data: {
        planId: starterPlan.id,
        status: 'ACTIVE',
        currentPeriodStart: new Date(expiredAt.getTime() - 90 * DAY_MS),
        currentPeriodEnd: expiredAt,
        graceEndsAt: null,
      },
    })

    const overview = await request(app)
      .get('/api/platform/billing/overview')
      .set(auth(platform.token))
    expect(overview.status).toBe(200)
    const row = overview.body.schools.find(
      (entry: { schoolId: string }) => entry.schoolId === schoolId,
    )
    expect(row.subscription).toMatchObject({ status: 'GRACE', readOnly: true })
    expect((await testPrisma.subscription.findUniqueOrThrow({ where: { schoolId } })).status).toBe(
      'GRACE',
    )

    const invoiceRes = await request(app)
      .post(`/api/schools/${schoolId}/billing/invoices`)
      .set(auth(admin.accessToken))
      .send({})
    expect(invoiceRes.status).toBe(201)
    const invoice = invoiceRes.body.invoice as { id: string; amount: number }

    const mismatch = await request(app)
      .post(`/api/platform/billing/invoices/${invoice.id}/mark-paid`)
      .set(auth(platform.token))
      .send({ amount: invoice.amount - 100 })
    expect(mismatch.status).toBe(400)
    expect(mismatch.body.error.code).toBe('VALIDATION_ERROR')
    expect(
      (await testPrisma.billingInvoice.findUniqueOrThrow({ where: { id: invoice.id } })).status,
    ).toBe('OPEN')
  })
})
