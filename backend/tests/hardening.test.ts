import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import { createRateLimiter, resetRateLimits } from '../src/middleware/rateLimit.js'
import { grantTestModules, testPrisma } from './db.js'

const PASSWORD = 'password123'

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

async function signupAdmin(email = 'admin@example.com', schoolName = 'Oak Ridge School') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: PASSWORD,
    schoolName,
  })
  expect(res.status).toBe(201)
  const admin = res.body as {
    user: { id: string; email: string }
    activeSchool: { id: string; slug: string }
    accessToken: string
    refreshToken: string
  }
  await grantTestModules(admin.activeSchool.id, ['announcements', 'sessionsFees'])
  return admin
}

afterEach(() => {
  resetRateLimits()
})

describe('Phase 8 — rate limiting middleware', () => {
  it('returns a 429 envelope with Retry-After once the limit is exceeded and resets cleanly', async () => {
    const tiny = express()
    tiny.get(
      '/limited',
      createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: 'unit-a', force: true }),
      (_req, res) => {
        res.json({ ok: true })
      },
    )

    expect((await request(tiny).get('/limited')).status).toBe(200)
    expect((await request(tiny).get('/limited')).status).toBe(200)
    const blocked = await request(tiny).get('/limited')
    expect(blocked.status).toBe(429)
    expect(blocked.body).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again shortly.',
        details: { retryAfterSeconds: expect.any(Number) },
      },
    })
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThanOrEqual(1)
    expect(blocked.headers['x-ratelimit-limit']).toBe('2')
    expect(blocked.headers['x-ratelimit-remaining']).toBe('0')

    resetRateLimits()
    const afterReset = await request(tiny).get('/limited')
    expect(afterReset.status).toBe(200)
  })

  it('is inert in NODE_ENV=test unless force is set, and supports custom keys', async () => {
    const tiny = express()
    tiny.get(
      '/inert',
      createRateLimiter({ windowMs: 60_000, max: 1, keyPrefix: 'unit-inert' }),
      (_req, res) => {
        res.json({ ok: true })
      },
    )
    expect((await request(tiny).get('/inert')).status).toBe(200)
    expect((await request(tiny).get('/inert')).status).toBe(200)

    const keyed = express()
    keyed.get(
      '/keyed',
      createRateLimiter({
        windowMs: 60_000,
        max: 1,
        keyPrefix: 'unit-keyed',
        force: true,
        keyFn: (req) => String(req.headers['x-test-user'] ?? ''),
      }),
      (_req, res) => {
        res.json({ ok: true })
      },
    )
    expect((await request(keyed).get('/keyed').set('x-test-user', 'a')).status).toBe(200)
    expect((await request(keyed).get('/keyed').set('x-test-user', 'a')).status).toBe(429)
    expect((await request(keyed).get('/keyed').set('x-test-user', 'b')).status).toBe(200)
  })

  it('allows requests again after the window expires and prunes old buckets', async () => {
    const tiny = express()
    tiny.get(
      '/window',
      createRateLimiter({ windowMs: 40, max: 1, keyPrefix: 'unit-window', force: true }),
      (_req, res) => {
        res.json({ ok: true })
      },
    )
    expect((await request(tiny).get('/window')).status).toBe(200)
    expect((await request(tiny).get('/window')).status).toBe(429)
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect((await request(tiny).get('/window')).status).toBe(200)
  })
})

describe('Phase 8 — health, request IDs, validation and CORS', () => {
  it('serves health and readiness checks and echoes request IDs', async () => {
    const health = await request(app).get('/api/health')
    expect(health.status).toBe(200)
    expect(health.body).toMatchObject({ status: 'ok', uptime: expect.any(Number) })
    expect(health.headers['x-request-id']).toEqual(expect.any(String))

    const ready = await request(app).get('/api/health/ready').set('x-request-id', 'req-123')
    expect(ready.status).toBe(200)
    expect(ready.body).toEqual({ status: 'ready', database: 'ok' })
    expect(ready.headers['x-request-id']).toBe('req-123')
  })

  it('rejects malformed JSON and wrong field types with 400 envelopes', async () => {
    const malformed = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')
    expect(malformed.status).toBe(400)
    expect(malformed.body.error.code).toBe('INVALID_JSON')

    const wrongTypes = await request(app).post('/api/auth/login').send({
      email: 12345,
      password: { nested: true },
    })
    expect(wrongTypes.status).toBe(400)
    expect(wrongTypes.body.error.code).toBe('VALIDATION_ERROR')

    const badQuery = await request(app).get('/api/public/sites/any/announcements?limit=abc')
    expect(badQuery.status).toBe(400)
    expect(badQuery.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('allows verified custom domains for active schools and denies unverified/unknown origins', async () => {
    const admin = await signupAdmin()
    await testPrisma.domain.create({
      data: {
        schoolId: admin.activeSchool.id,
        hostname: 'verified.example.com',
        type: 'CUSTOM',
        status: 'VERIFIED',
      },
    })
    await testPrisma.domain.create({
      data: {
        schoolId: admin.activeSchool.id,
        hostname: 'pending.example.com',
        type: 'CUSTOM',
        status: 'PENDING',
      },
    })

    const verified = await request(app)
      .get('/api/health')
      .set('Origin', 'http://verified.example.com')
    expect(verified.status).toBe(200)
    expect(verified.headers['access-control-allow-origin']).toBe('http://verified.example.com')

    const preflight = await request(app)
      .options('/api/health')
      .set('Origin', 'https://verified.example.com')
      .set('Access-Control-Request-Method', 'GET')
    expect(preflight.headers['access-control-allow-origin']).toBe('https://verified.example.com')

    const subdomain = await request(app)
      .get('/api/health')
      .set('Origin', `http://${admin.activeSchool.slug}.localhost:5173`)
    expect(subdomain.headers['access-control-allow-origin']).toBe(
      `http://${admin.activeSchool.slug}.localhost:5173`,
    )

    const configured = await request(app).get('/api/health').set('Origin', 'http://localhost:5173')
    expect(configured.headers['access-control-allow-origin']).toBe('http://localhost:5173')

    const pending = await request(app)
      .get('/api/health')
      .set('Origin', 'http://pending.example.com')
    expect(pending.headers['access-control-allow-origin']).toBeUndefined()

    const unknown = await request(app)
      .get('/api/health')
      .set('Origin', 'http://evil.example.org')
    expect(unknown.headers['access-control-allow-origin']).toBeUndefined()

    await testPrisma.school.update({
      where: { id: admin.activeSchool.id },
      data: { status: 'SUSPENDED' },
    })
    const suspended = await request(app)
      .get('/api/health')
      .set('Origin', 'http://verified.example.com')
    expect(suspended.headers['access-control-allow-origin']).toBeUndefined()
  })
})

describe('Phase 8 — session revocation, password policy and preferences', () => {
  it('revokes other refresh tokens on password change and audits it', async () => {
    const admin = await signupAdmin()
    const secondLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: PASSWORD,
    })
    expect(secondLogin.status).toBe(200)
    const currentRefresh = secondLogin.body.refreshToken as string

    const weak = await request(app)
      .post('/api/auth/change-password')
      .set(auth(admin.accessToken))
      .send({
        currentPassword: PASSWORD,
        newPassword: 'short',
        refreshToken: currentRefresh,
      })
    expect(weak.status).toBe(400)
    expect(weak.body.error.code).toBe('VALIDATION_ERROR')

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set(auth(admin.accessToken))
      .send({
        currentPassword: PASSWORD,
        newPassword: 'NewStrongPass123!',
        refreshToken: currentRefresh,
      })
    expect(changed.status).toBe(200)

    const staleRefresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: admin.refreshToken })
    expect(staleRefresh.status).toBe(401)
    const currentRefreshResult = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: currentRefresh })
    expect(currentRefreshResult.status).toBe(200)

    const oldPasswordLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: PASSWORD })
    expect(oldPasswordLogin.status).toBe(401)
    const newPasswordLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'NewStrongPass123!' })
    expect(newPasswordLogin.status).toBe(200)

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'auth.password_changed', actorUserId: admin.user.id },
    })
    expect(audit).toBeTruthy()
  })

  it('stores notification preferences and honors channel opt-outs during fan-out', async () => {
    const admin = await signupAdmin()
    const base = `/api/schools/${admin.activeSchool.id}`

    const defaults = await request(app)
      .get('/api/notifications/preferences')
      .set(auth(admin.accessToken))
    expect(defaults.status).toBe(200)
    expect(defaults.body).toEqual({
      preferences: {
        announcementsEmail: true,
        announcementsSms: true,
        announcementsWhatsApp: true,
        feeReceipts: true,
        billingReminders: true,
      },
    })
    const updated = await request(app)
      .put('/api/notifications/preferences')
      .set(auth(admin.accessToken))
      .send({ billingReminders: false, announcementsEmail: false })
    expect(updated.status).toBe(200)
    expect(updated.body.preferences).toMatchObject({
      billingReminders: false,
      announcementsEmail: false,
      announcementsSms: true,
    })
    const empty = await request(app)
      .put('/api/notifications/preferences')
      .set(auth(admin.accessToken))
      .send({})
    expect(empty.status).toBe(400)
    expect(
      (await request(app).get('/api/notifications/preferences')).status,
    ).toBe(401)

    const sessionRes = await request(app)
      .post(`${base}/academic/sessions`)
      .set(auth(admin.accessToken))
      .send({ name: '2026/2027' })
    expect(sessionRes.status).toBe(201)
    const sessionId = sessionRes.body.id as string
    const classRes = await request(app)
      .post(`${base}/academic/classes`)
      .set(auth(admin.accessToken))
      .send({ sessionId, level: 'JSS 1', arm: 'A' })
    expect(classRes.status).toBe(201)
    const classArmId = classRes.body.id as string

    const studentPasswordHash = await hashPassword('StudentPass123!')
    const studentUser = await testPrisma.user.create({
      data: {
        email: 'pref-student@example.com',
        name: 'Pref Student',
        passwordHash: studentPasswordHash,
      },
    })
    await testPrisma.membership.create({
      data: { userId: studentUser.id, schoolId: admin.activeSchool.id, role: 'STUDENT' },
    })
    const profile = await testPrisma.studentProfile.create({
      data: {
        schoolId: admin.activeSchool.id,
        userId: studentUser.id,
        admissionNo: 'PREF001',
        phone: '+2348012345678',
        enrollments: {
          create: { schoolId: admin.activeSchool.id, sessionId, classArmId },
        },
      },
    })
    const emailChannel = await testPrisma.announcementChannel.create({
      data: {
        schoolId: admin.activeSchool.id,
        type: 'EMAIL',
        value: 'pref-student@example.com',
        verifiedAt: new Date(),
      },
    })
    const smsChannel = await testPrisma.announcementChannel.create({
      data: {
        schoolId: admin.activeSchool.id,
        type: 'SMS',
        value: '+2348011112222',
        verifiedAt: new Date(),
      },
    })
    for (const channel of [emailChannel, smsChannel]) {
      await testPrisma.channelLink.create({
        data: {
          channelId: channel.id,
          userId: studentUser.id,
          relationship: 'SELF',
          verifiedAt: new Date(),
        },
      })
    }
    expect(profile.id).toBeTruthy()

    const studentLogin = await request(app).post('/api/auth/login').send({
      email: 'pref-student@example.com',
      password: 'StudentPass123!',
    })
    expect(studentLogin.status).toBe(200)
    const optOut = await request(app)
      .put('/api/notifications/preferences')
      .set(auth(studentLogin.body.accessToken))
      .send({ announcementsSms: false })
    expect(optOut.status).toBe(200)

    const created = await request(app)
      .post(`${base}/announcements`)
      .set(auth(admin.accessToken))
      .send({
        scope: 'CLASS',
        sessionId,
        classArmId,
        title: 'Class trip',
        body: 'Bring permission slips.',
      })
    expect(created.status).toBe(201)
    const published = await request(app)
      .post(`${base}/announcements/${created.body.id}/publish`)
      .set(auth(admin.accessToken))
      .send({})
    expect(published.status).toBe(200)

    const outbox = await testPrisma.outboxMessage.findMany({
      where: { announcementId: created.body.id },
    })
    expect(outbox).toHaveLength(1)
    expect(outbox[0]).toMatchObject({ provider: 'EMAIL', recipient: 'pref-student@example.com' })
    expect(
      await testPrisma.notification.count({
        where: { userId: studentUser.id, announcementId: created.body.id },
      }),
    ).toBe(1)
  })
})
