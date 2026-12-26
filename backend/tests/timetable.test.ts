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

async function createClass(admin: AdminSession, level: string, arm = 'A') {
  const res = await request(app)
    .post(`/api/schools/${admin.activeSchool.id}/academic/classes`)
    .set(auth(admin.accessToken))
    .send({ level, arm })
  expect(res.status).toBe(201)
  return res.body as { id: string }
}

async function createSubject(admin: AdminSession, name: string) {
  const res = await request(app)
    .post(`/api/schools/${admin.activeSchool.id}/academic/subjects`)
    .set(auth(admin.accessToken))
    .send({ name })
  expect(res.status).toBe(201)
  return res.body as { id: string }
}

async function createStaff(admin: AdminSession, email: string, name: string, classArmId?: string) {
  const passwordHash = await hashPassword('password123')
  const user = await testPrisma.user.create({ data: { email, name, passwordHash } })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STAFF' },
  })
  if (classArmId) {
    await testPrisma.teachingAssignment.create({
      data: {
        schoolId: admin.activeSchool.id,
        staffUserId: user.id,
        classArmId,
        subjectId: (await createSubject(admin, `Subject for ${name}`)).id,
      },
    })
  }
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
  await testPrisma.studentProfile.create({
    data: {
      schoolId: admin.activeSchool.id,
      userId: user.id,
      admissionNo: `STU-${email}`,
      classArmId,
      phone: '+2348012345678',
    },
  })
  const now = new Date()
  const channel = await testPrisma.announcementChannel.create({
    data: {
      schoolId: admin.activeSchool.id,
      type: 'SMS',
      value: '+2348012345678',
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

function timetableBase(admin: AdminSession) {
  return `/api/schools/${admin.activeSchool.id}/timetable`
}

const PERIODS = [
  { label: 'First', startTime: '08:00', endTime: '08:45', order: 0 },
  { label: 'Second', startTime: '08:45', endTime: '09:30', order: 1 },
  { label: 'Third', startTime: '09:45', endTime: '10:30', order: 2 },
]

describe('Phase 6 — timetable', () => {
  it('validates and replaces ordered periods with audit', async () => {
    const admin = await signup('admin@example.com', 'Oak Ridge School')

    const badTime = await request(app)
      .put(`${timetableBase(admin)}/periods`)
      .set(auth(admin.accessToken))
      .send({ periods: [{ label: 'First', startTime: '8:00', endTime: '08:45', order: 0 }] })
    expect(badTime.status).toBe(400)
    expect(badTime.body.error.details[0].path).toBe('periods.0.startTime')

    const badRange = await request(app)
      .put(`${timetableBase(admin)}/periods`)
      .set(auth(admin.accessToken))
      .send({ periods: [{ label: 'First', startTime: '08:45', endTime: '08:00', order: 0 }] })
    expect(badRange.status).toBe(400)
    expect(badRange.body.error.details[0].path).toBe('periods.0.endTime')

    const duplicateLabel = await request(app)
      .put(`${timetableBase(admin)}/periods`)
      .set(auth(admin.accessToken))
      .send({
        periods: [
          { label: 'First', startTime: '08:00', endTime: '08:45', order: 0 },
          { label: 'first', startTime: '08:45', endTime: '09:30', order: 1 },
        ],
      })
    expect(duplicateLabel.status).toBe(400)

    const gapOrder = await request(app)
      .put(`${timetableBase(admin)}/periods`)
      .set(auth(admin.accessToken))
      .send({
        periods: [
          { label: 'First', startTime: '08:00', endTime: '08:45', order: 0 },
          { label: 'Third', startTime: '09:45', endTime: '10:30', order: 2 },
        ],
      })
    expect(gapOrder.status).toBe(400)

    const tooMany = await request(app)
      .put(`${timetableBase(admin)}/periods`)
      .set(auth(admin.accessToken))
      .send({
        periods: Array.from({ length: 13 }, (_, index) => ({
          label: `P${index}`,
          startTime: '08:00',
          endTime: '08:45',
          order: index,
        })),
      })
    expect(tooMany.status).toBe(400)

    const saved = await request(app)
      .put(`${timetableBase(admin)}/periods`)
      .set(auth(admin.accessToken))
      .send({ periods: PERIODS.map((period) => ({ ...period, order: period.order + 1 })) })
    expect(saved.status).toBe(200)
    expect(saved.body.periods.map((period: { order: number }) => period.order)).toEqual([0, 1, 2])
    expect(saved.body.days).toHaveLength(7)
    expect(saved.body.days[0]).toEqual({ value: 1, name: 'Monday' })

    const fetched = await request(app)
      .get(`${timetableBase(admin)}/periods`)
      .set(auth(admin.accessToken))
    expect(fetched.status).toBe(200)
    expect(fetched.body.periods.map((period: { label: string }) => period.label)).toEqual([
      'First',
      'Second',
      'Third',
    ])
    expect(
      await testPrisma.auditLog.count({
        where: { action: 'timetable.periods_updated', schoolId: admin.activeSchool.id },
      }),
    ).toBe(1)
  })

  it('saves class slots, enforces cell uniqueness and school scope, and warns on teacher double-booking', async () => {
    const admin = await signup('admin@example.com', 'Oak Ridge School')
    const other = await signup('other@example.com', 'Other School')
    const classA = await createClass(admin, 'JSS 1', 'A')
    const classB = await createClass(admin, 'JSS 1', 'B')
    const otherClass = await createClass(other, 'JSS 1', 'A')
    const maths = await createSubject(admin, 'Mathematics')
    const english = await createSubject(admin, 'English')
    const otherSubject = await createSubject(other, 'Physics')
    const teacher = await createStaff(admin, 'teacher@example.com', 'Mr Ade', classA.id)

    const periodsRes = await request(app)
      .put(`${timetableBase(admin)}/periods`)
      .set(auth(admin.accessToken))
      .send({ periods: PERIODS })
    expect(periodsRes.status).toBe(200)
    const [p1, p2] = periodsRes.body.periods as Array<{ id: string }>

    const duplicateCell = await request(app)
      .put(`${timetableBase(admin)}/classes/${classA.id}/slots`)
      .set(auth(admin.accessToken))
      .send({
        slots: [
          { dayOfWeek: 1, periodId: p1.id, subjectId: maths.id, staffId: teacher.userId },
          { dayOfWeek: 1, periodId: p1.id, subjectId: english.id },
        ],
      })
    expect(duplicateCell.status).toBe(400)
    expect(duplicateCell.body.error.code).toBe('VALIDATION_ERROR')

    const foreignPeriod = await request(app)
      .put(`${timetableBase(admin)}/classes/${classA.id}/slots`)
      .set(auth(admin.accessToken))
      .send({ slots: [{ dayOfWeek: 1, periodId: 'foreign-period', subjectId: maths.id }] })
    expect(foreignPeriod.status).toBe(400)
    const foreignSubject = await request(app)
      .put(`${timetableBase(admin)}/classes/${classA.id}/slots`)
      .set(auth(admin.accessToken))
      .send({ slots: [{ dayOfWeek: 1, periodId: p1.id, subjectId: otherSubject.id }] })
    expect(foreignSubject.status).toBe(400)
    const invalidStaff = await request(app)
      .put(`${timetableBase(admin)}/classes/${classA.id}/slots`)
      .set(auth(admin.accessToken))
      .send({
        slots: [{ dayOfWeek: 1, periodId: p1.id, subjectId: maths.id, staffId: 'not-a-staff' }],
      })
    expect(invalidStaff.status).toBe(400)

    const saveA = await request(app)
      .put(`${timetableBase(admin)}/classes/${classA.id}/slots`)
      .set(auth(admin.accessToken))
      .send({
        slots: [
          { dayOfWeek: 1, periodId: p1.id, subjectId: maths.id, staffId: teacher.userId },
          { dayOfWeek: 1, periodId: p2.id, subjectId: english.id, staffId: null },
        ],
      })
    expect(saveA.status).toBe(200)
    expect(saveA.body.slots).toHaveLength(2)
    expect(saveA.body.conflicts).toEqual([])

    const saveB = await request(app)
      .put(`${timetableBase(admin)}/classes/${classB.id}/slots`)
      .set(auth(admin.accessToken))
      .send({
        slots: [
          { dayOfWeek: 1, periodId: p1.id, subjectId: maths.id, staffId: teacher.userId },
        ],
      })
    expect(saveB.status).toBe(200)
    expect(saveB.body.conflicts).toHaveLength(1)
    expect(saveB.body.conflicts[0]).toMatchObject({
      dayOfWeek: 1,
      periodId: p1.id,
      staffId: teacher.userId,
      staffName: 'Mr Ade',
      classArmIds: [classA.id, classB.id].sort(),
    })

    const viewA = await request(app)
      .get(`${timetableBase(admin)}/classes/${classA.id}`)
      .set(auth(admin.accessToken))
    expect(viewA.status).toBe(200)
    expect(viewA.body.classArm.label).toBe('JSS 1 A')
    expect(viewA.body.slots).toHaveLength(2)
    expect(viewA.body.conflicts).toHaveLength(1)
    expect(viewA.body.slots[0].subject.name).toBe('Mathematics')
    expect(viewA.body.slots[0].staff.name).toBe('Mr Ade')

    // Replacing slots clears old ones and recalculates conflicts.
    const clearB = await request(app)
      .put(`${timetableBase(admin)}/classes/${classB.id}/slots`)
      .set(auth(admin.accessToken))
      .send({ slots: [] })
    expect(clearB.status).toBe(200)
    expect(clearB.body.slots).toEqual([])
    expect(clearB.body.conflicts).toEqual([])

    expect(
      await testPrisma.auditLog.count({
        where: { action: 'timetable.slots_updated', schoolId: admin.activeSchool.id },
      }),
    ).toBe(3)

    const crossSchool = await request(app)
      .get(`/api/schools/${other.activeSchool.id}/timetable/classes/${otherClass.id}`)
      .set(auth(admin.accessToken))
    expect(crossSchool.status).toBe(403)
  })

  it('enforces role and tenant scoping for /my and class timetable views', async () => {
    const admin = await signup('admin@example.com', 'Oak Ridge School')
    const other = await signup('other@example.com', 'Other School')
    const classA = await createClass(admin, 'JSS 1', 'A')
    const classB = await createClass(admin, 'JSS 1', 'B')
    const otherClass = await createClass(other, 'JSS 1', 'A')
    const maths = await createSubject(admin, 'Mathematics')

    const periodsRes = await request(app)
      .put(`${timetableBase(admin)}/periods`)
      .set(auth(admin.accessToken))
      .send({ periods: PERIODS })
    const [p1] = periodsRes.body.periods as Array<{ id: string }>

    const teacher = await createStaff(admin, 'teacher@example.com', 'Mr Ade', classA.id)
    const student = await createStudent(admin, 'student@example.com', classA.id)
    const otherAdmin = await signup('other-admin@example.com', 'Other School Two')
    const otherTeacher = await createStaff(other, 'other-teacher@example.com', 'Ms Bola')

    await request(app)
      .put(`${timetableBase(admin)}/classes/${classA.id}/slots`)
      .set(auth(admin.accessToken))
      .send({
        slots: [{ dayOfWeek: 2, periodId: p1.id, subjectId: maths.id, staffId: teacher.userId }],
      })

    const staffMy = await request(app)
      .get(`${timetableBase(admin)}/my`)
      .set(auth(teacher.token))
    expect(staffMy.status).toBe(200)
    expect(staffMy.body.slots).toHaveLength(1)
    expect(staffMy.body.slots[0]).toMatchObject({
      dayOfWeek: 2,
      periodId: p1.id,
      staff: { id: teacher.userId },
      classArm: { id: classA.id, label: 'JSS 1 A' },
      subject: { id: maths.id, name: 'Mathematics' },
    })

    const studentMy = await request(app)
      .get(`${timetableBase(admin)}/my`)
      .set(auth(student.token))
    expect(studentMy.status).toBe(200)
    expect(studentMy.body.classArm.id).toBe(classA.id)
    expect(studentMy.body.slots).toHaveLength(1)

    const studentOtherClass = await request(app)
      .get(`${timetableBase(admin)}/classes/${classB.id}`)
      .set(auth(student.token))
    expect(studentOtherClass.status).toBe(403)

    const teacherOtherClass = await request(app)
      .get(`${timetableBase(admin)}/classes/${classB.id}`)
      .set(auth(teacher.token))
    expect(teacherOtherClass.status).toBe(403)

    const adminMy = await request(app)
      .get(`${timetableBase(admin)}/my`)
      .set(auth(admin.accessToken))
    expect(adminMy.status).toBe(403)

    const foreignClassAsStaff = await request(app)
      .get(`${timetableBase(admin)}/classes/${otherClass.id}`)
      .set(auth(otherTeacher.token))
    expect(foreignClassAsStaff.status).toBe(403)

    const foreignClassAsAdmin = await request(app)
      .get(`${timetableBase(admin)}/classes/${otherClass.id}`)
      .set(auth(otherAdmin.accessToken))
    expect(foreignClassAsAdmin.status).toBe(403)

    const foreignWrite = await request(app)
      .put(`${timetableBase(admin)}/periods`)
      .set(auth(other.accessToken))
      .send({ periods: PERIODS })
    expect(foreignWrite.status).toBe(403)
  })
})
