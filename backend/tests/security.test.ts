import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import { grantTestModules, testPrisma } from './db.js'

const PASSWORD = 'password123'
const STUDENT_PASSWORD = 'StudentPass123!'

type AdminSession = {
  user: { id: string; email: string }
  activeSchool: { id: string; name: string; slug: string }
  accessToken: string
  refreshToken: string
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

async function signupAdmin(email: string, schoolName: string): Promise<AdminSession> {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: PASSWORD,
    schoolName,
  })
  expect(res.status).toBe(201)
  const admin = res.body as AdminSession
  await grantTestModules(admin.activeSchool.id)
  return admin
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

async function createStaffUser(schoolId: string, email: string, name = 'Staff Teacher') {
  const passwordHash = await hashPassword(PASSWORD)
  const user = await testPrisma.user.create({
    data: { email, name, passwordHash },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId, role: 'STAFF', status: 'ACTIVE' },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: PASSWORD })
  expect(login.status).toBe(200)
  return { userId: user.id, token: login.body.accessToken as string }
}

async function createStudentUser(
  schoolId: string,
  input: { email: string; name: string; admissionNo: string; classArmId: string },
) {
  const passwordHash = await hashPassword(STUDENT_PASSWORD)
  const user = await testPrisma.user.create({
    data: { email: input.email, name: input.name, passwordHash },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId, role: 'STUDENT', status: 'ACTIVE' },
  })
  const classArm = await testPrisma.classArm.findUniqueOrThrow({ where: { id: input.classArmId } })
  const profile = await testPrisma.studentProfile.create({
    data: {
      schoolId,
      userId: user.id,
      admissionNo: input.admissionNo,
      phone: '+2348012345678',
      status: 'ACTIVE',
      enrollments: {
        create: {
          schoolId,
          sessionId: classArm.sessionId,
          classArmId: input.classArmId,
        },
      },
    },
  })
  const channel = await testPrisma.announcementChannel.create({
    data: { schoolId, type: 'EMAIL', value: input.email, verifiedAt: new Date() },
  })
  await testPrisma.channelLink.create({
    data: {
      channelId: channel.id,
      userId: user.id,
      relationship: 'SELF',
      verifiedAt: new Date(),
    },
  })
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: input.email, password: STUDENT_PASSWORD })
  expect(login.status).toBe(200)
  return {
    userId: user.id,
    profileId: profile.id,
    token: login.body.accessToken as string,
  }
}

describe('Phase 8 — security audit (tenant, role, validation)', () => {
  it('blocks cross-tenant reads and mutations across key modules', async () => {
    const adminA = await signupAdmin('admina@example.com', 'School A')
    const adminB = await signupAdmin('adminb@example.com', 'School B')
    const schoolA = adminA.activeSchool.id
    const schoolB = adminB.activeSchool.id
    const baseA = `/api/schools/${schoolA}`
    const baseB = `/api/schools/${schoolB}`

    const sessionA = await testPrisma.academicSession.create({
      data: { schoolId: schoolA, name: '2025/2026', type: 'MAIN', feesEnabled: true },
    })
    const classA = await testPrisma.classArm.create({
      data: { schoolId: schoolA, sessionId: sessionA.id, level: 'JSS 1', arm: 'A' },
    })
    const subjectA = await testPrisma.subject.create({
      data: { schoolId: schoolA, sessionId: sessionA.id, name: 'Mathematics' },
    })
    const termA = await testPrisma.term.create({
      data: { schoolId: schoolA, sessionId: sessionA.id, name: 'First Term', isCurrent: true },
    })
    const studentA = await createStudentUser(schoolA, {
      email: 'student-a@example.com',
      name: 'Student A',
      admissionNo: 'SA-001',
      classArmId: classA.id,
    })
    const scheduleA = await testPrisma.termFeeSchedule.create({
      data: {
        schoolId: schoolA,
        termId: termA.id,
        classArmId: classA.id,
        amount: 20000,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    })
    const termFeeA = await testPrisma.studentTermFee.create({
      data: {
        schoolId: schoolA,
        studentId: studentA.profileId,
        termId: termA.id,
        classArmId: classA.id,
        scheduleId: scheduleA.id,
        amount: 20000,
      },
    })
    const rrrA = await testPrisma.feeRrr.create({
      data: {
        schoolId: schoolA,
        studentId: studentA.profileId,
        studentTermFeeId: termFeeA.id,
        rrr: 'RRR-ISO-001',
        orderId: 'ORD-ISO-001',
        amount: 20000,
        status: 'PAID',
        slipToken: 'slip-iso-001',
        paidAt: new Date(),
      },
    })
    const paymentA = await testPrisma.feePayment.create({
      data: {
        schoolId: schoolA,
        studentId: studentA.profileId,
        studentTermFeeId: termFeeA.id,
        feeRrrId: rrrA.id,
        rrr: rrrA.rrr,
        amount: 20000,
        status: 'SUCCESS',
        receiptNo: 'RCPT-ISO-0001',
        paidAt: new Date(),
      },
    })
    const announcementA = await testPrisma.announcement.create({
      data: {
        schoolId: schoolA,
        authorId: adminA.user.id,
        scope: 'SCHOOL',
        sessionId: sessionA.id,
        title: 'School A notice',
        body: 'Private to School A',
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    })
    const pageA = await testPrisma.sitePage.findFirstOrThrow({
      where: { schoolId: schoolA, slug: 'home' },
    })
    const domainA = await testPrisma.domain.create({
      data: {
        schoolId: schoolA,
        hostname: 'school-a.example.com',
        type: 'CUSTOM',
        status: 'VERIFIED',
      },
    })
    const applicationA = await testPrisma.admissionApplication.create({
      data: { schoolId: schoolA, applicantName: 'Applicant A' },
    })

    // Admin B cannot access School A's scoped base at all.
    const crossBasePaths = [
      `${baseA}/students`,
      `${baseA}/fees/student-fees`,
      `${baseA}/results/grading`,
      `${baseA}/announcements`,
      `${baseA}/site/pages`,
      `${baseA}/domains`,
      `${baseA}/timetable/periods`,
      `${baseA}/admissions`,
    ]
    for (const path of crossBasePaths) {
      const res = await request(app).get(path).set(auth(adminB.accessToken))
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('FORBIDDEN')
    }

    // Admin B cannot reach School A resources through their own school base.
    const studentPatch = await request(app)
      .patch(`${baseB}/students/${studentA.profileId}`)
      .set(auth(adminB.accessToken))
      .send({ fullName: 'Hacked Name' })
    expect(studentPatch.status).toBe(404)
    expect(studentPatch.body.error.code).toBe('STUDENT_NOT_FOUND')

    const crossRrr = await request(app)
      .post(`${baseB}/fees/rrrs/${rrrA.id}/sync`)
      .set(auth(adminB.accessToken))
    expect(crossRrr.status).toBe(404)
    expect(crossRrr.body.error.code).toBe('RRR_NOT_FOUND')

    const crossStudentFee = await request(app)
      .post(`${baseB}/fees/student-fees/${studentA.profileId}/terms/${termA.id}/rrr`)
      .set(auth(adminB.accessToken))
    expect(crossStudentFee.status).toBe(404)
    expect(crossStudentFee.body.error.code).toBe('STUDENT_NOT_FOUND')

    const crossReceipt = await request(app)
      .get(`${baseB}/fees/payments/${paymentA.id}/receipt`)
      .set(auth(adminB.accessToken))
    expect(crossReceipt.status).toBe(404)
    expect(crossReceipt.body.error.code).toBe('PAYMENT_NOT_FOUND')

    const crossReportCard = await request(app)
      .get(`${baseB}/results/report-card/${studentA.profileId}?termId=${termA.id}`)
      .set(auth(adminB.accessToken))
    expect(crossReportCard.status).toBe(404)
    expect(crossReportCard.body.error.code).toBe('STUDENT_NOT_FOUND')

    const crossGrid = await request(app)
      .get(
        `${baseB}/results/grid?classArmId=${classA.id}&subjectId=${subjectA.id}&termId=${termA.id}`,
      )
      .set(auth(adminB.accessToken))
    expect(crossGrid.status).toBe(404)
    expect(crossGrid.body.error.code).toBe('CLASS_NOT_FOUND')

    const crossAnnouncement = await request(app)
      .get(`${baseB}/announcements/${announcementA.id}`)
      .set(auth(adminB.accessToken))
    expect(crossAnnouncement.status).toBe(404)
    expect(crossAnnouncement.body.error.code).toBe('ANNOUNCEMENT_NOT_FOUND')

    const crossPage = await request(app)
      .get(`${baseB}/site/pages/${pageA.id}`)
      .set(auth(adminB.accessToken))
    expect(crossPage.status).toBe(404)
    expect(crossPage.body.error.code).toBe('PAGE_NOT_FOUND')

    const crossDomain = await request(app)
      .delete(`${baseB}/domains/${domainA.id}`)
      .set(auth(adminB.accessToken))
    expect(crossDomain.status).toBe(404)
    expect(crossDomain.body.error.code).toBe('DOMAIN_NOT_FOUND')

    const crossTimetable = await request(app)
      .get(`${baseB}/timetable/classes/${classA.id}`)
      .set(auth(adminB.accessToken))
    expect(crossTimetable.status).toBe(403)
    expect(crossTimetable.body.error.code).toBe('MODULE_DISABLED')

    const crossAdmission = await request(app)
      .get(`${baseB}/admissions/${applicationA.id}`)
      .set(auth(adminB.accessToken))
    expect(crossAdmission.status).toBe(404)
    expect(crossAdmission.body.error.code).toBe('APPLICATION_NOT_FOUND')

    // Verify School A's data was not altered.
    const studentAfter = await testPrisma.studentProfile.findUniqueOrThrow({
      where: { id: studentA.profileId },
      include: { user: { select: { name: true } } },
    })
    expect(studentAfter.user.name).toBe('Student A')
    expect(
      await testPrisma.feePayment.count({ where: { id: paymentA.id } }),
    ).toBe(1)
    expect(
      await testPrisma.domain.findUnique({ where: { id: domainA.id } }),
    ).not.toBeNull()
    expect(
      await testPrisma.announcement.findUnique({ where: { id: announcementA.id } }),
    ).not.toBeNull()
  })

  it('isolates students, enforces staff role restrictions and teacher assigned scope', async () => {
    const admin = await signupAdmin('admin@example.com', 'Oak Ridge School')
    const schoolId = admin.activeSchool.id
    const base = `/api/schools/${schoolId}`

    const session = await testPrisma.academicSession.create({
      data: { schoolId, name: '2025/2026', type: 'MAIN', feesEnabled: true },
    })
    const classA = await testPrisma.classArm.create({
      data: { schoolId, sessionId: session.id, level: 'JSS 1', arm: 'A' },
    })
    const classB = await testPrisma.classArm.create({
      data: { schoolId, sessionId: session.id, level: 'JSS 1', arm: 'B' },
    })
    const subject = await testPrisma.subject.create({
      data: { schoolId, sessionId: session.id, name: 'Mathematics' },
    })
    const term = await testPrisma.term.create({
      data: { schoolId, sessionId: session.id, name: 'First Term', isCurrent: true },
    })

    const student1 = await createStudentUser(schoolId, {
      email: 'student1@example.com',
      name: 'Student One',
      admissionNo: 'S1',
      classArmId: classA.id,
    })
    const student2 = await createStudentUser(schoolId, {
      email: 'student2@example.com',
      name: 'Student Two',
      admissionNo: 'S2',
      classArmId: classB.id,
    })
    const staff = await createStaffUser(schoolId, 'teacher@example.com')
    await testPrisma.teachingAssignment.create({
      data: {
        schoolId,
        staffUserId: staff.userId,
        classArmId: classA.id,
        subjectId: subject.id,
      },
    })

    const scheduleA = await testPrisma.termFeeSchedule.create({
      data: {
        schoolId,
        termId: term.id,
        classArmId: classA.id,
        amount: 10000,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    })
    const scheduleB = await testPrisma.termFeeSchedule.create({
      data: {
        schoolId,
        termId: term.id,
        classArmId: classB.id,
        amount: 10000,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    })
    await testPrisma.studentTermFee.create({
      data: {
        schoolId,
        studentId: student1.profileId,
        termId: term.id,
        classArmId: classA.id,
        scheduleId: scheduleA.id,
        amount: 10000,
      },
    })
    const termFee2 = await testPrisma.studentTermFee.create({
      data: {
        schoolId,
        studentId: student2.profileId,
        termId: term.id,
        classArmId: classB.id,
        scheduleId: scheduleB.id,
        amount: 10000,
      },
    })
    const rrr2 = await testPrisma.feeRrr.create({
      data: {
        schoolId,
        studentId: student2.profileId,
        studentTermFeeId: termFee2.id,
        rrr: 'RRR-SEC-001',
        orderId: 'ORD-SEC-001',
        amount: 10000,
        status: 'PAID',
        slipToken: 'slip-sec-001',
        paidAt: new Date(),
      },
    })
    const payment2 = await testPrisma.feePayment.create({
      data: {
        schoolId,
        studentId: student2.profileId,
        studentTermFeeId: termFee2.id,
        feeRrrId: rrr2.id,
        rrr: rrr2.rrr,
        amount: 10000,
        status: 'SUCCESS',
        receiptNo: 'RCPT-SEC-0001',
        paidAt: new Date(),
      },
    })

    await testPrisma.resultSummary.create({
      data: {
        schoolId,
        studentId: student1.profileId,
        classArmId: classA.id,
        termId: term.id,
        total: 85,
        average: 85,
        grade: 'A',
        position: 1,
        subjectCount: 1,
        subjects: [
          { subjectId: subject.id, subjectName: 'Mathematics', total: 85, grade: 'A', components: [] },
        ] as any,
      },
    })
    await testPrisma.resultPublication.create({
      data: {
        schoolId,
        classArmId: classA.id,
        termId: term.id,
        status: 'PUBLISHED',
        publishedById: admin.user.id,
        publishedAt: new Date(),
      },
    })

    const classAnnouncement = await request(app)
      .post(`${base}/announcements`)
      .set(auth(admin.accessToken))
      .send({
        scope: 'CLASS',
        sessionId: session.id,
        classArmId: classB.id,
        title: 'JSS 1B notice',
        body: 'Only for class B',
        status: 'PUBLISHED',
      })
    expect(classAnnouncement.status).toBe(201)
    expect(classAnnouncement.body.status).toBe('PUBLISHED')

    // Student isolation: fees
    const myFees = await request(app).get(`${base}/fees/me`).set(auth(student1.token))
    expect(myFees.status).toBe(200)
    expect(myFees.body.termFees).toHaveLength(1)
    expect(myFees.body.termFees[0]).toMatchObject({
      termId: term.id,
      classArmId: classA.id,
      status: 'UNPAID',
    })
    const otherReceipt = await request(app)
      .get(`${base}/fees/payments/${payment2.id}/receipt`)
      .set(auth(student1.token))
    expect(otherReceipt.status).toBe(404)
    expect(otherReceipt.body.error.code).toBe('PAYMENT_NOT_FOUND')
    const adminFeesAsStudent = await request(app)
      .get(`${base}/fees/student-fees`)
      .set(auth(student1.token))
    expect(adminFeesAsStudent.status).toBe(403)

    // Student isolation: results and announcements
    const myResult = await request(app)
      .get(`${base}/results/me/${term.id}`)
      .set(auth(student1.token))
    expect(myResult.status).toBe(200)
    expect(myResult.body.student.admissionNo).toBe('S1')
    const otherResult = await request(app)
      .get(`${base}/results/me/${term.id}`)
      .set(auth(student2.token))
    expect(otherResult.status).toBe(404)
    expect(otherResult.body.error.code).toBe('RESULT_NOT_PUBLISHED')
    const adminReportCardAsStudent = await request(app)
      .get(`${base}/results/report-card/${student2.profileId}?termId=${term.id}`)
      .set(auth(student1.token))
    expect(adminReportCardAsStudent.status).toBe(403)

    const otherAnnouncement = await request(app)
      .get(`${base}/announcements/${classAnnouncement.body.id}`)
      .set(auth(student1.token))
    expect(otherAnnouncement.status).toBe(404)
    const ownClassAnnouncement = await request(app)
      .get(`${base}/announcements/${classAnnouncement.body.id}`)
      .set(auth(student2.token))
    expect(ownClassAnnouncement.status).toBe(200)

    // Staff cannot access admin-only endpoints.
    const staffForbidden = [
      ['get', `${base}/students`],
      ['post', `${base}/students`],
      ['get', `${base}/fees/schedules`],
      ['get', `${base}/fees/student-fees`],
      ['get', `${base}/site/pages`],
      ['get', `${base}/domains`],
      ['get', `${base}/admissions`],
      ['get', `${base}/results/grading`],
      ['get', `${base}/billing`],
      ['patch', `${base}/billing/subscription`],
    ] as const
    for (const [method, path] of staffForbidden) {
      const res = await (request(app) as any)[method](path).set(auth(staff.token)).send({})
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('FORBIDDEN')
    }
    for (const [method, path] of [
      ['get', `${base}/timetable/periods`],
      ['put', `${base}/timetable/periods`],
    ] as const) {
      const res = await (request(app) as any)[method](path).set(auth(staff.token)).send({})
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('MODULE_DISABLED')
    }
    const studentTimetable = await request(app)
      .get(`${base}/timetable/periods`)
      .set(auth(student1.token))
    expect(studentTimetable.status).toBe(403)
    expect(studentTimetable.body.error.code).toBe('MODULE_DISABLED')
    expect((await request(app).post(`${base}/announcements`).set(auth(student1.token)).send({})).status).toBe(403)

    // Teacher scope: only assigned class/subject
    const assignedGrid = await request(app)
      .get(
        `${base}/results/grid?classArmId=${classA.id}&subjectId=${subject.id}&termId=${term.id}`,
      )
      .set(auth(staff.token))
    expect(assignedGrid.status).toBe(200)
    expect(assignedGrid.body.students.map((entry: { id: string }) => entry.id)).toEqual([
      student1.profileId,
    ])
    const unassignedGrid = await request(app)
      .get(
        `${base}/results/grid?classArmId=${classB.id}&subjectId=${subject.id}&termId=${term.id}`,
      )
      .set(auth(staff.token))
    expect(unassignedGrid.status).toBe(403)
    const unassignedScores = await request(app)
      .put(`${base}/results/scores`)
      .set(auth(staff.token))
      .send({
        classArmId: classB.id,
        subjectId: subject.id,
        termId: term.id,
        scores: [{ studentId: student2.profileId, componentId: 'missing', value: 10 }],
      })
    expect(unassignedScores.status).toBe(403)
    const unassignedAnnouncement = await request(app)
      .post(`${base}/announcements`)
      .set(auth(staff.token))
      .send({
        scope: 'CLASS',
        sessionId: session.id,
        classArmId: classB.id,
        title: 'Not my class',
        body: 'Should be blocked',
      })
    expect(unassignedAnnouncement.status).toBe(403)
  })

  it('blocks suspended schools, guards platform routes, audits platform/school changes and rejects malformed input', async () => {
    const platform = await createPlatformAdmin()
    const admin = await signupAdmin('admin@example.com', 'Suspended Test School')
    const schoolId = admin.activeSchool.id
    const base = `/api/schools/${schoolId}`
    const staff = await createStaffUser(schoolId, 'staff@example.com')
    const suspendSession = await testPrisma.academicSession.create({
      data: { schoolId, name: '2025/2026', type: 'MAIN', feesEnabled: true },
    })
    const student = await createStudentUser(schoolId, {
      email: 'student@example.com',
      name: 'Student',
      admissionNo: 'SUS-001',
      classArmId: (
        await testPrisma.classArm.create({
          data: { schoolId, sessionId: suspendSession.id, level: 'JSS 1', arm: 'A' },
        })
      ).id,
    })

    // Platform endpoints reject all school roles.
    for (const token of [admin.accessToken, staff.token, student.token]) {
      for (const path of [
        '/api/platform/schools',
        `/api/platform/schools/${schoolId}`,
        `/api/platform/schools/${schoolId}/modules/grant`,
        '/api/platform/audit-logs',
        '/api/platform/billing/invoices',
      ]) {
        const res = await request(app).get(path).set(auth(token))
        expect(res.status).toBe(403)
        expect(res.body.error.code).toBe('FORBIDDEN')
      }
      const createSchool = await request(app)
        .post('/api/platform/schools')
        .set(auth(token))
        .send({ name: 'Blocked School', adminName: 'No One', adminEmail: 'x@example.com' })
      expect(createSchool.status).toBe(403)
    }

    // Validation: malformed JSON and wrong field types.
    const malformed = await request(app)
      .post('/api/auth/signup')
      .set('Content-Type', 'application/json')
      .send('{"name": "Broken"')
    expect(malformed.status).toBe(400)
    expect(malformed.body.error.code).toBe('INVALID_JSON')
    const wrongTypes = await request(app)
      .patch(base)
      .set(auth(admin.accessToken))
      .send({ name: 42, modules: { results: 'not-a-boolean' } })
    expect(wrongTypes.status).toBe(400)
    expect(wrongTypes.body.error.code).toBe('VALIDATION_ERROR')

    // Suspend: member access blocked, public site hidden, audits emitted.
    const suspended = await request(app)
      .post(`/api/platform/schools/${schoolId}/suspend`)
      .set(auth(platform.token))
      .send({ reason: 'Security audit' })
    expect(suspended.status).toBe(200)
    expect(suspended.body.school.status).toBe('SUSPENDED')
    const blockedMember = await request(app).get(`${base}/students`).set(auth(admin.accessToken))
    expect(blockedMember.status).toBe(403)
    expect(blockedMember.body.error.code).toBe('FORBIDDEN')
    const blockedStaff = await request(app).get(`${base}/academic/classes`).set(auth(staff.token))
    expect(blockedStaff.status).toBe(403)
    const blockedStudent = await request(app).get(`${base}/fees/me`).set(auth(student.token))
    expect(blockedStudent.status).toBe(403)
    const publicProfile = await request(app)
      .get('/api/public/school')
      .query({ host: `${admin.activeSchool.slug}.localhost:5173` })
    expect(publicProfile.status).toBe(404)
    const publicPage = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/pages/home`,
    )
    expect(publicPage.status).toBe(404)

    const suspendAudit = await testPrisma.auditLog.findFirst({
      where: { schoolId, action: 'platform.school_suspended' },
    })
    expect(suspendAudit).toMatchObject({
      actorUserId: platform.id,
      targetType: 'School',
      targetId: schoolId,
      metadata: { reason: 'Security audit' },
    })

    // Activate: access restored, audit emitted.
    const activated = await request(app)
      .post(`/api/platform/schools/${schoolId}/activate`)
      .set(auth(platform.token))
      .send({ reason: 'Cleared' })
    expect(activated.status).toBe(200)
    expect(activated.body.school.status).toBe('ACTIVE')
    const restoredMember = await request(app).get(`${base}/students`).set(auth(admin.accessToken))
    expect(restoredMember.status).toBe(200)
    const activateAudit = await testPrisma.auditLog.findFirst({
      where: { schoolId, action: 'platform.school_activated' },
    })
    expect(activateAudit).toMatchObject({
      actorUserId: platform.id,
      targetType: 'School',
      targetId: schoolId,
      metadata: { reason: 'Cleared' },
    })

    // School data export is audited and safe.
    const exported = await request(app).get(`${base}/export`).set(auth(admin.accessToken))
    expect(exported.status).toBe(200)
    expect(exported.headers['content-disposition']).toBe(
      `attachment; filename="school-${admin.activeSchool.slug}-export.json"`,
    )
    const exportAudit = await testPrisma.auditLog.findFirst({
      where: { schoolId, action: 'school.data_exported' },
    })
    expect(exportAudit).toMatchObject({
      actorUserId: admin.user.id,
      targetType: 'School',
      targetId: schoolId,
    })
    expect(JSON.stringify(exported.body)).not.toContain('passwordHash')
  })
})
