import crypto from 'node:crypto'
import { describe, expect, it } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { hashToken } from '../src/lib/tokens.js'
import { testPrisma } from './db.js'

const PASSWORD = 'password123'

function signupPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Ada Obi',
    email: 'ada@example.com',
    password: PASSWORD,
    schoolName: 'Bright Stars Academy',
    ...overrides,
  }
}

async function signup(overrides: Record<string, unknown> = {}) {
  const res = await request(app).post('/api/auth/signup').send(signupPayload(overrides))
  expect(res.status).toBe(201)
  return res.body as {
    user: { id: string; email: string; name: string; mustChangePassword: boolean }
    schools: Array<{ id: string; name: string; slug: string; role: string }>
    activeSchool: { id: string; name: string; slug: string; role: string } | null
    accessToken: string
    refreshToken: string
  }
}

describe('POST /api/auth/signup', () => {
  it('creates a user, school, admin membership, default settings and session atomically', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send(signupPayload({ email: 'Ada@Example.COM ' }))

    expect(res.status).toBe(201)
    expect(res.body.user).toMatchObject({
      email: 'ada@example.com',
      name: 'Ada Obi',
      mustChangePassword: false,
    })
    expect(res.body.user).not.toHaveProperty('passwordHash')
    expect(res.body.activeSchool).toMatchObject({
      name: 'Bright Stars Academy',
      slug: 'bright-stars-academy',
      role: 'SCHOOL_ADMIN',
    })
    expect(res.body.schools).toHaveLength(1)
    expect(res.body.schools[0]).toEqual(res.body.activeSchool)
    expect(res.body.accessToken).toEqual(expect.any(String))
    expect(res.body.refreshToken).toEqual(expect.any(String))

    const school = await testPrisma.school.findUnique({
      where: { id: res.body.activeSchool.id },
    })
    expect(school?.name).toBe('Bright Stars Academy')
    expect(school?.slug).toBe('bright-stars-academy')
    expect(school?.status).toBe('ACTIVE')
    expect(school?.settings).toEqual({ contactEmail: 'ada@example.com' })

    const membership = await testPrisma.membership.findUnique({
      where: { userId_schoolId: { userId: res.body.user.id, schoolId: school!.id } },
    })
    expect(membership).toMatchObject({ role: 'SCHOOL_ADMIN', status: 'ACTIVE' })

    const refreshToken = await testPrisma.refreshToken.findFirst({
      where: { userId: res.body.user.id },
    })
    expect(refreshToken?.tokenHash).toBe(hashToken(res.body.refreshToken))
    expect(refreshToken?.tokenHash).not.toBe(res.body.refreshToken)

    const audit = await testPrisma.auditLog.findFirst({ where: { action: 'auth.signup' } })
    expect(audit).toMatchObject({
      schoolId: school!.id,
      actorUserId: res.body.user.id,
      targetType: 'School',
      targetId: school!.id,
    })
  })

  it('uses a desired slug when valid and available', async () => {
    const session = await signup({ schoolSlug: 'oakridge' })
    expect(session.activeSchool?.slug).toBe('oakridge')
  })

  it('generates unique slugs when school names collide', async () => {
    const first = await signup({ email: 'one@example.com' })
    const second = await signup({ email: 'two@example.com' })

    expect(first.activeSchool?.slug).toBe('bright-stars-academy')
    expect(second.activeSchool?.slug).toBe('bright-stars-academy-2')
  })

  it('normalizes tricky school names into valid slugs', async () => {
    const session = await signup({ schoolName: '  École & St. Mary’s  ' })
    expect(session.activeSchool?.slug).toBe('ecole-st-mary-s')

    const short = await signup({ email: 'short@example.com', schoolName: 'A1' })
    expect(short.activeSchool?.slug).toBe('a1-school')
  })

  it('rejects duplicate email addresses', async () => {
    await signup()

    const res = await request(app)
      .post('/api/auth/signup')
      .send(signupPayload({ schoolName: 'Another School' }))

    expect(res.status).toBe(409)
    expect(res.body).toEqual({
      error: { code: 'EMAIL_TAKEN', message: 'An account with this email already exists' },
    })
  })

  it('rejects taken and reserved school slugs', async () => {
    await signup({ schoolSlug: 'takenschool' })

    const taken = await request(app)
      .post('/api/auth/signup')
      .send(signupPayload({ email: 'other@example.com', schoolSlug: 'takenschool' }))
    expect(taken.status).toBe(409)
    expect(taken.body.error.code).toBe('SLUG_TAKEN')

    const reserved = await request(app)
      .post('/api/auth/signup')
      .send(signupPayload({ email: 'reserved@example.com', schoolSlug: 'admin' }))
    expect(reserved.status).toBe(409)
    expect(reserved.body.error.code).toBe('SLUG_TAKEN')
  })

  it('returns validation details for invalid input', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'A',
      email: 'not-an-email',
      password: 'short',
      schoolName: 'X',
      schoolSlug: 'ab',
    })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'name' }),
        expect.objectContaining({ path: 'email' }),
        expect.objectContaining({ path: 'password' }),
        expect.objectContaining({ path: 'schoolName' }),
        expect.objectContaining({ path: 'schoolSlug' }),
      ]),
    )
  })
})

describe('GET /api/schools/slug-available', () => {
  it('reports available, taken, reserved and invalid slugs', async () => {
    await signup({ schoolSlug: 'oakridge' })

    const available = await request(app).get('/api/schools/slug-available?slug=MapleGrove')
    expect(available.status).toBe(200)
    expect(available.body).toEqual({ slug: 'maplegrove', available: true })

    const taken = await request(app).get('/api/schools/slug-available?slug=oakridge')
    expect(taken.body).toEqual({ slug: 'oakridge', available: false, reason: 'taken' })

    const reserved = await request(app).get('/api/schools/slug-available?slug=www')
    expect(reserved.body).toEqual({ slug: 'www', available: false, reason: 'reserved' })

    const invalid = await request(app).get('/api/schools/slug-available?slug=bad%20slug')
    expect(invalid.body).toEqual({ slug: 'bad slug', available: false, reason: 'invalid' })

    const missing = await request(app).get('/api/schools/slug-available')
    expect(missing.status).toBe(400)
    expect(missing.body.error.code).toBe('VALIDATION_ERROR')
  })
})

describe('POST /api/auth/login', () => {
  it('logs in with normalized email and returns tokens, user and active school', async () => {
    await signup()

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ADA@EXAMPLE.COM', password: PASSWORD })

    expect(res.status).toBe(200)
    expect(res.body.user).toMatchObject({ email: 'ada@example.com', name: 'Ada Obi' })
    expect(res.body.activeSchool).toMatchObject({ slug: 'bright-stars-academy', role: 'SCHOOL_ADMIN' })
    expect(res.body.accessToken).toEqual(expect.any(String))
    expect(res.body.refreshToken).toEqual(expect.any(String))
  })

  it('rejects wrong credentials with the same error', async () => {
    await signup()

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: 'wrongpassword' })
    expect(wrongPassword.status).toBe(401)
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS')

    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: PASSWORD })
    expect(unknownEmail.status).toBe(401)
    expect(unknownEmail.body.error.code).toBe('INVALID_CREDENTIALS')
    expect(unknownEmail.body.error.message).toBe(wrongPassword.body.error.message)
  })
})

describe('sessions, refresh and logout', () => {
  it('returns the current session for GET /api/auth/me', async () => {
    const session = await signup()

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${session.accessToken}`)

    expect(me.status).toBe(200)
    expect(me.body.user).toMatchObject({ id: session.user.id, email: 'ada@example.com' })
    expect(me.body.activeSchool).toEqual(session.activeSchool)

    const anonymous = await request(app).get('/api/auth/me')
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')

    const invalid = await request(app).get('/api/auth/me').set('Authorization', 'Bearer nope')
    expect(invalid.status).toBe(401)
    expect(invalid.body.error.code).toBe('INVALID_TOKEN')
  })

  it('rotates refresh tokens and rejects reused tokens', async () => {
    const session = await signup()

    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: session.refreshToken })
    expect(refreshed.status).toBe(200)
    expect(refreshed.body.accessToken).not.toBe(session.accessToken)
    expect(refreshed.body.refreshToken).not.toBe(session.refreshToken)

    const reused = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: session.refreshToken })
    expect(reused.status).toBe(401)
    expect(reused.body.error.code).toBe('INVALID_REFRESH_TOKEN')

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
    expect(me.status).toBe(200)
  })

  it('rejects malformed refresh tokens', async () => {
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: 'made-up' })
    expect(res.status).toBe(401)
    expect(res.body.error.code).toBe('INVALID_REFRESH_TOKEN')
  })

  it('revokes the refresh token on logout', async () => {
    const session = await signup()

    const logout = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ refreshToken: session.refreshToken })
    expect(logout.status).toBe(204)

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: session.refreshToken })
    expect(refresh.status).toBe(401)
  })

  it('requires authentication for logout', async () => {
    const res = await request(app).post('/api/auth/logout').send({ refreshToken: 'anything' })
    expect(res.status).toBe(401)
  })
})

describe('POST /api/auth/change-password', () => {
  it('changes the password, clears mustChangePassword, revokes sessions and audits', async () => {
    const session = await signup()
    await testPrisma.user.update({
      where: { id: session.user.id },
      data: { mustChangePassword: true },
    })

    const wrong = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ currentPassword: 'wrongpassword', newPassword: 'newpassword123' })
    expect(wrong.status).toBe(400)
    expect(wrong.body.error.code).toBe('INVALID_CURRENT_PASSWORD')

    const same = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ currentPassword: PASSWORD, newPassword: PASSWORD })
    expect(same.status).toBe(400)
    expect(same.body.error.code).toBe('VALIDATION_ERROR')

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ currentPassword: PASSWORD, newPassword: 'newpassword123' })
    expect(changed.status).toBe(200)
    expect(changed.body).toEqual({ message: 'Password updated successfully' })

    const user = await testPrisma.user.findUnique({ where: { id: session.user.id } })
    expect(user?.mustChangePassword).toBe(false)

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: PASSWORD })
    expect(oldLogin.status).toBe(401)

    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: 'newpassword123' })
    expect(newLogin.status).toBe(200)

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: session.refreshToken })
    expect(refresh.status).toBe(401)

    const audit = await testPrisma.auditLog.findFirst({ where: { action: 'auth.password_changed' } })
    expect(audit).toMatchObject({ actorUserId: session.user.id, targetId: session.user.id })
  })

  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/auth/change-password')
      .send({ currentPassword: PASSWORD, newPassword: 'newpassword123' })
    expect(res.status).toBe(401)
  })
})

describe('password reset', () => {
  it('returns a generic response from forgot-password without creating tokens', async () => {
    await signup()

    const existing = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'ada@example.com' })
    expect(existing.status).toBe(200)
    expect(existing.body.message).toContain('If an account exists')

    const missing = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@example.com' })
    expect(missing.status).toBe(200)
    expect(missing.body.message).toBe(existing.body.message)

    expect(await testPrisma.passwordResetToken.count()).toBe(0)
  })

  it('resets the password with a valid single-use token', async () => {
    const session = await signup()
    const rawToken = 'reset-token-value'
    await testPrisma.passwordResetToken.create({
      data: {
        userId: session.user.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + 60_000),
      },
    })

    const reset = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, password: 'brandnewpass' })
    expect(reset.status).toBe(200)

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: PASSWORD })
    expect(oldLogin.status).toBe(401)

    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: 'brandnewpass' })
    expect(newLogin.status).toBe(200)

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: session.refreshToken })
    expect(refresh.status).toBe(401)

    const reuse = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, password: 'anotherpass123' })
    expect(reuse.status).toBe(400)
    expect(reuse.body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN')

    const audit = await testPrisma.auditLog.findFirst({ where: { action: 'auth.password_reset' } })
    expect(audit).toMatchObject({ targetId: session.user.id })
  })

  it('rejects expired and unknown reset tokens', async () => {
    const session = await signup()
    await testPrisma.passwordResetToken.create({
      data: {
        userId: session.user.id,
        tokenHash: hashToken('expired-token'),
        expiresAt: new Date(Date.now() - 60_000),
      },
    })

    const expired = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: 'expired-token', password: 'brandnewpass' })
    expect(expired.status).toBe(400)
    expect(expired.body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN')

    const unknown = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: 'unknown-token', password: 'brandnewpass' })
    expect(unknown.status).toBe(400)
    expect(unknown.body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN')
  })
})

describe('app-wide error handling', () => {
  it('keeps the health endpoint', async () => {
    const res = await request(app).get('/api/health')
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ok')
  })

  it('returns a JSON error envelope for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist')
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } })
  })

  it('returns INVALID_JSON for malformed JSON bodies', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_JSON')
  })

  it('hashes reset tokens with sha256', () => {
    expect(hashToken('abc')).toBe(crypto.createHash('sha256').update('abc').digest('hex'))
  })
})
