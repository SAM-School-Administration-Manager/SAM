import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import {
  clearCapturedProviderMessages,
  getCapturedProviderMessages,
} from '../src/lib/providers/index.js'
import { processOutboxBatch } from '../src/workers/outbox.js'
import { testPrisma } from './db.js'

type AdminSession = {
  user: { id: string; email: string }
  activeSchool: { id: string; slug: string }
  accessToken: string
  refreshToken: string
}

async function createAdmin(email = 'admin@example.com', schoolName = 'Oak Ridge School') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: 'password123',
    schoolName,
  })
  expect(res.status).toBe(201)
  return res.body as AdminSession
}

async function addVerifiedChannel(
  userId: string,
  schoolId: string,
  type: 'EMAIL' | 'SMS' | 'WHATSAPP',
  value: string,
  relationship = 'SELF',
) {
  const channel = await testPrisma.announcementChannel.create({
    data: { schoolId, type, value, verifiedAt: new Date() },
  })
  const link = await testPrisma.channelLink.create({
    data: {
      channelId: channel.id,
      userId,
      relationship,
      verifiedAt: new Date(),
    },
  })
  return { channel, link }
}

async function createStudentUser(
  admin: AdminSession,
  options: { admissionNo: string; name: string; verifiedChannel?: boolean },
) {
  const password = 'StudentPass123!'
  const user = await testPrisma.user.create({
    data: {
      username: options.admissionNo.toLowerCase(),
      name: options.name,
      passwordHash: await hashPassword(password),
    },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STUDENT' },
  })
  await testPrisma.studentProfile.create({
    data: {
      schoolId: admin.activeSchool.id,
      userId: user.id,
      admissionNo: options.admissionNo,
      phone: '+2348012345678',
    },
  })
  let channel: Awaited<ReturnType<typeof addVerifiedChannel>>['channel'] | null = null
  if (options.verifiedChannel !== false) {
    channel = (
      await addVerifiedChannel(
        user.id,
        admin.activeSchool.id,
        'EMAIL',
        `${options.admissionNo.toLowerCase()}@example.com`,
      )
    ).channel
  }
  const login = await request(app).post('/api/auth/student-login').send({
    schoolSlug: admin.activeSchool.slug,
    admissionNumber: options.admissionNo,
    password,
  })
  expect(login.status).toBe(200)
  return {
    userId: user.id,
    token: login.body.accessToken as string,
    channel,
  }
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

beforeEach(() => {
  clearCapturedProviderMessages()
})

describe('channel removal and guardian relationships', () => {
  it('prevents students from removing their last verified channel, but allows removing extras', async () => {
    const admin = await createAdmin()
    const student = await createStudentUser(admin, {
      admissionNo: 'ADM501',
      name: 'Ada Obi',
    })
    const initialChannel = student.channel!
    const studentAuth = auth(student.token)

    const blocked = await request(app)
      .delete(`/api/channels/${initialChannel.id}`)
      .set(studentAuth)
    expect(blocked.status).toBe(403)
    expect(blocked.body.error.code).toBe('LAST_VERIFIED_CHANNEL')
    expect(await testPrisma.channelLink.count({ where: { userId: student.userId } })).toBe(1)

    const added = await request(app)
      .post('/api/channels')
      .set(studentAuth)
      .send({ type: 'SMS', value: '08012345678' })
    expect(added.status).toBe(201)
    expect(added.body.devOtp).toMatch(/^\d{6}$/)
    const smsChannelId = added.body.channel.id as string

    const verified = await request(app)
      .post(`/api/channels/${smsChannelId}/verify`)
      .set(studentAuth)
      .send({ otp: added.body.devOtp })
    expect(verified.status).toBe(200)
    expect(verified.body.verified).toBe(true)

    const removed = await request(app)
      .delete(`/api/channels/${initialChannel.id}`)
      .set(studentAuth)
    expect(removed.status).toBe(200)
    expect(removed.body).toEqual({ message: 'Channel removed' })
    expect(
      await testPrisma.announcementChannel.findUnique({ where: { id: initialChannel.id } }),
    ).toBeNull()
    expect(
      await testPrisma.auditLog.findFirst({ where: { action: 'channel.removed' } }),
    ).toMatchObject({
      schoolId: admin.activeSchool.id,
      actorUserId: student.userId,
      targetId: initialChannel.id,
      metadata: { type: 'EMAIL' },
    })

    const lastBlocked = await request(app)
      .delete(`/api/channels/${smsChannelId}`)
      .set(studentAuth)
    expect(lastBlocked.status).toBe(403)
    expect(lastBlocked.body.error.code).toBe('LAST_VERIFIED_CHANNEL')

    // Unverified extras can still be removed.
    const unverified = await request(app)
      .post('/api/channels')
      .set(studentAuth)
      .send({ type: 'WHATSAPP', value: '+2348099990000' })
    expect(unverified.status).toBe(201)
    const removeUnverified = await request(app)
      .delete(`/api/channels/${unverified.body.channel.id}`)
      .set(studentAuth)
    expect(removeUnverified.status).toBe(200)
    expect(
      await testPrisma.announcementChannel.findUnique({
        where: { id: unverified.body.channel.id },
      }),
    ).toBeNull()
  })

  it('allows staff to remove their last verified channel and persists guardian relationships', async () => {
    const admin = await createAdmin()
    const passwordHash = await hashPassword('password123')
    const staffUser = await testPrisma.user.create({
      data: { email: 'teacher@example.com', name: 'Teacher One', passwordHash },
    })
    await testPrisma.membership.create({
      data: { userId: staffUser.id, schoolId: admin.activeSchool.id, role: 'STAFF' },
    })
    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'teacher@example.com', password: 'password123' })
    expect(staffLogin.status).toBe(200)
    const staffChannel = await addVerifiedChannel(
      staffUser.id,
      admin.activeSchool.id,
      'EMAIL',
      'teacher@example.com',
    )
    const staffRemove = await request(app)
      .delete(`/api/channels/${staffChannel.channel.id}`)
      .set(auth(staffLogin.body.accessToken))
    expect(staffRemove.status).toBe(200)
    expect(
      await testPrisma.channelLink.count({ where: { userId: staffUser.id } }),
    ).toBe(0)

    const first = await createStudentUser(admin, { admissionNo: 'ADM511', name: 'Ada Obi' })
    const second = await createStudentUser(admin, { admissionNo: 'ADM512', name: 'Tunde Ade' })

    const guardian = await request(app)
      .post('/api/channels')
      .set(auth(first.token))
      .send({
        type: 'WHATSAPP',
        value: '08077778888',
        relationship: 'GUARDIAN',
      })
    expect(guardian.status).toBe(201)
    expect(guardian.body.channel).toMatchObject({
      relationship: 'GUARDIAN',
      verified: false,
    })
    const guardianChannelId = guardian.body.channel.id as string

    // A second ward can link to the same guardian channel value (many-to-many).
    const guardianForSecond = await request(app)
      .post('/api/channels')
      .set(auth(second.token))
      .send({
        type: 'WHATSAPP',
        value: '08077778888',
        relationship: 'GUARDIAN',
      })
    expect(guardianForSecond.status).toBe(201)
    expect(guardianForSecond.body.channel.id).toBe(guardianChannelId)

    const links = await testPrisma.channelLink.findMany({
      where: { channelId: guardianChannelId },
      orderBy: { userId: 'asc' },
    })
    expect(links).toHaveLength(2)
    expect(links.map((link) => link.userId).sort()).toEqual(
      [first.userId, second.userId].sort(),
    )
    expect(links.every((link) => link.relationship === 'GUARDIAN')).toBe(true)

    const listFirst = await request(app).get('/api/channels').set(auth(first.token))
    expect(listFirst.status).toBe(200)
    expect(listFirst.body.channels).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: guardianChannelId,
          type: 'WHATSAPP',
          value: '+2348077778888',
          relationship: 'GUARDIAN',
        }),
      ]),
    )

    // Removing one ward's link should not delete the shared channel while another link remains.
    const removedFirst = await request(app)
      .delete(`/api/channels/${guardianChannelId}`)
      .set(auth(first.token))
    expect(removedFirst.status).toBe(200)
    expect(
      await testPrisma.announcementChannel.findUnique({ where: { id: guardianChannelId } }),
    ).not.toBeNull()
    expect(
      await testPrisma.channelLink.count({ where: { channelId: guardianChannelId } }),
    ).toBe(1)
  })
})

describe('forgot and reset password through verified channels', () => {
  it('queues reset messages to verified channels, resets the password once and revokes sessions', async () => {
    const admin = await createAdmin()
    const adminChannel = await addVerifiedChannel(
      admin.user.id,
      admin.activeSchool.id,
      'EMAIL',
      'admin@example.com',
    )

    const forgot = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'admin@example.com', schoolSlug: admin.activeSchool.slug })
    expect(forgot.status).toBe(200)
    expect(forgot.body.message).toBe(
      'If an account exists, password reset instructions will be sent.',
    )

    const tokens = await testPrisma.passwordResetToken.findMany({
      where: { userId: admin.user.id },
    })
    expect(tokens).toHaveLength(1)
    expect(tokens[0]).toMatchObject({
      userId: admin.user.id,
      schoolId: admin.activeSchool.id,
      channelId: adminChannel.channel.id,
      usedAt: null,
    })

    const outbox = await testPrisma.outboxMessage.findMany({
      where: { schoolId: admin.activeSchool.id, kind: 'PASSWORD_RESET' },
    })
    expect(outbox).toHaveLength(1)
    expect(outbox[0]).toMatchObject({
      recipientUserId: admin.user.id,
      channelId: adminChannel.channel.id,
      provider: 'EMAIL',
      recipient: 'admin@example.com',
      status: 'QUEUED',
    })
    expect(outbox[0]!.subject).toContain('Reset your')
    expect(outbox[0]!.body).toContain('/reset-password?token=')

    const auditRequest = await testPrisma.auditLog.findFirst({
      where: { action: 'auth.password_reset_requested' },
    })
    expect(auditRequest).toMatchObject({
      schoolId: admin.activeSchool.id,
      actorUserId: admin.user.id,
      targetId: admin.user.id,
      metadata: { channelCount: 1 },
    })

    const processed = await processOutboxBatch({ schoolId: admin.activeSchool.id })
    expect(processed.sent).toBe(1)
    const captured = getCapturedProviderMessages()
    expect(captured).toHaveLength(1)
    expect(captured[0]!.body).toContain('/reset-password?token=')

    const match = captured[0]!.body.match(/\/reset-password\?token=([^&\s]+)/)
    expect(match).toBeTruthy()
    const rawToken = decodeURIComponent(match![1]!)

    const newPassword = 'NewStrongPass123!'
    const reset = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, password: newPassword })
    expect(reset.status).toBe(200)
    expect(reset.body).toEqual({ message: 'Password reset successfully' })

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'password123' })
    expect(oldLogin.status).toBe(401)

    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: newPassword })
    expect(newLogin.status).toBe(200)
    expect(newLogin.body.user.mustChangePassword).toBe(false)

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: admin.refreshToken })
    expect(refresh.status).toBe(401)

    const reuse = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, password: 'AnotherPass123!' })
    expect(reuse.status).toBe(400)
    expect(reuse.body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN')

    const auditReset = await testPrisma.auditLog.findFirst({
      where: { action: 'auth.password_reset' },
    })
    expect(auditReset).toMatchObject({
      schoolId: admin.activeSchool.id,
      actorUserId: admin.user.id,
      targetId: admin.user.id,
    })
  })

  it('resolves students by admission number and notifies all verified channels', async () => {
    const admin = await createAdmin()
    const student = await createStudentUser(admin, {
      admissionNo: 'ADM601',
      name: 'Ada Obi',
    })
    await addVerifiedChannel(
      student.userId,
      admin.activeSchool.id,
      'SMS',
      '+2348011112222',
    )

    const forgot = await request(app).post('/api/auth/forgot-password').send({
      identifier: 'adm601',
      schoolSlug: admin.activeSchool.slug,
    })
    expect(forgot.status).toBe(200)
    expect(forgot.body.message).toBe(
      'If an account exists, password reset instructions will be sent.',
    )

    const tokens = await testPrisma.passwordResetToken.findMany({
      where: { userId: student.userId },
    })
    expect(tokens).toHaveLength(1)
    expect(tokens[0]!.schoolId).toBe(admin.activeSchool.id)

    const outbox = await testPrisma.outboxMessage.findMany({
      where: { recipientUserId: student.userId, kind: 'PASSWORD_RESET' },
      orderBy: { provider: 'asc' },
    })
    expect(outbox).toHaveLength(2)
    expect(outbox.map((row) => row.provider).sort()).toEqual(['EMAIL', 'SMS'])
    expect(outbox.every((row) => row.body.includes('/reset-password?token='))).toBe(true)

    const processed = await processOutboxBatch({ schoolId: admin.activeSchool.id })
    expect(processed.sent).toBe(2)
    const captured = getCapturedProviderMessages()
    expect(captured).toHaveLength(2)
  })

  it('returns generic responses without tokens or outbox when no verified channel exists and validates input', async () => {
    const admin = await createAdmin()
    const student = await createStudentUser(admin, {
      admissionNo: 'ADM602',
      name: 'Tunde Ade',
      verifiedChannel: false,
    })
    // createStudentUser logs in; without a verified channel the student login token is gated,
    // so create a fresh unverified user directly for this check.
    expect(student.token).toBeTruthy()

    const forgotNoChannel = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'admin@example.com' })
    expect(forgotNoChannel.status).toBe(200)
    expect(await testPrisma.passwordResetToken.count()).toBe(0)
    expect(await testPrisma.outboxMessage.count()).toBe(0)

    const forgotStudentNoChannel = await request(app)
      .post('/api/auth/forgot-password')
      .send({ identifier: 'ADM602', schoolSlug: admin.activeSchool.slug })
    expect(forgotStudentNoChannel.status).toBe(200)
    expect(await testPrisma.passwordResetToken.count()).toBe(0)

    const unknown = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@example.com' })
    expect(unknown.status).toBe(200)
    expect(unknown.body.message).toBe(
      'If an account exists, password reset instructions will be sent.',
    )

    const invalid = await request(app).post('/api/auth/forgot-password').send({})
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')

    const expiredToken = 'expired-reset-token'
    await testPrisma.passwordResetToken.create({
      data: {
        userId: admin.user.id,
        tokenHash: (await import('../src/lib/tokens.js')).hashToken(expiredToken),
        expiresAt: new Date(Date.now() - 60_000),
        schoolId: admin.activeSchool.id,
      },
    })
    const expired = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: expiredToken, password: 'NewPassword123!' })
    expect(expired.status).toBe(400)
    expect(expired.body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN')
  })
})
