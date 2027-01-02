import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import { testPrisma } from './db.js'

async function createAdmin(email = 'admin@example.com', schoolName = 'Oak Ridge School') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: 'password123',
    schoolName,
  })
  expect(res.status).toBe(201)
  return res.body as {
    user: { id: string }
    activeSchool: { id: string; slug: string }
    accessToken: string
  }
}

async function addStaff(schoolId: string, email = 'teacher@example.com') {
  const passwordHash = await hashPassword('password123')
  const user = await testPrisma.user.create({
    data: { email, name: 'Teacher One', passwordHash },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId, role: 'STAFF' },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: 'password123' })
  expect(login.status).toBe(200)
  return { userId: user.id, token: login.body.accessToken as string }
}

function academicBase(schoolId: string) {
  return `/api/schools/${schoolId}/academic`
}

describe('academic setup endpoints', () => {
  it('manages sessions and terms and keeps a single current term', async () => {
    const admin = await createAdmin()
    const base = academicBase(admin.activeSchool.id)
    const auth = { Authorization: `Bearer ${admin.accessToken}` }

    const sessionRes = await request(app)
      .post(`${base}/sessions`)
      .set(auth)
      .send({ name: '2025/2026', startsAt: '2025-09-01', endsAt: '2026-07-31' })
    expect(sessionRes.status).toBe(201)
    const sessionId = sessionRes.body.id as string

    const duplicateSession = await request(app)
      .post(`${base}/sessions`)
      .set(auth)
      .send({ name: '2025/2026' })
    expect(duplicateSession.status).toBe(409)

    const firstTerm = await request(app)
      .post(`${base}/terms`)
      .set(auth)
      .send({ sessionId, name: 'First Term', isCurrent: true })
    expect(firstTerm.status).toBe(201)
    expect(firstTerm.body.isCurrent).toBe(true)

    const secondTerm = await request(app)
      .post(`${base}/terms`)
      .set(auth)
      .send({
        sessionId,
        name: 'Second Term',
        startsAt: '2026-01-05',
        endsAt: '2026-04-03',
        isCurrent: true,
      })
    expect(secondTerm.status).toBe(201)
    expect(secondTerm.body.isCurrent).toBe(true)

    const firstAfter = await testPrisma.term.findUnique({ where: { id: firstTerm.body.id } })
    expect(firstAfter?.isCurrent).toBe(false)

    const switchBack = await request(app)
      .patch(`${base}/terms/${firstTerm.body.id}`)
      .set(auth)
      .send({ isCurrent: true })
    expect(switchBack.status).toBe(200)
    expect(switchBack.body.isCurrent).toBe(true)

    const secondAfter = await testPrisma.term.findUnique({ where: { id: secondTerm.body.id } })
    expect(secondAfter?.isCurrent).toBe(false)

    const sessions = await request(app).get(`${base}/sessions`).set(auth)
    expect(sessions.status).toBe(200)
    expect(sessions.body.sessions).toHaveLength(1)
    expect(sessions.body.sessions[0].terms).toHaveLength(2)

    const badRange = await request(app)
      .patch(`${base}/terms/${firstTerm.body.id}`)
      .set(auth)
      .send({ startsAt: '2026-09-01', endsAt: '2026-01-01' })
    expect(badRange.status).toBe(400)
    expect(badRange.body.error.code).toBe('VALIDATION_ERROR')

    const deleteSession = await request(app).delete(`${base}/sessions/${sessionId}`).set(auth)
    expect(deleteSession.status).toBe(204)
    expect(await testPrisma.term.count()).toBe(0)
  })

  it('manages classes and subjects with conflict handling', async () => {
    const admin = await createAdmin()
    const base = academicBase(admin.activeSchool.id)
    const auth = { Authorization: `Bearer ${admin.accessToken}` }

    const sessionRes = await request(app)
      .post(`${base}/sessions`)
      .set(auth)
      .send({ name: '2025/2026' })
    expect(sessionRes.status).toBe(201)
    const sessionId = sessionRes.body.id as string

    const classRes = await request(app)
      .post(`${base}/classes`)
      .set(auth)
      .send({ sessionId, level: 'JSS 1', arm: 'A' })
    expect(classRes.status).toBe(201)
    expect(classRes.body).toMatchObject({ level: 'JSS 1', arm: 'A', sessionId })

    const duplicateClass = await request(app)
      .post(`${base}/classes`)
      .set(auth)
      .send({ sessionId, level: 'JSS 1', arm: 'A' })
    expect(duplicateClass.status).toBe(409)

    const updatedClass = await request(app)
      .patch(`${base}/classes/${classRes.body.id}`)
      .set(auth)
      .send({ arm: 'B' })
    expect(updatedClass.status).toBe(200)
    expect(updatedClass.body.arm).toBe('B')

    const subjectRes = await request(app)
      .post(`${base}/subjects`)
      .set(auth)
      .send({ sessionId, name: 'Mathematics', code: 'MTH' })
    expect(subjectRes.status).toBe(201)
    expect(subjectRes.body).toMatchObject({ name: 'Mathematics', code: 'MTH', sessionId })

    const duplicateSubject = await request(app)
      .post(`${base}/subjects`)
      .set(auth)
      .send({ sessionId, name: 'Mathematics' })
    expect(duplicateSubject.status).toBe(409)

    const clearedCode = await request(app)
      .patch(`${base}/subjects/${subjectRes.body.id}`)
      .set(auth)
      .send({ name: 'Further Mathematics', code: '' })
    expect(clearedCode.status).toBe(200)
    expect(clearedCode.body).toMatchObject({ name: 'Further Mathematics', code: null })

    const classes = await request(app).get(`${base}/classes`).set(auth)
    expect(classes.status).toBe(200)
    expect(classes.body.classes).toHaveLength(1)

    const subjects = await request(app).get(`${base}/subjects`).set(auth)
    expect(subjects.status).toBe(200)
    expect(subjects.body.subjects).toHaveLength(1)

    const deleteClass = await request(app).delete(`${base}/classes/${classRes.body.id}`).set(auth)
    expect(deleteClass.status).toBe(204)
    const deleteSubject = await request(app)
      .delete(`${base}/subjects/${subjectRes.body.id}`)
      .set(auth)
    expect(deleteSubject.status).toBe(204)

    const missing = await request(app)
      .delete(`${base}/classes/${classRes.body.id}`)
      .set(auth)
    expect(missing.status).toBe(404)
  })

  it('enforces authentication, role scoping and tenant isolation', async () => {
    const first = await createAdmin('first@example.com', 'First School')
    const second = await createAdmin('second@example.com', 'Second School')
    const staff = await addStaff(first.activeSchool.id)
    const base = academicBase(first.activeSchool.id)

    const anonymous = await request(app).get(`${base}/classes`)
    expect(anonymous.status).toBe(401)

    const staffRead = await request(app)
      .get(`${base}/classes`)
      .set('Authorization', `Bearer ${staff.token}`)
    expect(staffRead.status).toBe(200)

    const staffWrite = await request(app)
      .post(`${base}/classes`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ level: 'SSS 1' })
    expect(staffWrite.status).toBe(403)
    expect(staffWrite.body.error.code).toBe('FORBIDDEN')

    const crossTenantRead = await request(app)
      .get(`${base}/classes`)
      .set('Authorization', `Bearer ${second.accessToken}`)
    expect(crossTenantRead.status).toBe(403)

    const firstSession = await request(app)
      .post(`${base}/sessions`)
      .set('Authorization', `Bearer ${first.accessToken}`)
      .send({ name: '2025/2026' })
    expect(firstSession.status).toBe(201)
    const created = await request(app)
      .post(`${base}/classes`)
      .set('Authorization', `Bearer ${first.accessToken}`)
      .send({ sessionId: firstSession.body.id, level: 'SSS 2' })
    expect(created.status).toBe(201)

    const secondBase = academicBase(second.activeSchool.id)
    const crossTenantPatch = await request(app)
      .patch(`${secondBase}/classes/${created.body.id}`)
      .set('Authorization', `Bearer ${second.accessToken}`)
      .send({ level: 'Hacked' })
    expect(crossTenantPatch.status).toBe(404)

    const stillThere = await testPrisma.classArm.findUnique({ where: { id: created.body.id } })
    expect(stillThere?.level).toBe('SSS 2')
  })
})
