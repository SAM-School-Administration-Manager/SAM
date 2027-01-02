import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import { testPrisma } from './db.js'

type AdminSession = {
  user: { id: string }
  activeSchool: { id: string; slug: string }
  accessToken: string
}

async function signup(email: string, schoolName: string) {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: 'password123',
    schoolName,
  })
  expect(res.status).toBe(201)
  return res.body as AdminSession
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

async function createSession(admin: AdminSession) {
  const res = await request(app)
    .post(`/api/schools/${admin.activeSchool.id}/academic/sessions`)
    .set(auth(admin.accessToken))
    .send({ name: '2026/2027' })
  expect(res.status).toBe(201)
  return res.body as { id: string }
}

async function createClass(admin: AdminSession, sessionId: string, level: string, arm = 'A') {
  const res = await request(app)
    .post(`/api/schools/${admin.activeSchool.id}/academic/classes`)
    .set(auth(admin.accessToken))
    .send({ sessionId, level, arm })
  expect(res.status).toBe(201)
  return res.body as { id: string; sessionId: string }
}

async function createSubject(admin: AdminSession, sessionId: string, name: string) {
  const res = await request(app)
    .post(`/api/schools/${admin.activeSchool.id}/academic/subjects`)
    .set(auth(admin.accessToken))
    .send({ sessionId, name })
  expect(res.status).toBe(201)
  return res.body as { id: string }
}

async function createStaff(admin: AdminSession, email: string, name: string) {
  const passwordHash = await hashPassword('password123')
  const user = await testPrisma.user.create({ data: { email, name, passwordHash } })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STAFF' },
  })
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'password123' })
  expect(login.status).toBe(200)
  return { userId: user.id, token: login.body.accessToken as string }
}

async function createStudent(admin: AdminSession, email: string, classArmId: string) {
  const passwordHash = await hashPassword('password123')
  const user = await testPrisma.user.create({
    data: { email, name: 'Class Student', passwordHash, mustChangePassword: false },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STUDENT' },
  })
  const classArm = await testPrisma.classArm.findUniqueOrThrow({ where: { id: classArmId } })
  await testPrisma.studentProfile.create({
    data: {
      schoolId: admin.activeSchool.id,
      userId: user.id,
      admissionNo: `STU-${email}`,
      phone: '+2348012345678',
      enrollments: {
        create: {
          schoolId: admin.activeSchool.id,
          sessionId: classArm.sessionId,
          classArmId,
        },
      },
    },
  })
  const now = new Date()
  const channel = await testPrisma.announcementChannel.create({
    data: {
      schoolId: admin.activeSchool.id,
      type: 'EMAIL',
      value: email,
      verifiedAt: now,
    },
  })
  await testPrisma.channelLink.create({
    data: { channelId: channel.id, userId: user.id, verifiedAt: now },
  })
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'password123' })
  expect(login.status).toBe(200)
  return { userId: user.id, token: login.body.accessToken as string }
}

const PERIODS = [
  { label: 'First', startTime: '08:00', endTime: '08:45', order: 0 },
  { label: 'Second', startTime: '08:45', endTime: '09:30', order: 1 },
]

describe('Phase 6 — timetable (hidden/disabled)', () => {
  it('returns MODULE_DISABLED for every timetable route and role, ignoring legacy module JSON', async () => {
    const admin = await signup('admin@example.com', 'Oak Ridge School')
    const schoolId = admin.activeSchool.id
    const base = `/api/schools/${schoolId}`
    const session = await createSession(admin)
    const classArm = await createClass(admin, session.id, 'JSS 1', 'A')
    const subject = await createSubject(admin, session.id, 'Mathematics')
    const teacher = await createStaff(admin, 'teacher@example.com', 'Mr Ade')
    const student = await createStudent(admin, 'student@example.com', classArm.id)

    // Legacy School.modules JSON must not enable the hidden timetable module.
    await testPrisma.school.update({
      where: { id: schoolId },
      data: {
        modules: {
          results: true,
          fees: true,
          announcements: true,
          admissions: true,
          timetable: true,
          website: true,
        },
      },
    })

    const existingPeriod = await testPrisma.timetablePeriod.create({
      data: {
        schoolId,
        label: 'Legacy Period',
        startTime: '08:00',
        endTime: '08:45',
        order: 0,
      },
    })

    const adminRequests = [
      request(app).get(`${base}/timetable/periods`).set(auth(admin.accessToken)),
      request(app)
        .put(`${base}/timetable/periods`)
        .set(auth(admin.accessToken))
        .send({ periods: PERIODS }),
      request(app).get(`${base}/timetable/my`).set(auth(admin.accessToken)),
      request(app)
        .get(`${base}/timetable/classes/${classArm.id}`)
        .set(auth(admin.accessToken)),
      request(app)
        .put(`${base}/timetable/classes/${classArm.id}/slots`)
        .set(auth(admin.accessToken))
        .send({ slots: [{ dayOfWeek: 1, periodId: existingPeriod.id, subjectId: subject.id }] }),
    ]
    for (const response of await Promise.all(adminRequests)) {
      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('MODULE_DISABLED')
    }

    for (const token of [teacher.token, student.token]) {
      for (const path of [
        `${base}/timetable/periods`,
        `${base}/timetable/my`,
        `${base}/timetable/classes/${classArm.id}`,
      ]) {
        const response = await request(app).get(path).set(auth(token))
        expect(response.status).toBe(403)
        expect(response.body.error.code).toBe('MODULE_DISABLED')
      }
      const write = await request(app)
        .put(`${base}/timetable/classes/${classArm.id}/slots`)
        .set(auth(token))
        .send({ slots: [] })
      expect(write.status).toBe(403)
      expect(write.body.error.code).toBe('MODULE_DISABLED')
    }

    // Disabled routes must not mutate retained timetable data or write audits.
    expect(await testPrisma.timetablePeriod.count({ where: { schoolId } })).toBe(1)
    expect(await testPrisma.timetableSlot.count({ where: { schoolId } })).toBe(0)
    expect(
      await testPrisma.auditLog.count({
        where: { schoolId, action: { startsWith: 'timetable.' } },
      }),
    ).toBe(0)
  })
})
