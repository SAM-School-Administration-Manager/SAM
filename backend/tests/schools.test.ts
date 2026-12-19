import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import { testPrisma } from './db.js'

async function createSession(email = 'admin@example.com') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: 'password123',
    schoolName: 'Oak Ridge School',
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

describe('school endpoints and tenant isolation', () => {
  it('lets a member read their own school', async () => {
    const session = await createSession()

    const res = await request(app)
      .get(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`)

    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      id: session.activeSchool.id,
      name: 'Oak Ridge School',
      slug: 'oak-ridge-school',
      status: 'ACTIVE',
      settings: { contactEmail: 'admin@example.com' },
      modules: {},
    })
  })

  it('requires authentication and school membership', async () => {
    const first = await createSession('first@example.com')
    const second = await createSession('second@example.com')

    const anonymous = await request(app).get(`/api/schools/${first.activeSchool.id}`)
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')

    const crossTenant = await request(app)
      .get(`/api/schools/${first.activeSchool.id}`)
      .set('Authorization', `Bearer ${second.accessToken}`)
    expect(crossTenant.status).toBe(403)
    expect(crossTenant.body.error.code).toBe('FORBIDDEN')
  })

  it('allows staff to read but not update the school', async () => {
    const session = await createSession()
    const staff = await addStaff(session.activeSchool.id)

    const read = await request(app)
      .get(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${staff.token}`)
    expect(read.status).toBe(200)

    const patch = await request(app)
      .patch(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ name: 'Renamed By Staff' })
    expect(patch.status).toBe(403)
    expect(patch.body.error.code).toBe('FORBIDDEN')

    const unchanged = await testPrisma.school.findUnique({ where: { id: session.activeSchool.id } })
    expect(unchanged?.name).toBe('Oak Ridge School')
  })

  it('lets a school admin update profile and settings and audits the change', async () => {
    const session = await createSession()

    const res = await request(app)
      .patch(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({
        name: 'Oak Ridge Academy',
        settings: { motto: 'Knowledge and Integrity', contactPhone: '+2348012345678' },
      })

    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      name: 'Oak Ridge Academy',
      settings: {
        contactEmail: 'admin@example.com',
        motto: 'Knowledge and Integrity',
        contactPhone: '+2348012345678',
      },
    })

    const audit = await testPrisma.auditLog.findFirst({ where: { action: 'school.updated' } })
    expect(audit).toMatchObject({
      schoolId: session.activeSchool.id,
      actorUserId: session.user.id,
      targetId: session.activeSchool.id,
    })
    expect(audit?.metadata).toMatchObject({
      fields: expect.arrayContaining(['name', 'settings.motto', 'settings.contactPhone']),
    })
  })

  it('rejects empty or invalid updates', async () => {
    const session = await createSession()

    const empty = await request(app)
      .patch(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({})
    expect(empty.status).toBe(400)
    expect(empty.body.error.code).toBe('VALIDATION_ERROR')

    const badEmail = await request(app)
      .patch(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ settings: { contactEmail: 'not-an-email' } })
    expect(badEmail.status).toBe(400)
    expect(badEmail.body.error.code).toBe('VALIDATION_ERROR')
    expect(badEmail.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'settings.contactEmail' })]),
    )
  })
})
