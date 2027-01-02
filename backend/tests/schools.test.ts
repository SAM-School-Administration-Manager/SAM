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
      modules: {
        results: false,
        sessionsFees: false,
        announcements: false,
        admissions: false,
        timetable: false,
        website: true,
      },
    })
  })

  it('returns the school module overview to school admins and blocks staff', async () => {
    const session = await createSession()
    const staff = await addStaff(session.activeSchool.id)

    const overview = await request(app)
      .get(`/api/schools/${session.activeSchool.id}/modules`)
      .set('Authorization', `Bearer ${session.accessToken}`)
    expect(overview.status).toBe(200)
    expect(overview.body).toMatchObject({
      core: { key: 'website', enabled: true },
      activation: { available: false, note: expect.any(String) },
    })
    expect(overview.body.modules).toHaveLength(4)
    for (const module of overview.body.modules) {
      expect(module).toMatchObject({
        enabled: false,
        status: 'INACTIVE',
        source: null,
        startsAt: null,
        endsAt: null,
        revokedAt: null,
      })
    }

    const staffOverview = await request(app)
      .get(`/api/schools/${session.activeSchool.id}/modules`)
      .set('Authorization', `Bearer ${staff.token}`)
    expect(staffOverview.status).toBe(403)
    expect(staffOverview.body.error.code).toBe('FORBIDDEN')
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

  it('updates branding and MGT emails and audits the change', async () => {
    const session = await createSession()

    const res = await request(app)
      .patch(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({
        settings: {
          logoUrl: 'https://cdn.example.com/logo.png',
          primaryColor: '#0F766E',
          secondaryColor: '#F59E0B',
          mgtEmails: ['Owner@Example.com', 'principal@example.com'],
        },
      })

    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      settings: {
        contactEmail: 'admin@example.com',
        logoUrl: 'https://cdn.example.com/logo.png',
        primaryColor: '#0F766E',
        secondaryColor: '#F59E0B',
        mgtEmails: ['owner@example.com', 'principal@example.com'],
      },
    })

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'school.updated' },
      orderBy: { createdAt: 'desc' },
    })
    expect(audit?.metadata).toMatchObject({
      fields: expect.arrayContaining(['settings.logoUrl', 'settings.mgtEmails']),
    })

    const read = await request(app)
      .get(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
    expect(read.body.modules).toEqual({
      results: false,
      sessionsFees: false,
      announcements: false,
      admissions: false,
      timetable: false,
      website: true,
    })
  })

  it('does not let a school admin toggle modules directly', async () => {
    const session = await createSession()

    for (const body of [
      { modules: { sessionsFees: true } },
      { modules: { website: false } },
      { modules: { timetable: true } },
      { name: 'Renamed School', modules: { results: true } },
    ]) {
      const res = await request(app)
        .patch(`/api/schools/${session.activeSchool.id}`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .send(body)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
    }

    const stored = await testPrisma.school.findUniqueOrThrow({
      where: { id: session.activeSchool.id },
    })
    expect(stored.name).toBe('Oak Ridge School')
    expect(await testPrisma.schoolModule.count({ where: { schoolId: session.activeSchool.id } })).toBe(
      0,
    )
  })

  it('rejects invalid branding and MGT emails', async () => {
    const session = await createSession()

    const badLogo = await request(app)
      .patch(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ settings: { logoUrl: 'javascript:alert(1)' } })
    expect(badLogo.status).toBe(400)
    expect(badLogo.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'settings.logoUrl' })]),
    )

    const badColor = await request(app)
      .patch(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ settings: { primaryColor: 'teal' } })
    expect(badColor.status).toBe(400)
    expect(badColor.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'settings.primaryColor' })]),
    )

    const badMgt = await request(app)
      .patch(`/api/schools/${session.activeSchool.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ settings: { mgtEmails: ['not-an-email'] } })
    expect(badMgt.status).toBe(400)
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
