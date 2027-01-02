import { createHash } from 'node:crypto'
import ExcelJS from 'exceljs'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { hashPassword } from '../src/lib/password.js'
import { resetRateLimits } from '../src/middleware/rateLimit.js'
import { PUBLIC_FEE_REQUEST_MESSAGE } from '../src/modules/fees/fees.service.js'
import { schoolShortCode } from '../src/modules/fees/fees.shared.js'
import { grantTestModules, testPrisma, type PaidTestModule } from './db.js'

type AdminSession = {
  user: { id: string; email: string }
  activeSchool: { id: string; slug: string; name: string }
  accessToken: string
}

const PASSWORD = 'password123'
const STUDENT_PASSWORD = 'StudentPass123!'
const originalRateLimit = env.RATE_LIMIT_ENABLED

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

function base(admin: AdminSession) {
  return `/api/schools/${admin.activeSchool.id}`
}

function binaryParser(
  res: NodeJS.ReadableStream,
  callback: (err: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = []
  res.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
  res.on('end', () => callback(null, Buffer.concat(chunks)))
}

function sha512(value: string) {
  return createHash('sha512').update(value).digest('hex')
}

async function createAdmin(
  email = 'admin@example.com',
  schoolName = 'Oak Ridge School',
  modules: PaidTestModule[] = ['sessionsFees'],
) {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: PASSWORD,
    schoolName,
  })
  expect(res.status).toBe(201)
  const admin = res.body as AdminSession
  if (modules.length > 0) {
    await grantTestModules(admin.activeSchool.id, modules)
  }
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

async function createSession(
  admin: AdminSession,
  options: { name?: string; type?: 'MAIN' | 'LESSON'; feesEnabled?: boolean } = {},
) {
  const res = await request(app)
    .post(`${base(admin)}/academic/sessions`)
    .set(auth(admin.accessToken))
    .send({
      name: options.name ?? '2026/2027',
      type: options.type ?? 'MAIN',
      feesEnabled: options.feesEnabled ?? true,
    })
  expect(res.status).toBe(201)
  return res.body as {
    id: string
    name: string
    type: 'MAIN' | 'LESSON'
    feesEnabled: boolean
  }
}

async function createTerm(
  admin: AdminSession,
  sessionId: string,
  name = 'First Term',
  isCurrent = true,
) {
  const res = await request(app)
    .post(`${base(admin)}/academic/terms`)
    .set(auth(admin.accessToken))
    .send({ sessionId, name, isCurrent })
  expect(res.status).toBe(201)
  return res.body as { id: string; name: string; sessionId: string }
}

async function createClass(
  admin: AdminSession,
  sessionId: string,
  level = 'JSS 1',
  arm = 'A',
) {
  const res = await request(app)
    .post(`${base(admin)}/academic/classes`)
    .set(auth(admin.accessToken))
    .send({ sessionId, level, arm })
  expect(res.status).toBe(201)
  return res.body as { id: string; level: string; arm: string; sessionId: string }
}

async function addStaff(admin: AdminSession, email = 'teacher@example.com') {
  const passwordHash = await hashPassword(PASSWORD)
  const user = await testPrisma.user.create({
    data: { email, name: 'Teacher One', passwordHash },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STAFF' },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: PASSWORD })
  expect(login.status).toBe(200)
  return { userId: user.id, token: login.body.accessToken as string }
}

let studentCounter = 0

async function addStudent(
  admin: AdminSession,
  options: { admissionNo: string; name: string; classArmId: string },
) {
  studentCounter += 1
  const passwordHash = await hashPassword(STUDENT_PASSWORD)
  const email = `${options.admissionNo.toLowerCase()}@students.example.com`
  const phone = `+2348010${String(studentCounter).padStart(6, '0')}`
  const user = await testPrisma.user.create({
    data: {
      username: options.admissionNo.toLowerCase(),
      email,
      phone,
      name: options.name,
      passwordHash,
    },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STUDENT' },
  })
  const classArm = await testPrisma.classArm.findUniqueOrThrow({
    where: { id: options.classArmId },
  })
  const profile = await testPrisma.studentProfile.create({
    data: {
      schoolId: admin.activeSchool.id,
      userId: user.id,
      admissionNo: options.admissionNo,
      phone,
      enrollments: {
        create: {
          schoolId: admin.activeSchool.id,
          sessionId: classArm.sessionId,
          classArmId: options.classArmId,
        },
      },
    },
  })
  const channel = await testPrisma.announcementChannel.create({
    data: {
      schoolId: admin.activeSchool.id,
      type: 'SMS',
      value: phone,
      verifiedAt: new Date(),
    },
  })
  await testPrisma.channelLink.create({
    data: {
      channelId: channel.id,
      userId: user.id,
      relationship: 'SELF',
      verifiedAt: new Date(),
    },
  })
  const login = await request(app).post('/api/auth/student-login').send({
    schoolSlug: admin.activeSchool.slug,
    admissionNumber: options.admissionNo,
    password: STUDENT_PASSWORD,
  })
  expect(login.status).toBe(200)
  return {
    userId: user.id,
    profileId: profile.id,
    token: login.body.accessToken as string,
    email,
    phone,
  }
}

async function createSchedule(
  admin: AdminSession,
  input: { termId: string; classArmId: string; amount: number },
) {
  const res = await request(app)
    .post(`${base(admin)}/fees/schedules`)
    .set(auth(admin.accessToken))
    .send(input)
  expect(res.status).toBe(201)
  return res.body.schedule as {
    id: string
    termId: string
    classArmId: string
    amount: number
    status: 'DRAFT' | 'PUBLISHED'
  }
}

async function publishTerm(admin: AdminSession, termId: string) {
  const res = await request(app)
    .post(`${base(admin)}/fees/terms/${termId}/publish`)
    .set(auth(admin.accessToken))
  expect(res.status).toBe(200)
  return res.body as { publishedCount: number; schedules: Array<{ id: string; status: string }> }
}

async function requestRrr(admin: AdminSession, studentId: string, termId: string) {
  const res = await request(app)
    .post(`${base(admin)}/fees/student-fees/${studentId}/terms/${termId}/rrr`)
    .set(auth(admin.accessToken))
  expect(res.status).toBe(200)
  return res.body as {
    reused: boolean
    rrr: {
      id: string
      rrr: string
      orderId: string
      amount: number
      status: string
      provider: string
      slipToken: string
      slipPath: string
      slipUrl: string
      expiresAt: string
    }
    termFee: {
      id: string
      amount: number
      paid: number
      outstanding: number
      status: string
    }
  }
}

async function setupFees(
  options: {
    amount?: number
    publish?: boolean
    withStudent?: boolean
    admissionNo?: string
  } = {},
) {
  const admin = await createAdmin()
  const session = await createSession(admin)
  const term = await createTerm(admin, session.id)
  const classArm = await createClass(admin, session.id)
  const student = options.withStudent === false
    ? null
    : await addStudent(admin, {
        admissionNo: options.admissionNo ?? 'ADM101',
        name: 'Ada Student',
        classArmId: classArm.id,
      })
  const schedule = await createSchedule(admin, {
    termId: term.id,
    classArmId: classArm.id,
    amount: options.amount ?? 20000,
  })
  if (options.publish !== false) {
    await publishTerm(admin, term.id)
  }
  return { admin, session, term, classArm, student, schedule }
}

beforeEach(() => {
  studentCounter = 0
})

afterEach(() => {
  env.RATE_LIMIT_ENABLED = originalRateLimit
  resetRateLimits()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Sessions & School Fees — fee schedules and publish locking', () => {
  it('manages draft schedules, publishes a term, locks published schedules and audits changes', async () => {
    const admin = await createAdmin()
    const session = await createSession(admin)
    const term = await createTerm(admin, session.id)
    const emptyTerm = await createTerm(admin, session.id, 'Second Term', false)
    const classA = await createClass(admin, session.id, 'JSS 1', 'A')
    const classB = await createClass(admin, session.id, 'JSS 1', 'B')

    const fractional = await request(app)
      .post(`${base(admin)}/fees/schedules`)
      .set(auth(admin.accessToken))
      .send({ termId: term.id, classArmId: classA.id, amount: 100.5 })
    expect(fractional.status).toBe(400)
    expect(fractional.body.error.code).toBe('VALIDATION_ERROR')

    const zero = await request(app)
      .post(`${base(admin)}/fees/schedules`)
      .set(auth(admin.accessToken))
      .send({ termId: term.id, classArmId: classA.id, amount: 0 })
    expect(zero.status).toBe(400)

    const created = await request(app)
      .post(`${base(admin)}/fees/schedules`)
      .set(auth(admin.accessToken))
      .send({ termId: term.id, classArmId: classA.id, amount: 20000 })
    expect(created.status).toBe(201)
    expect(created.body.schedule).toMatchObject({
      termId: term.id,
      classArmId: classA.id,
      amount: 20000,
      status: 'DRAFT',
      classLabel: 'JSS 1 A',
    })
    const scheduleAId = created.body.schedule.id as string

    const duplicate = await request(app)
      .post(`${base(admin)}/fees/schedules`)
      .set(auth(admin.accessToken))
      .send({ termId: term.id, classArmId: classA.id, amount: 21000 })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('FEE_SCHEDULE_EXISTS')

    // Class and term must belong to the same session.
    const otherSession = await createSession(admin, { name: '2025/2026' })
    const classOtherSession = await createClass(admin, otherSession.id, 'SSS 1', 'A')
    const mismatch = await request(app)
      .post(`${base(admin)}/fees/schedules`)
      .set(auth(admin.accessToken))
      .send({ termId: term.id, classArmId: classOtherSession.id, amount: 1000 })
    expect(mismatch.status).toBe(400)
    expect(mismatch.body.error.code).toBe('VALIDATION_ERROR')

    const disabledSession = await createSession(admin, {
      name: '2024/2025',
      feesEnabled: false,
    })
    const disabledTerm = await createTerm(admin, disabledSession.id)
    const disabledClass = await createClass(admin, disabledSession.id)
    const disabledSchedule = await request(app)
      .post(`${base(admin)}/fees/schedules`)
      .set(auth(admin.accessToken))
      .send({ termId: disabledTerm.id, classArmId: disabledClass.id, amount: 1000 })
    expect(disabledSchedule.status).toBe(409)
    expect(disabledSchedule.body.error.code).toBe('FEES_DISABLED_FOR_SESSION')
    const disabledPublish = await request(app)
      .post(`${base(admin)}/fees/terms/${disabledTerm.id}/publish`)
      .set(auth(admin.accessToken))
    expect(disabledPublish.status).toBe(409)
    expect(disabledPublish.body.error.code).toBe('FEES_DISABLED_FOR_SESSION')

    const emptyPatch = await request(app)
      .patch(`${base(admin)}/fees/schedules/${scheduleAId}`)
      .set(auth(admin.accessToken))
      .send({})
    expect(emptyPatch.status).toBe(400)

    const updated = await request(app)
      .patch(`${base(admin)}/fees/schedules/${scheduleAId}`)
      .set(auth(admin.accessToken))
      .send({ amount: 22000 })
    expect(updated.status).toBe(200)
    expect(updated.body.schedule.amount).toBe(22000)

    const extraSchedule = await request(app)
      .post(`${base(admin)}/fees/schedules`)
      .set(auth(admin.accessToken))
      .send({ termId: term.id, classArmId: classB.id, amount: 15000 })
    expect(extraSchedule.status).toBe(201)
    const scheduleBId = extraSchedule.body.schedule.id as string
    const removed = await request(app)
      .delete(`${base(admin)}/fees/schedules/${scheduleBId}`)
      .set(auth(admin.accessToken))
    expect(removed.status).toBe(204)
    expect(await testPrisma.termFeeSchedule.findUnique({ where: { id: scheduleBId } })).toBeNull()

    await createSchedule(admin, { termId: term.id, classArmId: classB.id, amount: 18000 })
    const listed = await request(app)
      .get(`${base(admin)}/fees/schedules`)
      .query({ termId: term.id })
      .set(auth(admin.accessToken))
    expect(listed.status).toBe(200)
    expect(listed.body.schedules).toHaveLength(2)
    const filtered = await request(app)
      .get(`${base(admin)}/fees/schedules`)
      .query({ sessionId: session.id, classArmId: classB.id, status: 'DRAFT' })
      .set(auth(admin.accessToken))
    expect(filtered.status).toBe(200)
    expect(filtered.body.schedules).toHaveLength(1)
    expect(filtered.body.schedules[0].classArmId).toBe(classB.id)

    const noSchedules = await request(app)
      .post(`${base(admin)}/fees/terms/${emptyTerm.id}/publish`)
      .set(auth(admin.accessToken))
    expect(noSchedules.status).toBe(400)
    expect(noSchedules.body.error.code).toBe('NO_FEE_SCHEDULES')

    const published = await publishTerm(admin, term.id)
    expect(published.publishedCount).toBe(2)
    expect(published.schedules.every((schedule) => schedule.status === 'PUBLISHED')).toBe(true)
    const republished = await publishTerm(admin, term.id)
    expect(republished.publishedCount).toBe(0)

    const lockedUpdate = await request(app)
      .patch(`${base(admin)}/fees/schedules/${scheduleAId}`)
      .set(auth(admin.accessToken))
      .send({ amount: 23000 })
    expect(lockedUpdate.status).toBe(409)
    expect(lockedUpdate.body.error.code).toBe('FEE_SCHEDULE_LOCKED')

    const lockedDelete = await request(app)
      .delete(`${base(admin)}/fees/schedules/${scheduleAId}`)
      .set(auth(admin.accessToken))
    expect(lockedDelete.status).toBe(409)
    expect(lockedDelete.body.error.code).toBe('FEE_SCHEDULE_LOCKED')

    const classC = await createClass(admin, session.id, 'JSS 2', 'A')
    const lockedCreate = await request(app)
      .post(`${base(admin)}/fees/schedules`)
      .set(auth(admin.accessToken))
      .send({ termId: term.id, classArmId: classC.id, amount: 25000 })
    expect(lockedCreate.status).toBe(409)
    expect(lockedCreate.body.error.code).toBe('TERM_FEES_LOCKED')

    const staff = await addStaff(admin)
    const student = await addStudent(admin, {
      admissionNo: 'ADM201',
      name: 'Student One',
      classArmId: classA.id,
    })
    for (const sessionToken of [staff.token, student.token]) {
      expect(
        (
          await request(app)
            .get(`${base(admin)}/fees/schedules`)
            .set(auth(sessionToken))
        ).status,
      ).toBe(403)
      expect(
        (
          await request(app)
            .post(`${base(admin)}/fees/schedules`)
            .set(auth(sessionToken))
            .send({ termId: term.id, classArmId: classA.id, amount: 500 })
        ).status,
      ).toBe(403)
    }
    expect((await request(app).get(`${base(admin)}/fees/schedules`)).status).toBe(401)

    const otherAdmin = await createAdmin('other@example.com', 'Other School')
    const otherList = await request(app)
      .get(`${base(otherAdmin)}/fees/schedules`)
      .set(auth(otherAdmin.accessToken))
    expect(otherList.status).toBe(200)
    expect(otherList.body.schedules).toHaveLength(0)
    const crossPatch = await request(app)
      .patch(`${base(otherAdmin)}/fees/schedules/${scheduleAId}`)
      .set(auth(otherAdmin.accessToken))
      .send({ amount: 500 })
    expect(crossPatch.status).toBe(404)
    expect(crossPatch.body.error.code).toBe('FEE_SCHEDULE_NOT_FOUND')
    const directCross = await request(app)
      .get(`${base(admin)}/fees/schedules`)
      .set(auth(otherAdmin.accessToken))
    expect(directCross.status).toBe(403)

    const actions = await testPrisma.auditLog.findMany({
      where: { schoolId: admin.activeSchool.id },
      select: { action: true },
    })
    expect(actions.map((entry) => entry.action)).toEqual(
      expect.arrayContaining([
        'fee_schedule.created',
        'fee_schedule.updated',
        'fee_schedule.deleted',
        'fee_schedules.published',
      ]),
    )
    const updateAudit = await testPrisma.auditLog.findFirstOrThrow({
      where: { schoolId: admin.activeSchool.id, action: 'fee_schedule.updated' },
    })
    expect(updateAudit.metadata).toMatchObject({ beforeAmount: 20000, afterAmount: 22000 })
  })
})

describe('Sessions & School Fees — platform corrections and Remita settings', () => {
  it('lets platform admins list and override published schedules with an audited reason, replacing active RRRs', async () => {
    const { admin, term, classArm, student, schedule } = await setupFees({ amount: 20000 })
    const platform = await createPlatformAdmin()

    const platformList = await request(app)
      .get(`/api/platform/schools/${admin.activeSchool.id}/fees/schedules`)
      .query({ termId: term.id })
      .set(auth(platform.token))
    expect(platformList.status).toBe(200)
    expect(platformList.body.schedules).toHaveLength(1)
    expect(platformList.body.schedules[0]).toMatchObject({
      id: schedule.id,
      amount: 20000,
      status: 'PUBLISHED',
    })

    const original = await requestRrr(admin, student!.profileId, term.id)

    const missingReason = await request(app)
      .post(
        `/api/platform/schools/${admin.activeSchool.id}/fees/schedules/${schedule.id}/override`,
      )
      .set(auth(platform.token))
      .send({ amount: 25000 })
    expect(missingReason.status).toBe(400)

    const forbidden = await request(app)
      .post(
        `/api/platform/schools/${admin.activeSchool.id}/fees/schedules/${schedule.id}/override`,
      )
      .set(auth(admin.accessToken))
      .send({ amount: 25000, reason: 'Self correction' })
    expect(forbidden.status).toBe(403)

    const override = await request(app)
      .post(
        `/api/platform/schools/${admin.activeSchool.id}/fees/schedules/${schedule.id}/override`,
      )
      .set(auth(platform.token))
      .send({ amount: 25000, reason: 'Approved board correction' })
    expect(override.status).toBe(200)
    expect(override.body.schedule).toMatchObject({ amount: 25000, status: 'PUBLISHED' })

    const termFee = await testPrisma.studentTermFee.findFirstOrThrow({
      where: { schoolId: admin.activeSchool.id, studentId: student!.profileId },
    })
    expect(termFee.amount).toBe(25000)
    const oldRrr = await testPrisma.feeRrr.findUniqueOrThrow({
      where: { id: original.rrr.id },
    })
    expect(oldRrr.status).toBe('REPLACED')

    const audit = await testPrisma.auditLog.findFirstOrThrow({
      where: { schoolId: admin.activeSchool.id, action: 'fee_schedule.platform_overridden' },
    })
    expect(audit.actorUserId).toBe(platform.id)
    expect(audit.metadata).toMatchObject({
      beforeAmount: 20000,
      afterAmount: 25000,
      reason: 'Approved board correction',
      updatedStudentTermFees: 1,
      replacedRrrs: 1,
    })

    const replacement = await requestRrr(admin, student!.profileId, term.id)
    expect(replacement.reused).toBe(false)
    expect(replacement.rrr.rrr).not.toBe(original.rrr.rrr)
    expect(replacement.rrr.amount).toBe(25000)
    expect(replacement.termFee.amount).toBe(25000)

    const paid = await request(app)
      .post(`${base(admin)}/fees/rrrs/${replacement.rrr.id}/mock-pay`)
      .set(auth(admin.accessToken))
    expect(paid.status).toBe(200)
    expect(paid.body.payment.amount).toBe(25000)

    const afterPayment = await request(app)
      .post(
        `/api/platform/schools/${admin.activeSchool.id}/fees/schedules/${schedule.id}/override`,
      )
      .set(auth(platform.token))
      .send({ amount: 30000, reason: 'Too late' })
    expect(afterPayment.status).toBe(409)
    expect(afterPayment.body.error.code).toBe('FEE_SCHEDULE_HAS_PAYMENTS')
  })

  it('stores Remita credentials encrypted and restricts settings to school admins', async () => {
    const admin = await createAdmin()
    const staff = await addStaff(admin)
    const session = await createSession(admin)
    const classArm = await createClass(admin, session.id)
    const student = await addStudent(admin, {
      admissionNo: 'ADM301',
      name: 'Settings Student',
      classArmId: classArm.id,
    })

    const initial = await request(app)
      .get(`${base(admin)}/fees/settings/remita`)
      .set(auth(admin.accessToken))
    expect(initial.status).toBe(200)
    expect(initial.body).toEqual({ mode: 'MOCK', configured: false, updatedAt: null })

    const mock = await request(app)
      .put(`${base(admin)}/fees/settings/remita`)
      .set(auth(admin.accessToken))
      .send({ mode: 'MOCK' })
    expect(mock.status).toBe(200)
    expect(mock.body).toMatchObject({ mode: 'MOCK', configured: true })
    expect(mock.body.updatedAt).toEqual(expect.any(String))

    const incompleteLive = await request(app)
      .put(`${base(admin)}/fees/settings/remita`)
      .set(auth(admin.accessToken))
      .send({ mode: 'LIVE', merchantId: 'MER123' })
    expect(incompleteLive.status).toBe(400)
    expect(incompleteLive.body.error.code).toBe('VALIDATION_ERROR')
    expect(incompleteLive.body.error.details.map((item: { path: string }) => item.path)).toEqual(
      expect.arrayContaining(['serviceTypeId', 'apiKey']),
    )

    const live = await request(app)
      .put(`${base(admin)}/fees/settings/remita`)
      .set(auth(admin.accessToken))
      .send({
        mode: 'LIVE',
        merchantId: 'MER123',
        serviceTypeId: 'SVC456',
        apiKey: 'secret-api-key-value',
      })
    expect(live.status).toBe(200)
    expect(live.body).toMatchObject({ mode: 'LIVE', configured: true })
    expect(live.body).not.toHaveProperty('merchantId')
    expect(live.body).not.toHaveProperty('serviceTypeId')
    expect(live.body).not.toHaveProperty('apiKey')
    expect(JSON.stringify(live.body)).not.toContain('secret-api-key-value')

    const row = await testPrisma.remitaCredential.findUniqueOrThrow({
      where: { schoolId: admin.activeSchool.id },
    })
    expect(row.mode).toBe('LIVE')
    expect(row.encryptedPayload).not.toContain('MER123')
    expect(row.encryptedPayload).not.toContain('secret-api-key-value')

    const fetched = await request(app)
      .get(`${base(admin)}/fees/settings/remita`)
      .set(auth(admin.accessToken))
    expect(fetched.body).toMatchObject({ mode: 'LIVE', configured: true })
    expect(JSON.stringify(fetched.body)).not.toContain('MER123')

    const audit = await testPrisma.auditLog.findMany({
      where: { schoolId: admin.activeSchool.id, action: 'remita.settings_updated' },
      orderBy: { createdAt: 'asc' },
    })
    expect(audit).toHaveLength(2)
    expect(audit[1]!.metadata).toMatchObject({ mode: 'LIVE', configured: true })
    expect(JSON.stringify(audit.map((entry) => entry.metadata))).not.toContain('MER123')
    expect(JSON.stringify(audit.map((entry) => entry.metadata))).not.toContain(
      'secret-api-key-value',
    )

    const backToMock = await request(app)
      .put(`${base(admin)}/fees/settings/remita`)
      .set(auth(admin.accessToken))
      .send({ mode: 'MOCK' })
    expect(backToMock.status).toBe(200)
    expect(backToMock.body).toMatchObject({ mode: 'MOCK', configured: true })

    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/settings/remita`)
          .set(auth(staff.token))
      ).status,
    ).toBe(403)
    expect(
      (
        await request(app)
          .put(`${base(admin)}/fees/settings/remita`)
          .set(auth(staff.token))
          .send({ mode: 'MOCK' })
      ).status,
    ).toBe(403)
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/settings/remita`)
          .set(auth(student.token))
      ).status,
    ).toBe(403)
    expect((await request(app).get(`${base(admin)}/fees/settings/remita`)).status).toBe(401)
  })

  it('creates live RRRs through Remita with the expected payload, hash and status sync', async () => {
    const { admin, term, student } = await setupFees({ amount: 20000, publish: false })
    const session = await testPrisma.academicSession.findFirstOrThrow({
      where: { schoolId: admin.activeSchool.id },
    })
    const classArm = await testPrisma.classArm.findFirstOrThrow({
      where: { schoolId: admin.activeSchool.id, sessionId: session.id },
    })
    await publishTerm(admin, term.id)

    const liveSettings = await request(app)
      .put(`${base(admin)}/fees/settings/remita`)
      .set(auth(admin.accessToken))
      .send({
        mode: 'LIVE',
        merchantId: 'MER123',
        serviceTypeId: 'SVC456',
        apiKey: 'live-api-key',
      })
    expect(liveSettings.status).toBe(200)

    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url)
      if (target.endsWith('/merchant/api/paymentinit')) {
        return {
          ok: true,
          text: async () => JSON.stringify({ RRR: '998877665544' }),
        } as Response
      }
      if (target.includes('/status.reg')) {
        return {
          ok: true,
          text: async () =>
            JSON.stringify({ status: '00', paymentDate: '2027-01-01T10:00:00.000Z' }),
        } as Response
      }
      throw new Error(`Unexpected Remita URL: ${target}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const created = await requestRrr(admin, student!.profileId, term.id)
    expect(created.rrr).toMatchObject({
      rrr: '998877665544',
      amount: 20000,
      provider: 'LIVE',
      status: 'ACTIVE',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [initUrl, initOptions] = fetchMock.mock.calls[0]!
    expect(String(initUrl)).toContain(
      '/remita/exapp/api/v1/send/api/echannelsvc/merchant/api/paymentinit',
    )
    const payload = JSON.parse(String(initOptions?.body)) as Record<string, unknown>
    expect(payload).toMatchObject({
      serviceTypeId: 'SVC456',
      amount: '20000',
      orderId: created.rrr.orderId,
      payerEmail: student!.email,
      payerPhone: student!.phone,
    })
    const expectedCreateHash = sha512('MER123SVC456' + created.rrr.orderId + '20000' + 'live-api-key')
    expect((initOptions?.headers as Record<string, string>).Authorization).toBe(
      `remitaConsumerKey=MER123,remitaConsumerToken=${expectedCreateHash}`,
    )
    expect(created.rrr.slipPath).toBe(`/fees/slip/${created.rrr.slipToken}`)

    const publicSlip = await request(app).get(
      `/api/public/fees/slips/${created.rrr.slipToken}`,
    )
    expect(publicSlip.status).toBe(200)
    expect(publicSlip.body).toMatchObject({
      rrr: '998877665544',
      provider: 'LIVE',
      mock: false,
      canMockPay: false,
      status: 'ACTIVE',
    })

    const adminMockPay = await request(app)
      .post(`${base(admin)}/fees/rrrs/${created.rrr.id}/mock-pay`)
      .set(auth(admin.accessToken))
    expect(adminMockPay.status).toBe(409)
    expect(adminMockPay.body.error.code).toBe('MOCK_PAYMENT_UNAVAILABLE')
    const publicMockPay = await request(app)
      .post(`/api/public/fees/slips/${created.rrr.slipToken}/mock-pay`)
      .send({})
    expect(publicMockPay.status).toBe(409)
    expect(publicMockPay.body.error.code).toBe('MOCK_PAYMENT_UNAVAILABLE')

    const synced = await request(app)
      .post(`${base(admin)}/fees/rrrs/${created.rrr.id}/sync`)
      .set(auth(admin.accessToken))
    expect(synced.status).toBe(200)
    expect(synced.body.synced).toBe(true)
    expect(synced.body.rrr.status).toBe('PAID')
    expect(synced.body.payment).toMatchObject({
      amount: 20000,
      status: 'SUCCESS',
      rrr: '998877665544',
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [statusUrl, statusOptions] = fetchMock.mock.calls[1]!
    const expectedStatusHash = sha512('998877665544' + 'live-api-key' + 'MER123')
    expect(String(statusUrl)).toContain(
      `/echannelsvc/MER123/998877665544/${expectedStatusHash}/status.reg`,
    )
    expect((statusOptions?.headers as Record<string, string>).Authorization).toBe(
      `remitaConsumerKey=MER123,remitaConsumerToken=${expectedStatusHash}`,
    )

    const audit = await testPrisma.auditLog.findFirst({
      where: { schoolId: admin.activeSchool.id, action: 'fee.payment_recorded' },
    })
    expect(audit?.metadata).toMatchObject({
      rrr: '998877665544',
      amount: 20000,
      provider: 'LIVE',
      source: 'status',
    })
  })
})

describe('Sessions & School Fees — lazy RRRs, slips and notifications', () => {
  it('lazily creates and reuses one active RRR per student and term, notifies email+SMS, and supports slips, cancel, replace and expiry', async () => {
    const { admin, term, student } = await setupFees({ amount: 12000 })

    const first = await requestRrr(admin, student!.profileId, term.id)
    expect(first.reused).toBe(false)
    expect(first.rrr).toMatchObject({
      amount: 12000,
      status: 'ACTIVE',
      provider: 'MOCK',
      slipPath: `/fees/slip/${first.rrr.slipToken}`,
    })
    expect(first.rrr.slipUrl).toBe(`${env.APP_URL}${first.rrr.slipPath}`)
    expect(first.termFee).toMatchObject({
      amount: 12000,
      paid: 0,
      outstanding: 12000,
      status: 'UNPAID',
    })
    const expiresInDays =
      (new Date(first.rrr.expiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000)
    expect(expiresInDays).toBeGreaterThan(89.9)
    expect(expiresInDays).toBeLessThanOrEqual(90.1)

    expect(
      await testPrisma.feeRrr.count({ where: { schoolId: admin.activeSchool.id } }),
    ).toBe(1)
    expect(
      await testPrisma.studentTermFee.count({ where: { schoolId: admin.activeSchool.id } }),
    ).toBe(1)

    const notification = await testPrisma.notification.findFirstOrThrow({
      where: {
        userId: student!.userId,
        schoolId: admin.activeSchool.id,
        type: 'FEE_PAYMENT',
      },
    })
    expect(notification.title).toContain(first.rrr.rrr)
    expect(notification.link).toBe('/student/fees')

    const outbox = await testPrisma.outboxMessage.findMany({
      where: {
        schoolId: admin.activeSchool.id,
        recipientUserId: student!.userId,
        kind: 'FEE_RRR',
      },
    })
    expect(outbox).toHaveLength(2)
    expect(outbox.map((message) => message.provider).sort()).toEqual(['EMAIL', 'SMS'])
    expect(outbox.find((message) => message.provider === 'EMAIL')).toMatchObject({
      recipient: student!.email,
      status: 'QUEUED',
    })
    expect(outbox.find((message) => message.provider === 'SMS')).toMatchObject({
      recipient: student!.phone,
      status: 'QUEUED',
    })
    for (const message of outbox) {
      expect(message.body).toContain(first.rrr.rrr)
      expect(message.body).toContain(first.rrr.slipPath)
      expect(message.payload).toMatchObject({
        rrrId: first.rrr.id,
        rrr: first.rrr.rrr,
        slipPath: first.rrr.slipPath,
      })
    }

    const second = await requestRrr(admin, student!.profileId, term.id)
    expect(second.reused).toBe(true)
    expect(second.rrr.id).toBe(first.rrr.id)
    expect(second.rrr.rrr).toBe(first.rrr.rrr)
    expect(await testPrisma.feeRrr.count()).toBe(1)
    expect(await testPrisma.outboxMessage.count({ where: { kind: 'FEE_RRR' } })).toBe(2)

    // Student-facing view and own RRR request reuse the same RRR.
    const myFees = await request(app)
      .get(`${base(admin)}/fees/me`)
      .set(auth(student!.token))
    expect(myFees.status).toBe(200)
    expect(myFees.body.student.admissionNo).toBe('ADM101')
    expect(myFees.body.termFees).toHaveLength(1)
    expect(myFees.body.termFees[0]).toMatchObject({
      id: first.termFee.id,
      amount: 12000,
      paid: 0,
      outstanding: 12000,
      status: 'UNPAID',
    })
    expect(myFees.body.termFees[0].rrr.rrr).toBe(first.rrr.rrr)
    expect(myFees.body.summary).toMatchObject({
      totalTerms: 1,
      paidTerms: 0,
      unpaidTerms: 1,
      totals: { billed: 12000, paid: 0, outstanding: 12000 },
    })
    const myRequest = await request(app)
      .post(`${base(admin)}/fees/me/terms/${term.id}/rrr`)
      .set(auth(student!.token))
    expect(myRequest.status).toBe(200)
    expect(myRequest.body.reused).toBe(true)
    expect(myRequest.body.rrr.id).toBe(first.rrr.id)

    // Public slip works without auth and exposes only the slip data.
    const slip = await request(app).get(`/api/public/fees/slips/${first.rrr.slipToken}`)
    expect(slip.status).toBe(200)
    expect(slip.body).toMatchObject({
      rrr: first.rrr.rrr,
      amount: 12000,
      status: 'ACTIVE',
      provider: 'MOCK',
      mock: true,
      canMockPay: true,
      school: { id: admin.activeSchool.id, name: admin.activeSchool.name },
      student: { fullName: 'Ada Student', admissionNo: 'ADM101' },
      session: { id: expect.any(String), name: '2026/2027', type: 'MAIN' },
      term: { id: term.id, name: 'First Term' },
      classArm: { label: 'JSS 1 A' },
      payment: null,
    })
    const missingSlip = await request(app).get('/api/public/fees/slips/not-a-real-token')
    expect(missingSlip.status).toBe(404)
    expect(missingSlip.body.error.code).toBe('FEE_SLIP_NOT_FOUND')

    // Mock status sync sees PENDING and records the check timestamp.
    const synced = await request(app)
      .post(`${base(admin)}/fees/rrrs/${first.rrr.id}/sync`)
      .set(auth(admin.accessToken))
    expect(synced.status).toBe(200)
    expect(synced.body).toMatchObject({
      synced: true,
      payment: null,
      rrr: { id: first.rrr.id, status: 'ACTIVE' },
    })
    expect(synced.body.rrr.lastCheckedAt).toEqual(expect.any(String))

    // Cancelling allows a fresh RRR to be created.
    const cancelled = await request(app)
      .post(`${base(admin)}/fees/rrrs/${first.rrr.id}/cancel`)
      .set(auth(admin.accessToken))
    expect(cancelled.status).toBe(200)
    expect(cancelled.body.rrr.status).toBe('CANCELLED')
    const afterCancel = await requestRrr(admin, student!.profileId, term.id)
    expect(afterCancel.reused).toBe(false)
    expect(afterCancel.rrr.id).not.toBe(first.rrr.id)
    expect(afterCancel.rrr.rrr).not.toBe(first.rrr.rrr)

    // Replacing marks the active RRR replaced and issues a new one.
    const replaced = await request(app)
      .post(`${base(admin)}/fees/rrrs/${afterCancel.rrr.id}/replace`)
      .set(auth(admin.accessToken))
    expect(replaced.status).toBe(200)
    expect(replaced.body.replaced).toMatchObject({
      id: afterCancel.rrr.id,
      status: 'REPLACED',
    })
    expect(replaced.body.rrr).toMatchObject({ status: 'ACTIVE', amount: 12000 })
    expect(replaced.body.rrr.id).not.toBe(afterCancel.rrr.id)

    // Expired RRRs are marked expired on slip access and replaced on the next request.
    const activeBeforeExpiry = replaced.body.rrr as { id: string; slipToken: string; rrr: string }
    await testPrisma.feeRrr.update({
      where: { id: activeBeforeExpiry.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    })
    const expiredSlip = await request(app).get(
      `/api/public/fees/slips/${activeBeforeExpiry.slipToken}`,
    )
    expect(expiredSlip.status).toBe(200)
    expect(expiredSlip.body).toMatchObject({ status: 'EXPIRED', canMockPay: false })
    const afterExpiry = await requestRrr(admin, student!.profileId, term.id)
    expect(afterExpiry.reused).toBe(false)
    expect(afterExpiry.rrr.id).not.toBe(activeBeforeExpiry.id)
    expect(afterExpiry.rrr.status).toBe('ACTIVE')

    expect(
      await testPrisma.auditLog.count({
        where: { schoolId: admin.activeSchool.id, action: 'fee_rrr.cancelled' },
      }),
    ).toBe(1)
    expect(
      await testPrisma.auditLog.count({
        where: { schoolId: admin.activeSchool.id, action: 'fee_rrr.replaced' },
      }),
    ).toBe(1)
    expect(
      await testPrisma.auditLog.count({
        where: { schoolId: admin.activeSchool.id, action: 'fee_rrr.created' },
      }),
    ).toBe(4)
  })

  it('keeps the public fee request generic, non-enumerating, exposes only published terms and enforces rate limiting', async () => {
    const { admin, session, term, classArm, student } = await setupFees({
      amount: 15000,
      publish: false,
    })
    const draftTerm = await createTerm(admin, session.id, 'Second Term', false)
    await createSchedule(admin, {
      termId: draftTerm.id,
      classArmId: classArm.id,
      amount: 5000,
    })

    const beforePublish = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/fees`,
    )
    expect(beforePublish.status).toBe(200)
    expect(beforePublish.body).toMatchObject({ enabled: true, sessions: [] })

    await publishTerm(admin, term.id)
    const config = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/fees`,
    )
    expect(config.status).toBe(200)
    expect(config.body).toMatchObject({
      enabled: true,
      school: { name: admin.activeSchool.name, slug: admin.activeSchool.slug },
    })
    expect(config.body.sessions).toHaveLength(1)
    expect(config.body.sessions[0]).toMatchObject({
      id: session.id,
      name: session.name,
      type: 'MAIN',
    })
    expect(config.body.sessions[0].terms).toHaveLength(1)
    expect(config.body.sessions[0].terms[0]).toMatchObject({
      id: term.id,
      name: 'First Term',
    })

    const requestUrl = `/api/public/sites/${admin.activeSchool.slug}/fees/request`
    const matched = await request(app).post(requestUrl).send({
      sessionId: session.id,
      termId: term.id,
      admissionNo: student!.profileId ? 'adm101' : 'bad',
    })
    expect(matched.status).toBe(200)
    expect(matched.body).toEqual({ message: PUBLIC_FEE_REQUEST_MESSAGE })
    expect(Object.keys(matched.body)).toEqual(['message'])
    expect(JSON.stringify(matched.body)).not.toMatch(/ADM101|Ada|slip|\/fees\//i)
    expect(await testPrisma.feeRrr.count()).toBe(1)
    expect(await testPrisma.outboxMessage.count({ where: { kind: 'FEE_RRR' } })).toBe(2)

    const unknown = await request(app).post(requestUrl).send({
      sessionId: session.id,
      termId: term.id,
      admissionNo: 'NO-SUCH-STUDENT',
    })
    expect(unknown.status).toBe(200)
    expect(unknown.body).toEqual({ message: PUBLIC_FEE_REQUEST_MESSAGE })
    expect(await testPrisma.feeRrr.count()).toBe(1)

    const unpublishedTerm = await request(app).post(requestUrl).send({
      sessionId: session.id,
      termId: draftTerm.id,
      admissionNo: 'ADM101',
    })
    expect(unpublishedTerm.status).toBe(200)
    expect(unpublishedTerm.body).toEqual({ message: PUBLIC_FEE_REQUEST_MESSAGE })
    expect(await testPrisma.feeRrr.count()).toBe(1)

    const invalid = await request(app).post(requestUrl).send({
      sessionId: session.id,
      termId: term.id,
      admissionNo: '',
    })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')

    const disabledAdmin = await createAdmin('disabled@example.com', 'Disabled School', [])
    const disabledConfig = await request(app).get(
      `/api/public/sites/${disabledAdmin.activeSchool.slug}/fees`,
    )
    expect(disabledConfig.status).toBe(200)
    expect(disabledConfig.body).toMatchObject({ enabled: false, sessions: [] })
    const disabledRequest = await request(app)
      .post(`/api/public/sites/${disabledAdmin.activeSchool.slug}/fees/request`)
      .send({ sessionId: session.id, termId: term.id, admissionNo: 'ADM101' })
    expect(disabledRequest.status).toBe(200)
    expect(disabledRequest.body).toEqual({ message: PUBLIC_FEE_REQUEST_MESSAGE })

    // Rate limiting keys per IP + hashed admission number.
    env.RATE_LIMIT_ENABLED = 'true'
    resetRateLimits()
    for (let i = 0; i < 10; i += 1) {
      const res = await request(app).post(requestUrl).send({
        sessionId: session.id,
        termId: term.id,
        admissionNo: 'ADM101',
      })
      expect(res.status).toBe(200)
    }
    const limited = await request(app).post(requestUrl).send({
      sessionId: session.id,
      termId: term.id,
      admissionNo: 'ADM101',
    })
    expect(limited.status).toBe(429)
    expect(limited.body.error.code).toBe('RATE_LIMITED')
    expect(Number(limited.headers['retry-after'])).toBeGreaterThanOrEqual(1)
  })
})

describe('Sessions & School Fees — payments, receipts, exports and isolation', () => {
  it('settles RRRs in full with idempotent receipts, notifications, lists, summary, export and tenant isolation', async () => {
    const { admin, session, term, classArm, student, schedule } = await setupFees({
      amount: 20000,
    })
    const student2 = await addStudent(admin, {
      admissionNo: 'ADM102',
      name: 'Bola Student',
      classArmId: classArm.id,
    })
    const shortCode = schoolShortCode(admin.activeSchool.slug)
    const receiptPrefix = `RCPT-${shortCode}-`

    const created = await requestRrr(admin, student!.profileId, term.id)
    const myFeesBefore = await request(app)
      .get(`${base(admin)}/fees/me`)
      .set(auth(student!.token))
    expect(myFeesBefore.body.termFees[0]).toMatchObject({ status: 'UNPAID', outstanding: 20000 })

    const paid = await request(app)
      .post(`${base(admin)}/fees/me/rrrs/${created.rrr.id}/mock-pay`)
      .set(auth(student!.token))
    expect(paid.status).toBe(200)
    expect(paid.body.alreadyProcessed).toBe(false)
    expect(paid.body.rrr).toMatchObject({ id: created.rrr.id, status: 'PAID' })
    expect(paid.body.payment).toMatchObject({
      amount: 20000,
      status: 'SUCCESS',
      rrr: created.rrr.rrr,
      receiptNo: `${receiptPrefix}0001`,
    })
    const paymentId = paid.body.payment.id as string

    const replay = await request(app)
      .post(`${base(admin)}/fees/me/rrrs/${created.rrr.id}/mock-pay`)
      .set(auth(student!.token))
    expect(replay.status).toBe(200)
    expect(replay.body.alreadyProcessed).toBe(true)
    expect(replay.body.payment.id).toBe(paymentId)
    expect(replay.body.payment.receiptNo).toBe(`${receiptPrefix}0001`)
    expect(await testPrisma.feePayment.count()).toBe(1)
    expect(await testPrisma.outboxMessage.count({ where: { kind: 'FEE_RECEIPT' } })).toBe(2)
    const paymentNotifications = await testPrisma.notification.findMany({
      where: { userId: student!.userId, type: 'FEE_PAYMENT' },
      orderBy: { createdAt: 'asc' },
    })
    expect(paymentNotifications).toHaveLength(2)
    expect(paymentNotifications[1]!.title).toContain(`${receiptPrefix}0001`)

    const receipts = await testPrisma.outboxMessage.findMany({
      where: {
        schoolId: admin.activeSchool.id,
        recipientUserId: student!.userId,
        kind: 'FEE_RECEIPT',
      },
    })
    expect(receipts).toHaveLength(2)
    expect(receipts.map((message) => message.provider).sort()).toEqual(['EMAIL', 'SMS'])
    for (const message of receipts) {
      expect(message.body).toContain(`${receiptPrefix}0001`)
      expect(message.payload).toMatchObject({ paymentId, amount: 20000 })
    }

    const audit = await testPrisma.auditLog.findFirst({
      where: { schoolId: admin.activeSchool.id, action: 'fee.payment_recorded' },
    })
    expect(audit?.actorUserId).toBe(student!.userId)
    expect(audit?.metadata).toMatchObject({
      rrrId: created.rrr.id,
      amount: 20000,
      receiptNo: `${receiptPrefix}0001`,
      source: 'mock',
    })

    // Student view reflects full payment.
    const myFeesAfter = await request(app)
      .get(`${base(admin)}/fees/me`)
      .set(auth(student!.token))
    expect(myFeesAfter.status).toBe(200)
    expect(myFeesAfter.body.termFees[0]).toMatchObject({
      status: 'PAID',
      paid: 20000,
      outstanding: 0,
    })
    expect(myFeesAfter.body.payments).toHaveLength(1)
    expect(myFeesAfter.body.summary).toMatchObject({
      totalTerms: 1,
      paidTerms: 1,
      unpaidTerms: 0,
      totals: { billed: 20000, paid: 20000, outstanding: 0 },
    })

    // Materialize a second unpaid term fee for filtering/summary.
    await requestRrr(admin, student2.profileId, term.id)
    const paidList = await request(app)
      .get(`${base(admin)}/fees/student-fees`)
      .query({ termId: term.id, status: 'PAID' })
      .set(auth(admin.accessToken))
    expect(paidList.status).toBe(200)
    expect(paidList.body.studentFees).toHaveLength(1)
    expect(paidList.body.studentFees[0]).toMatchObject({
      studentId: student!.profileId,
      status: 'PAID',
    })
    const unpaidList = await request(app)
      .get(`${base(admin)}/fees/student-fees`)
      .query({ termId: term.id, status: 'UNPAID', search: 'ADM102' })
      .set(auth(admin.accessToken))
    expect(unpaidList.status).toBe(200)
    expect(unpaidList.body.studentFees).toHaveLength(1)
    expect(unpaidList.body.studentFees[0].student.admissionNo).toBe('ADM102')

    const summary = await request(app)
      .get(`${base(admin)}/fees/summary`)
      .query({ termId: term.id })
      .set(auth(admin.accessToken))
    expect(summary.status).toBe(200)
    expect(summary.body).toEqual({
      counts: { total: 2, paid: 1, unpaid: 1 },
      totals: { billed: 40000, collected: 20000, outstanding: 20000 },
    })

    const payments = await request(app)
      .get(`${base(admin)}/fees/payments`)
      .query({ termId: term.id, search: 'ADM101' })
      .set(auth(admin.accessToken))
    expect(payments.status).toBe(200)
    expect(payments.body.payments).toHaveLength(1)
    expect(payments.body.payments[0]).toMatchObject({
      id: paymentId,
      receiptNo: `${receiptPrefix}0001`,
      amount: 20000,
      provider: 'MOCK',
      classLabel: 'JSS 1 A',
      student: { id: student!.profileId, admissionNo: 'ADM101', fullName: 'Ada Student' },
      term: { id: term.id, name: 'First Term', sessionName: '2026/2027' },
    })

    const exported = await request(app)
      .get(`${base(admin)}/fees/payments/export`)
      .set(auth(admin.accessToken))
      .buffer(true)
      .parse(binaryParser)
    expect(exported.status).toBe(200)
    expect(exported.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    expect((exported.body as Buffer).subarray(0, 2).toString()).toBe('PK')
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(exported.body as Buffer as never)
    const sheet = workbook.worksheets[0]!
    expect(sheet.getRow(1).values).toEqual(
      expect.arrayContaining([
        'Receipt No',
        'Admission No',
        'Student',
        'Class',
        'Term',
        'Session',
        'RRR',
        'Amount (NGN)',
        'Provider',
      ]),
    )
    expect(sheet.getRow(2).values).toEqual(
      expect.arrayContaining([
        `${receiptPrefix}0001`,
        'ADM101',
        'Ada Student',
        'JSS 1 A',
        'First Term',
        '2026/2027',
        created.rrr.rrr,
        20000,
        'MOCK',
      ]),
    )
    expect(
      await testPrisma.auditLog.findFirst({
        where: { schoolId: admin.activeSchool.id, action: 'fee.payments_exported' },
      }),
    ).toMatchObject({ metadata: { count: 1 } })

    // Receipt access: owner/admin allowed, others blocked.
    const ownReceipt = await request(app)
      .get(`${base(admin)}/fees/payments/${paymentId}/receipt`)
      .set(auth(student!.token))
    expect(ownReceipt.status).toBe(200)
    expect(ownReceipt.body).toMatchObject({
      receiptNo: `${receiptPrefix}0001`,
      school: { id: admin.activeSchool.id, name: admin.activeSchool.name },
      student: { id: student!.profileId, admissionNo: 'ADM101', fullName: 'Ada Student' },
      term: { id: term.id, name: 'First Term', sessionName: '2026/2027' },
      classArm: { label: 'JSS 1 A' },
      payment: { amount: 20000, provider: 'MOCK', rrr: created.rrr.rrr },
    })
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/payments/${paymentId}/receipt`)
          .set(auth(admin.accessToken))
      ).status,
    ).toBe(200)
    const otherStudentReceipt = await request(app)
      .get(`${base(admin)}/fees/payments/${paymentId}/receipt`)
      .set(auth(student2.token))
    expect(otherStudentReceipt.status).toBe(404)
    expect(otherStudentReceipt.body.error.code).toBe('PAYMENT_NOT_FOUND')
    const staff = await addStaff(admin)
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/payments/${paymentId}/receipt`)
          .set(auth(staff.token))
      ).status,
    ).toBe(403)
    expect((await request(app).get(`${base(admin)}/fees/payments/${paymentId}/receipt`)).status).toBe(401)

    // Role guards.
    for (const url of [
      `${base(admin)}/fees/schedules`,
      `${base(admin)}/fees/student-fees`,
      `${base(admin)}/fees/payments`,
      `${base(admin)}/fees/summary`,
    ]) {
      expect((await request(app).get(url).set(auth(student!.token))).status).toBe(403)
      expect((await request(app).get(url).set(auth(staff.token))).status).toBe(403)
    }
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/me`)
          .set(auth(admin.accessToken))
      ).status,
    ).toBe(403)

    // Tenant isolation.
    const adminB = await createAdmin('other@example.com', 'Other School')
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/student-fees`)
          .set(auth(adminB.accessToken))
      ).status,
    ).toBe(403)
    expect(
      (
        await request(app)
          .get(`${base(admin)}/fees/me`)
          .set(auth(student!.token))
      ).status,
    ).toBe(200)
    expect(
      (
        await request(app)
          .post(`${base(adminB)}/fees/student-fees/${student!.profileId}/terms/${term.id}/rrr`)
          .set(auth(adminB.accessToken))
      ).status,
    ).toBe(404)
    for (const [method, suffix] of [
      ['post', `/fees/rrrs/${created.rrr.id}/sync`],
      ['post', `/fees/rrrs/${created.rrr.id}/cancel`],
      ['post', `/fees/rrrs/${created.rrr.id}/replace`],
    ] as const) {
      const res = await request(app)
        [method](`${base(adminB)}${suffix}`)
        .set(auth(adminB.accessToken))
      expect(res.status).toBe(404)
      expect(res.body.error.code).toBe('RRR_NOT_FOUND')
    }
    const crossReceipt = await request(app)
      .get(`${base(adminB)}/fees/payments/${paymentId}/receipt`)
      .set(auth(adminB.accessToken))
    expect(crossReceipt.status).toBe(404)
    expect(crossReceipt.body.error.code).toBe('PAYMENT_NOT_FOUND')
    const bSummary = await request(app)
      .get(`${base(adminB)}/fees/summary`)
      .set(auth(adminB.accessToken))
    expect(bSummary.body.counts.total).toBe(0)
    expect(
      (
        await request(app)
          .get(`${base(adminB)}/fees/me`)
          .set(auth(student!.token))
      ).status,
    ).toBe(403)

    // Financial records block session deletion.
    const blockedDelete = await request(app)
      .delete(`${base(admin)}/academic/sessions/${session.id}`)
      .set(auth(admin.accessToken))
    expect(blockedDelete.status).toBe(409)
    expect(blockedDelete.body.error.code).toBe('SESSION_IN_USE')
    expect(blockedDelete.body.error.details.references.studentTermFees).toBe(2)

    // Paid RRRs cannot be cancelled or replaced.
    const paidRrrId = created.rrr.id
    const cancelPaid = await request(app)
      .post(`${base(admin)}/fees/rrrs/${paidRrrId}/cancel`)
      .set(auth(admin.accessToken))
    expect(cancelPaid.status).toBe(409)
    expect(cancelPaid.body.error.code).toBe('RRR_ALREADY_PAID')
    const replacePaid = await request(app)
      .post(`${base(admin)}/fees/rrrs/${paidRrrId}/replace`)
      .set(auth(admin.accessToken))
    expect(replacePaid.status).toBe(409)
    expect(replacePaid.body.error.code).toBe('RRR_ALREADY_PAID')

    // Schedule is still published and immutable from the school side.
    const locked = await request(app)
      .patch(`${base(admin)}/fees/schedules/${schedule.id}`)
      .set(auth(admin.accessToken))
      .send({ amount: 1 })
    expect(locked.status).toBe(409)
    expect(locked.body.error.code).toBe('FEE_SCHEDULE_LOCKED')
  })

  it('supports public mock payment on a slip once and returns the paid slip idempotently', async () => {
    const { admin, term, student } = await setupFees({ amount: 18000 })
    const created = await requestRrr(admin, student!.profileId, term.id)

    const paid = await request(app)
      .post(`/api/public/fees/slips/${created.rrr.slipToken}/mock-pay`)
      .send({})
    expect(paid.status).toBe(200)
    expect(paid.body).toMatchObject({
      rrr: created.rrr.rrr,
      status: 'PAID',
      canMockPay: false,
      payment: {
        receiptNo: expect.stringMatching(/^RCPT-/),
        amount: 18000,
      },
    })
    const replay = await request(app)
      .post(`/api/public/fees/slips/${created.rrr.slipToken}/mock-pay`)
      .send({})
    expect(replay.status).toBe(200)
    expect(replay.body.status).toBe('PAID')
    expect(replay.body.payment.receiptNo).toBe(paid.body.payment.receiptNo)
    expect(await testPrisma.feePayment.count()).toBe(1)

    const slip = await request(app).get(`/api/public/fees/slips/${created.rrr.slipToken}`)
    expect(slip.status).toBe(200)
    expect(slip.body).toMatchObject({
      status: 'PAID',
      canMockPay: false,
      payment: { receiptNo: paid.body.payment.receiptNo, amount: 18000 },
    })
  })
})
