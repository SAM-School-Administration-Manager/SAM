import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import { grantTestModules, testPrisma } from './db.js'

type AdminSession = {
  user: { id: string }
  activeSchool: { id: string; slug: string }
  accessToken: string
}

async function signup(email = 'admin@example.com', schoolName = 'Oak Ridge School') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: 'password123',
    schoolName,
  })
  expect(res.status).toBe(201)
  const admin = res.body as AdminSession
  await grantTestModules(admin.activeSchool.id, ['admissions', 'sessionsFees'])
  return admin
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

const sessionIds = new Map<string, string>()

async function getSessionId(admin: AdminSession) {
  const cached = sessionIds.get(admin.activeSchool.id)
  if (cached) return cached
  const res = await request(app)
    .post(`/api/schools/${admin.activeSchool.id}/academic/sessions`)
    .set(auth(admin.accessToken))
    .send({ name: '2026/2027' })
  expect(res.status).toBe(201)
  sessionIds.set(admin.activeSchool.id, res.body.id)
  return res.body.id as string
}

async function createClass(admin: AdminSession, level = 'JSS 1', arm = 'A') {
  const sessionId = await getSessionId(admin)
  const res = await request(app)
    .post(`/api/schools/${admin.activeSchool.id}/academic/classes`)
    .set(auth(admin.accessToken))
    .send({ sessionId, level, arm })
  expect(res.status).toBe(201)
  return res.body as { id: string; level: string; arm: string; sessionId: string }
}

function admissionsBase(admin: AdminSession) {
  return `/api/schools/${admin.activeSchool.id}/admissions`
}

async function submitPublic(
  payload: Record<string, unknown>,
  host?: string,
) {
  return request(app)
    .post('/api/public/admissions')
    .set(host ? { Host: host } : {})
    .send(payload)
}

describe('Phase 6 — admissions pipeline', () => {
  it('accepts public submissions by host and schoolSlug, queues MGT notification, and exposes public config', async () => {
    const admin = await signup()
    const classArm = await createClass(admin)
    await testPrisma.schoolNotificationSetting.create({
      data: { schoolId: admin.activeSchool.id, mgtEmails: ['mgt@oakridge.test'] },
    })

    const config = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/admissions/config`,
    )
    expect(config.status).toBe(200)
    expect(config.body.schoolName).toBe('Oak Ridge School')
    expect(config.body.admissionsEnabled).toBe(true)
    expect(config.body.classArms).toEqual([
      expect.objectContaining({ id: classArm.id, level: 'JSS 1', arm: 'A', label: 'JSS 1 A' }),
    ])

    const byHost = await submitPublic(
      {
        applicantName: 'Ada Obi',
        applicantEmail: 'ADA@example.com',
        applicantPhone: '08012345678',
        guardianName: 'Mr Obi',
        guardianPhone: '08087654321',
        dateOfBirth: '2012-09-14',
        gender: 'Female',
        address: '12 Palm Street',
        sessionId: classArm.sessionId,
        classAppliedId: classArm.id,
        answers: { previousSchool: 'Sunrise Primary', interests: ['Science'] },
      },
      `${admin.activeSchool.slug}.localhost:5173`,
    )
    expect(byHost.status).toBe(201)
    expect(byHost.body.application.status).toBe('NEW')
    expect(byHost.body.application.id).toBeTruthy()
    expect(byHost.body).not.toHaveProperty('school')
    expect(byHost.body).not.toHaveProperty('applicantName')

    const row = await testPrisma.admissionApplication.findUniqueOrThrow({
      where: { id: byHost.body.application.id },
    })
    expect(row.schoolId).toBe(admin.activeSchool.id)
    expect(row.applicantEmail).toBe('ada@example.com')
    expect(row.applicantPhone).toBe('+2348012345678')
    expect(row.guardianPhone).toBe('+2348087654321')
    expect(row.answers).toEqual({ previousSchool: 'Sunrise Primary', interests: ['Science'] })
    expect(row.status).toBe('NEW')

    const outbox = await testPrisma.outboxMessage.findMany({
      where: { schoolId: admin.activeSchool.id, kind: 'ADMISSIONS_NOTIFICATION' },
    })
    expect(outbox).toHaveLength(1)
    expect(outbox[0]!.recipient).toBe('mgt@oakridge.test')
    expect(outbox[0]!.provider).toBe('EMAIL')
    expect(outbox[0]!.body).toContain('Ada Obi')

    const audit = await testPrisma.auditLog.findMany({
      where: { action: 'admissions.submitted', targetId: row.id },
    })
    expect(audit).toHaveLength(1)
    expect(audit[0]!.schoolId).toBe(admin.activeSchool.id)
    expect(audit[0]!.actorUserId).toBeNull()

    const bySlug = await submitPublic({
      schoolSlug: admin.activeSchool.slug,
      sessionId: classArm.sessionId,
      applicantName: 'Tunde Ade',
      applicantEmail: 'tunde@example.com',
      applicantPhone: '+2348023456789',
    })
    expect(bySlug.status).toBe(201)
    expect(bySlug.body.application.status).toBe('NEW')
  })

  it('validates public input, rejects cross-school classes and disabled admissions modules', async () => {
    const admin = await signup('admin-a@example.com', 'School Alpha')
    const other = await signup('admin-b@example.com', 'School Beta')
    const otherClass = await createClass(other, 'JSS 2', 'B')
    await testPrisma.school.update({
      where: { id: admin.activeSchool.id },
      data: { settings: { mgtEmails: ['fallback@alpha.test'] } },
    })

    const otherSessionId = await getSessionId(other)
    const adminSessionId = await getSessionId(admin)
    const invalid = await submitPublic({
      schoolSlug: admin.activeSchool.slug,
      sessionId: otherSessionId,
      applicantName: 'A',
      applicantEmail: 'not-an-email',
      applicantPhone: '12345',
      dateOfBirth: '2099-01-01',
      classAppliedId: otherClass.id,
      answers: { note: 'x'.repeat(600) },
    })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
    const paths = (invalid.body.error.details as Array<{ path: string }>).map((d) => d.path)
    expect(paths).toEqual(
      expect.arrayContaining([
        'applicantName',
        'applicantEmail',
        'applicantPhone',
        'dateOfBirth',
        'classAppliedId',
        'answers',
      ]),
    )

    await testPrisma.schoolModule.update({
      where: {
        schoolId_moduleKey: { schoolId: admin.activeSchool.id, moduleKey: 'ADMISSIONS' },
      },
      data: { revokedAt: new Date() },
    })
    const disabled = await submitPublic({
      schoolSlug: admin.activeSchool.slug,
      sessionId: adminSessionId,
      applicantName: 'Blocked Applicant',
      applicantEmail: 'blocked@example.com',
      applicantPhone: '08012345678',
    })
    expect(disabled.status).toBe(404)
    expect(disabled.body.error.code).toBe('ADMISSIONS_UNAVAILABLE')

    const config = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/admissions/config`,
    )
    expect(config.status).toBe(200)
    expect(config.body.admissionsEnabled).toBe(false)
    expect(config.body.classArms).toEqual([])
  })

  it('supports admin filtering, status transitions, deletion and tenant isolation', async () => {
    const admin = await signup('admin-a@example.com', 'School Alpha')
    const other = await signup('admin-b@example.com', 'School Beta')
    const classArm = await createClass(admin)

    const first = await submitPublic({
      schoolSlug: admin.activeSchool.slug,
      sessionId: classArm.sessionId,
      applicantName: 'Ada Obi',
      applicantEmail: 'ada@example.com',
      applicantPhone: '08012345678',
      classAppliedId: classArm.id,
    })
    const second = await submitPublic({
      schoolSlug: admin.activeSchool.slug,
      sessionId: classArm.sessionId,
      applicantName: 'Bola Benson',
      applicantEmail: 'bola@example.com',
      applicantPhone: '08022223333',
    })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    const firstId = first.body.application.id as string
    const secondId = second.body.application.id as string

    const list = await request(app)
      .get(`${admissionsBase(admin)}?status=NEW&search=Ada`)
      .set(auth(admin.accessToken))
    expect(list.status).toBe(200)
    expect(list.body.applications).toHaveLength(1)
    expect(list.body.applications[0].id).toBe(firstId)
    expect(list.body.applications[0].classApplied.label).toBe('JSS 1 A')
    expect(list.body.totals).toMatchObject({ all: 1, NEW: 1, UNDER_REVIEW: 0 })

    const detail = await request(app)
      .get(`${admissionsBase(admin)}/${firstId}`)
      .set(auth(admin.accessToken))
    expect(detail.status).toBe(200)
    expect(detail.body.application.answers).toEqual({})

    const reviewed = await request(app)
      .patch(`${admissionsBase(admin)}/${firstId}`)
      .set(auth(admin.accessToken))
      .send({ status: 'UNDER_REVIEW', notes: 'Documents checked' })
    expect(reviewed.status).toBe(200)
    expect(reviewed.body.application.status).toBe('UNDER_REVIEW')
    expect(reviewed.body.application.reviewedBy.name).toBe('School Admin')
    expect(reviewed.body.application.reviewedAt).toBeTruthy()

    const invalidTransition = await request(app)
      .patch(`${admissionsBase(admin)}/${firstId}`)
      .set(auth(admin.accessToken))
      .send({ status: 'NEW' })
    expect(invalidTransition.status).toBe(409)

    const waitlisted = await request(app)
      .patch(`${admissionsBase(admin)}/${firstId}`)
      .set(auth(admin.accessToken))
      .send({ status: 'WAITLISTED' })
    expect(waitlisted.status).toBe(200)
    expect(waitlisted.body.application.status).toBe('WAITLISTED')

    const statusAudit = await testPrisma.auditLog.findMany({
      where: { action: 'admissions.status_updated', targetId: firstId },
    })
    expect(statusAudit.length).toBeGreaterThanOrEqual(2)

    const deleted = await request(app)
      .delete(`${admissionsBase(admin)}/${secondId}`)
      .set(auth(admin.accessToken))
    expect(deleted.status).toBe(204)
    expect(
      await testPrisma.auditLog.count({
        where: { action: 'admissions.deleted', targetId: secondId },
      }),
    ).toBe(1)

    // Tenant isolation: school B cannot read or mutate school A's applications.
    const crossList = await request(app)
      .get(`${admissionsBase(admin)}`)
      .set(auth(other.accessToken))
    expect(crossList.status).toBe(403)
    const crossDetail = await request(app)
      .get(`${admissionsBase(admin)}/${firstId}`)
      .set(auth(other.accessToken))
    expect(crossDetail.status).toBe(403)
    const crossPatch = await request(app)
      .patch(`${admissionsBase(admin)}/${firstId}`)
      .set(auth(other.accessToken))
      .send({ notes: 'Hijack' })
    expect(crossPatch.status).toBe(403)
    const crossAccept = await request(app)
      .post(`${admissionsBase(admin)}/${firstId}/accept`)
      .set(auth(other.accessToken))
      .send({})
    expect(crossAccept.status).toBe(403)
  })

  it('converts an accepted applicant to a student with forced onboarding and phone-derived credentials', async () => {
    const admin = await signup()
    const classArm = await createClass(admin, 'JSS 1', 'A')
    const otherClass = await createClass(admin, 'JSS 2', 'B')

    const application = await submitPublic({
      schoolSlug: admin.activeSchool.slug,
      sessionId: classArm.sessionId,
      applicantName: 'Chidi Nwosu',
      applicantPhone: '08012345678',
      applicantEmail: 'chidi@example.com',
      gender: 'Male',
      dateOfBirth: '2011-05-20',
      guardianName: 'Mrs Nwosu',
      guardianPhone: '08099998888',
      classAppliedId: classArm.id,
    })
    expect(application.status).toBe(201)
    const applicationId = application.body.application.id as string

    const accepted = await request(app)
      .post(`${admissionsBase(admin)}/${applicationId}/accept`)
      .set(auth(admin.accessToken))
      .send({ admissionNo: 'ADM-P6-001', classArmId: otherClass.id })
    expect(accepted.status).toBe(201)
    expect(accepted.body.application.status).toBe('ACCEPTED')
    expect(accepted.body.application.convertedStudentId).toBe(accepted.body.student.id)
    expect(accepted.body.student.admissionNo).toBe('ADM-P6-001')
    expect(accepted.body.student.mustChangePassword).toBe(true)
    expect(accepted.body.initialPassword).toBe('2348012345678')

    const user = await testPrisma.user.findUniqueOrThrow({
      where: { id: accepted.body.student.userId },
    })
    expect(user.username).toBe('ADM-P6-001')
    expect(user.phone).toBe('+2348012345678')
    expect(user.mustChangePassword).toBe(true)

    const channelLink = await testPrisma.channelLink.findFirst({
      where: { userId: user.id },
      include: { channel: true },
    })
    expect(channelLink).not.toBeNull()
    expect(channelLink!.channel.type).toBe('SMS')
    expect(channelLink!.channel.value).toBe('+2348012345678')
    expect(channelLink!.channel.verifiedAt).toBeNull()
    expect(channelLink!.verifiedAt).toBeNull()

    const audit = await testPrisma.auditLog.findMany({
      where: { action: 'admissions.accepted', targetId: applicationId },
    })
    expect(audit).toHaveLength(1)
    expect(audit[0]!.metadata).toMatchObject({ studentId: accepted.body.student.id })
    expect(JSON.stringify(audit[0]!.metadata)).not.toContain('2348012345678')

    // Initial password is the phone-derived recipe and the student is forced through onboarding.
    const login = await request(app).post('/api/auth/student-login').send({
      schoolSlug: admin.activeSchool.slug,
      admissionNumber: 'ADM-P6-001',
      password: accepted.body.initialPassword,
    })
    expect(login.status).toBe(200)
    expect(login.body.onboarding).toMatchObject({
      required: true,
      mustChangePassword: true,
      requiresChannel: true,
      hasVerifiedChannel: false,
    })

    const blocked = await request(app)
      .get(`/api/schools/${admin.activeSchool.id}/timetable/my`)
      .set(auth(login.body.accessToken))
    expect(blocked.status).toBe(403)
    expect(blocked.body.error.code).toBe('ONBOARDING_REQUIRED')

    const secondAccept = await request(app)
      .post(`${admissionsBase(admin)}/${applicationId}/accept`)
      .set(auth(admin.accessToken))
      .send({})
    expect(secondAccept.status).toBe(409)

    const terminalTransition = await request(app)
      .patch(`${admissionsBase(admin)}/${applicationId}`)
      .set(auth(admin.accessToken))
      .send({ status: 'REJECTED' })
    expect(terminalTransition.status).toBe(409)
    const terminalNotes = await request(app)
      .patch(`${admissionsBase(admin)}/${applicationId}`)
      .set(auth(admin.accessToken))
      .send({ notes: 'Admission finalized' })
    expect(terminalNotes.status).toBe(200)
    const deleteAccepted = await request(app)
      .delete(`${admissionsBase(admin)}/${applicationId}`)
      .set(auth(admin.accessToken))
    expect(deleteAccepted.status).toBe(409)

    // Missing phone is rejected; explicit initial passwords are still supported.
    const noPhone = await submitPublic({
      schoolSlug: admin.activeSchool.slug,
      sessionId: classArm.sessionId,
      applicantName: 'Ifeoma Eze',
      applicantEmail: 'ifeoma@example.com',
    })
    expect(noPhone.status).toBe(400)

    const withPasswordApp = await submitPublic({
      schoolSlug: admin.activeSchool.slug,
      sessionId: classArm.sessionId,
      applicantName: 'Ifeoma Eze',
      applicantEmail: 'ifeoma@example.com',
      applicantPhone: '08044445555',
    })
    expect(withPasswordApp.status).toBe(201)
    const withInitialPassword = await request(app)
      .post(`${admissionsBase(admin)}/${withPasswordApp.body.application.id}/accept`)
      .set(auth(admin.accessToken))
      .send({ initialPassword: 'TempPass123', classArmId: classArm.id })
    expect(withInitialPassword.status).toBe(201)
    expect(withInitialPassword.body.initialPassword).toBe('TempPass123')

    const duplicateNo = await submitPublic({
      schoolSlug: admin.activeSchool.slug,
      sessionId: classArm.sessionId,
      applicantName: 'Another Student',
      applicantEmail: 'another.student@example.com',
      applicantPhone: '08055556666',
    })
    expect(duplicateNo.status).toBe(201)
    const duplicate = await request(app)
      .post(`${admissionsBase(admin)}/${duplicateNo.body.application.id}/accept`)
      .set(auth(admin.accessToken))
      .send({ admissionNo: 'ADM-P6-001', classArmId: classArm.id })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('ADMISSION_NO_TAKEN')

    const generated = await request(app)
      .post(`${admissionsBase(admin)}/${duplicateNo.body.application.id}/accept`)
      .set(auth(admin.accessToken))
      .send({ classArmId: classArm.id })
    expect(generated.status).toBe(201)
    expect(generated.body.student.admissionNo).toMatch(/^ADM-\d{4}-[0-9A-F]{6}$/)
  })

  it('uses school settings mgtEmails fallback and requires SCHOOL_ADMIN for admissions management', async () => {
    const admin = await signup()
    await testPrisma.school.update({
      where: { id: admin.activeSchool.id },
      data: { settings: { mgtEmails: ['fallback@oakridge.test'] } },
    })
    const submitted = await submitPublic({
      schoolSlug: admin.activeSchool.slug,
      sessionId: await getSessionId(admin),
      applicantName: 'Femi Balogun',
      applicantEmail: 'femi@example.com',
      applicantPhone: '08012340000',
    })
    expect(submitted.status).toBe(201)
    const outbox = await testPrisma.outboxMessage.findFirst({
      where: { kind: 'ADMISSIONS_NOTIFICATION' },
    })
    expect(outbox?.recipient).toBe('fallback@oakridge.test')

    const passwordHash = await hashPassword('password123')
    const staffUser = await testPrisma.user.create({
      data: { email: 'staff@example.com', name: 'Staff One', passwordHash },
    })
    await testPrisma.membership.create({
      data: { userId: staffUser.id, schoolId: admin.activeSchool.id, role: 'STAFF' },
    })
    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staff@example.com', password: 'password123' })
    expect(staffLogin.status).toBe(200)

    const forbidden = await request(app)
      .get(admissionsBase(admin))
      .set(auth(staffLogin.body.accessToken))
    expect(forbidden.status).toBe(403)
  })
})
