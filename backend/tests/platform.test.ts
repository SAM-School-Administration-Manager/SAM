import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import { testPrisma } from './db.js'

const PASSWORD = 'password123'
const DAY_MS = 24 * 60 * 60 * 1000

type AdminSession = {
  user: { id: string; email: string }
  activeSchool: {
    id: string
    name: string
    slug: string
    modules: {
      results: boolean
      sessionsFees: boolean
      announcements: boolean
      admissions: boolean
      timetable: boolean
      website: boolean
    }
  }
  accessToken: string
  refreshToken: string
}

const BASELINE_MODULES = {
  results: false,
  sessionsFees: false,
  announcements: false,
  admissions: false,
  timetable: false,
  website: true,
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

async function createPlatformAdmin(email = 'platform@sam.test') {
  const passwordHash = await hashPassword(PASSWORD)
  const user = await testPrisma.user.create({
    data: { email, name: 'Platform Admin', passwordHash, platformRole: 'PLATFORM_ADMIN' },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: PASSWORD })
  expect(login.status).toBe(200)
  return { id: user.id, email, token: login.body.accessToken as string }
}

async function createAdmin(
  email = 'admin@example.com',
  schoolName = 'Oak Ridge School',
): Promise<AdminSession> {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: PASSWORD,
    schoolName,
  })
  expect(res.status).toBe(201)
  return res.body as AdminSession
}

describe('Phase 8 — platform super-admin', () => {
  it('guards platform endpoints, starts schools on the website-only baseline and manages complimentary module access with audits', async () => {
    const platform = await createPlatformAdmin()
    const admin = await createAdmin()
    const schoolId = admin.activeSchool.id
    const base = `/api/schools/${schoolId}`

    // Role guard
    expect((await request(app).get('/api/platform/schools')).status).toBe(401)
    for (const path of [
      '/api/platform/schools',
      `/api/platform/schools/${schoolId}`,
      `/api/platform/schools/${schoolId}/modules/grant`,
      '/api/platform/audit-logs',
      '/api/platform/billing/invoices',
    ]) {
      const res = await request(app).get(path).set(auth(admin.accessToken))
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('FORBIDDEN')
    }
    const removedDefaults = await request(app)
      .get('/api/platform/module-defaults')
      .set(auth(platform.token))
    expect(removedDefaults.status).toBe(404)

    // New signups start on website-only core with all paid modules inactive.
    expect(admin.activeSchool.modules).toEqual(BASELINE_MODULES)
    const stored = await testPrisma.school.findUniqueOrThrow({ where: { id: schoolId } })
    expect(stored.modules).toEqual(BASELINE_MODULES)
    const schoolRes = await request(app).get(base).set(auth(admin.accessToken))
    expect(schoolRes.status).toBe(200)
    expect(schoolRes.body.modules).toEqual(BASELINE_MODULES)
    const initialOverview = await request(app)
      .get(`${base}/modules`)
      .set(auth(admin.accessToken))
    expect(initialOverview.status).toBe(200)
    expect(initialOverview.body.core).toMatchObject({ key: 'website', enabled: true })
    expect(initialOverview.body.modules).toHaveLength(4)
    expect(
      initialOverview.body.modules.every(
        (module: { enabled: boolean; status: string }) =>
          module.enabled === false && module.status === 'INACTIVE',
      ),
    ).toBe(true)
    expect(initialOverview.body.activation).toEqual({
      available: false,
      note: expect.any(String),
    })

    // A school admin cannot turn modules on directly.
    const selfEnable = await request(app)
      .patch(base)
      .set(auth(admin.accessToken))
      .send({ modules: { results: true } })
    expect(selfEnable.status).toBe(400)
    expect(selfEnable.body.error.code).toBe('VALIDATION_ERROR')

    const endsAt = new Date(Date.now() + 30 * DAY_MS).toISOString()
    const sessionsFeesGrant = await request(app)
      .post(`/api/platform/schools/${schoolId}/modules/grant`)
      .set(auth(platform.token))
      .send({ moduleKey: 'sessionsFees', endsAt, reason: 'Pilot' })
    expect(sessionsFeesGrant.status).toBe(200)
    const granted = await request(app)
      .post(`/api/platform/schools/${schoolId}/modules/grant`)
      .set(auth(platform.token))
      .send({ moduleKey: 'results', endsAt, reason: 'Pilot' })
    expect(granted.status).toBe(200)
    expect(granted.body.core).toMatchObject({ key: 'website', enabled: true })
    expect(granted.body.modules.find((module: { key: string }) => module.key === 'results')).toMatchObject({
      key: 'results',
      enabled: true,
      status: 'ACTIVE',
      source: 'COMP',
      startsAt: expect.any(String),
      endsAt,
      revokedAt: null,
      note: 'Pilot',
    })
    expect(granted.body.modules.find((module: { key: string }) => module.key === 'sessionsFees')).toMatchObject({
      enabled: true,
      status: 'ACTIVE',
    })
    expect(granted.body.modules.find((module: { key: string }) => module.key === 'admissions')).toMatchObject({
      enabled: false,
      status: 'INACTIVE',
    })

    const schoolAfterGrant = await request(app).get(base).set(auth(admin.accessToken))
    expect(schoolAfterGrant.body.modules).toMatchObject({
      results: true,
      sessionsFees: true,
      website: true,
    })
    const meAfterGrant = await request(app).get('/api/auth/me').set(auth(admin.accessToken))
    expect(meAfterGrant.body.activeSchool.modules.results).toBe(true)
    const modulesAfterGrant = await request(app)
      .get(`${base}/modules`)
      .set(auth(admin.accessToken))
    expect(
      modulesAfterGrant.body.modules.find((module: { key: string }) => module.key === 'results'),
    ).toMatchObject({ enabled: true, status: 'ACTIVE', source: 'COMP' })

    expect(
      (await request(app).get(`${base}/results/grading`).set(auth(admin.accessToken))).status,
    ).toBe(200)
    const feesEnabled = await request(app)
      .get(`${base}/fees/schedules`)
      .set(auth(admin.accessToken))
    expect(feesEnabled.status).toBe(200)
    const admissionsDisabled = await request(app)
      .get(`${base}/admissions`)
      .set(auth(admin.accessToken))
    expect(admissionsDisabled.status).toBe(403)
    expect(admissionsDisabled.body.error.code).toBe('MODULE_DISABLED')

    const grantAudits = await testPrisma.auditLog.findMany({
      where: { schoolId, action: 'platform.module_granted' },
    })
    const grantAudit = grantAudits.find(
      (entry) => (entry.metadata as { moduleKey?: string } | null)?.moduleKey === 'results',
    )
    expect(grantAudit).toMatchObject({
      actorUserId: platform.id,
      targetType: 'SchoolModule',
      metadata: {
        moduleKey: 'results',
        source: 'COMP',
        endsAt,
        reason: 'Pilot',
      },
    })

    const revoked = await request(app)
      .post(`/api/platform/schools/${schoolId}/modules/results/revoke`)
      .set(auth(platform.token))
      .send({ reason: 'Done' })
    expect(revoked.status).toBe(200)
    expect(revoked.body.modules.find((module: { key: string }) => module.key === 'results')).toMatchObject({
      enabled: false,
      status: 'INACTIVE',
      source: 'COMP',
      revokedAt: expect.any(String),
    })
    const disabledAfterRevoke = await request(app)
      .get(`${base}/results/grading`)
      .set(auth(admin.accessToken))
    expect(disabledAfterRevoke.status).toBe(403)
    expect(disabledAfterRevoke.body.error.code).toBe('MODULE_DISABLED')
    const revokeAudit = await testPrisma.auditLog.findFirst({
      where: { schoolId, action: 'platform.module_revoked' },
    })
    expect(revokeAudit).toMatchObject({
      actorUserId: platform.id,
      targetType: 'SchoolModule',
      metadata: { moduleKey: 'results', source: 'COMP', reason: 'Done' },
    })

    const revokeInactive = await request(app)
      .post(`/api/platform/schools/${schoolId}/modules/results/revoke`)
      .set(auth(platform.token))
      .send({})
    expect(revokeInactive.status).toBe(409)
    expect(revokeInactive.body.error.code).toBe('MODULE_NOT_ACTIVE')

    const pastGrant = await request(app)
      .post(`/api/platform/schools/${schoolId}/modules/grant`)
      .set(auth(platform.token))
      .send({ moduleKey: 'sessionsFees', endsAt: new Date(Date.now() - DAY_MS).toISOString() })
    expect(pastGrant.status).toBe(400)
    expect(pastGrant.body.error.code).toBe('VALIDATION_ERROR')

    // Expired entitlements stop resolving and show EXPIRED in the overview.
    const feeGrant = await request(app)
      .post(`/api/platform/schools/${schoolId}/modules/grant`)
      .set(auth(platform.token))
      .send({ moduleKey: 'sessionsFees', endsAt: new Date(Date.now() + 10 * DAY_MS).toISOString() })
    expect(feeGrant.status).toBe(200)
    await testPrisma.schoolModule.update({
      where: { schoolId_moduleKey: { schoolId, moduleKey: 'SESSIONS_FEES' } },
      data: { endsAt: new Date(Date.now() - DAY_MS) },
    })
    const expiredOverview = await request(app)
      .get(`${base}/modules`)
      .set(auth(admin.accessToken))
    expect(expiredOverview.body.modules.find((module: { key: string }) => module.key === 'sessionsFees')).toMatchObject({
      enabled: false,
      status: 'EXPIRED',
    })
    const schoolAfterExpiry = await request(app).get(base).set(auth(admin.accessToken))
    expect(schoolAfterExpiry.body.modules.sessionsFees).toBe(false)

    const detail = await request(app)
      .get(`/api/platform/schools/${schoolId}`)
      .set(auth(platform.token))
    expect(detail.status).toBe(200)
    expect(detail.body.school.moduleAccess.modules).toHaveLength(4)
    expect(
      detail.body.school.moduleAccess.modules.find(
        (module: { key: string }) => module.key === 'sessionsFees',
      ),
    ).toMatchObject({ enabled: false, status: 'EXPIRED' })
  })

  it('creates schools manually with generated or explicit credentials, free workspace and audit', async () => {
    const platform = await createPlatformAdmin()

    const generated = await request(app)
      .post('/api/platform/schools')
      .set(auth(platform.token))
      .send({
        name: 'Bright Future Academy',
        adminName: 'Admin One',
        adminEmail: 'admin1@example.com',
      })
    expect(generated.status).toBe(201)
    expect(generated.body.school).toMatchObject({
      name: 'Bright Future Academy',
      slug: 'bright-future-academy',
      status: 'ACTIVE',
    })
    expect(generated.body.admin).toMatchObject({
      email: 'admin1@example.com',
      name: 'Admin One',
    })
    expect(generated.body.initialPassword).toEqual(expect.any(String))
    expect(generated.body.initialPassword.length).toBeGreaterThanOrEqual(8)

    const generatedSchoolId = generated.body.school.id as string
    const generatedStored = await testPrisma.school.findUniqueOrThrow({
      where: { id: generatedSchoolId },
    })
    expect(generatedStored.modules).toEqual(BASELINE_MODULES)
    expect(await testPrisma.schoolModule.count({ where: { schoolId: generatedSchoolId } })).toBe(0)
    const subscription = await testPrisma.subscription.findUniqueOrThrow({
      where: { schoolId: generatedSchoolId },
      include: { plan: true },
    })
    expect(subscription).toMatchObject({ status: 'ACTIVE', billingCycle: 'TERM' })
    expect(subscription.plan.code).toBe('free')
    const workspaceDays = (subscription.currentPeriodEnd.getTime() - Date.now()) / DAY_MS
    expect(workspaceDays).toBeGreaterThan(364.9)
    expect(workspaceDays).toBeLessThanOrEqual(365.01)

    const membership = await testPrisma.membership.findFirstOrThrow({
      where: { userId: generated.body.admin.id, schoolId: generatedSchoolId },
    })
    expect(membership).toMatchObject({ role: 'SCHOOL_ADMIN', status: 'ACTIVE' })
    expect(
      await testPrisma.sitePage.count({ where: { schoolId: generatedSchoolId } }),
    ).toBe(4)
    const createdAudit = await testPrisma.auditLog.findFirst({
      where: { schoolId: generatedSchoolId, action: 'platform.school_created' },
    })
    expect(createdAudit).toMatchObject({
      actorUserId: platform.id,
      targetType: 'School',
      targetId: generatedSchoolId,
      metadata: {
        slug: 'bright-future-academy',
        adminEmail: 'admin1@example.com',
        planCode: 'free',
        subscriptionStatus: 'ACTIVE',
      },
    })
    expect(JSON.stringify(createdAudit!.metadata)).not.toContain(generated.body.initialPassword)

    const loginGenerated = await request(app).post('/api/auth/login').send({
      email: 'admin1@example.com',
      password: generated.body.initialPassword,
    })
    expect(loginGenerated.status).toBe(200)
    expect(loginGenerated.body.activeSchool.id).toBe(generatedSchoolId)

    const explicit = await request(app)
      .post('/api/platform/schools')
      .set(auth(platform.token))
      .send({
        name: 'Oak Ridge Academy',
        slug: 'oakridge',
        adminName: 'Admin Two',
        adminEmail: 'admin2@example.com',
        adminPassword: 'ExplicitPass123!',
        planCode: 'growth',
      })
    expect(explicit.status).toBe(201)
    expect(explicit.body).not.toHaveProperty('initialPassword')
    expect(explicit.body.school).toMatchObject({ slug: 'oakridge', status: 'ACTIVE' })
    const explicitSub = await testPrisma.subscription.findUniqueOrThrow({
      where: { schoolId: explicit.body.school.id },
      include: { plan: true },
    })
    expect(explicitSub.status).toBe('ACTIVE')
    expect(explicitSub.plan.code).toBe('free')
    const activeDays = (explicitSub.currentPeriodEnd.getTime() - Date.now()) / DAY_MS
    expect(activeDays).toBeGreaterThan(364.9)
    expect(activeDays).toBeLessThanOrEqual(365.01)
    const explicitAudit = await testPrisma.auditLog.findFirst({
      where: { schoolId: explicit.body.school.id, action: 'platform.school_created' },
    })
    expect(explicitAudit?.metadata).toMatchObject({
      planCode: 'free',
      subscriptionStatus: 'ACTIVE',
    })
    const loginExplicit = await request(app).post('/api/auth/login').send({
      email: 'admin2@example.com',
      password: 'ExplicitPass123!',
    })
    expect(loginExplicit.status).toBe(200)

    const duplicateEmail = await request(app)
      .post('/api/platform/schools')
      .set(auth(platform.token))
      .send({
        name: 'Another School',
        adminName: 'Admin Three',
        adminEmail: 'admin1@example.com',
      })
    expect(duplicateEmail.status).toBe(409)
    expect(duplicateEmail.body.error.code).toBe('EMAIL_TAKEN')

    const duplicateSlug = await request(app)
      .post('/api/platform/schools')
      .set(auth(platform.token))
      .send({
        name: 'Another School',
        slug: 'oakridge',
        adminName: 'Admin Three',
        adminEmail: 'admin3@example.com',
      })
    expect(duplicateSlug.status).toBe(409)
    expect(duplicateSlug.body.error.code).toBe('SLUG_TAKEN')

    const invalid = await request(app)
      .post('/api/platform/schools')
      .set(auth(platform.token))
      .send({ name: 'X', adminName: '', adminEmail: 'nope' })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('lists, searches, paginates and returns school detail with usage and domains', async () => {
    const platform = await createPlatformAdmin()
    const alpha = await createAdmin('alpha@example.com', 'Alpha Academy')
    const beta = await createAdmin('beta@example.com', 'Beta College')

    const studentUser = await testPrisma.user.create({
      data: {
        email: 'alpha-student@example.com',
        name: 'Alpha Student',
        passwordHash: 'not-used-in-this-test',
      },
    })
    await testPrisma.membership.create({
      data: { userId: studentUser.id, schoolId: alpha.activeSchool.id, role: 'STUDENT' },
    })
    await testPrisma.studentProfile.create({
      data: {
        schoolId: alpha.activeSchool.id,
        userId: studentUser.id,
        admissionNo: 'ALPHA-1',
        phone: '+2348012345678',
        status: 'ACTIVE',
      },
    })
    await testPrisma.domain.create({
      data: {
        schoolId: alpha.activeSchool.id,
        hostname: 'www.alpha.example',
        type: 'CUSTOM',
        status: 'VERIFIED',
      },
    })

    const searched = await request(app)
      .get('/api/platform/schools?search=alpha')
      .set(auth(platform.token))
    expect(searched.status).toBe(200)
    expect(searched.body.schools).toHaveLength(1)
    expect(searched.body.pagination).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 })
    expect(searched.body.schools[0]).toMatchObject({
      id: alpha.activeSchool.id,
      name: 'Alpha Academy',
      slug: alpha.activeSchool.slug,
      status: 'ACTIVE',
      adminEmails: ['alpha@example.com'],
      plan: { code: 'free', name: 'Free' },
      subscriptionStatus: 'ACTIVE',
      effectiveSubscriptionStatus: 'ACTIVE',
      activeStudents: 1,
      studentLimit: 30,
      domainCount: 1,
    })
    expect(searched.body.schools[0].createdAt).toEqual(expect.any(String))
    expect(searched.body.schools[0].currentPeriodEnd).toEqual(expect.any(String))
    expect(searched.body.schools[0]).not.toHaveProperty('trialEndsAt')

    const page1 = await request(app)
      .get('/api/platform/schools?page=1&pageSize=1')
      .set(auth(platform.token))
    expect(page1.status).toBe(200)
    expect(page1.body.schools).toHaveLength(1)
    expect(page1.body.pagination).toEqual({ page: 1, pageSize: 1, total: 2, totalPages: 2 })
    const page2 = await request(app)
      .get('/api/platform/schools?page=2&pageSize=1')
      .set(auth(platform.token))
    expect(page2.body.schools).toHaveLength(1)
    expect([page1.body.schools[0].id, page2.body.schools[0].id].sort()).toEqual(
      [alpha.activeSchool.id, beta.activeSchool.id].sort(),
    )

    const detail = await request(app)
      .get(`/api/platform/schools/${alpha.activeSchool.id}`)
      .set(auth(platform.token))
    expect(detail.status).toBe(200)
    expect(detail.body.school).toMatchObject({
      id: alpha.activeSchool.id,
      name: 'Alpha Academy',
      slug: alpha.activeSchool.slug,
      status: 'ACTIVE',
    })
    expect(detail.body.school.modules).toEqual(BASELINE_MODULES)
    expect(detail.body.school.moduleAccess).toMatchObject({
      core: { key: 'website', enabled: true },
      activation: { available: false, note: expect.any(String) },
    })
    expect(detail.body.school.moduleAccess.modules).toHaveLength(4)
    expect(detail.body.subscription.status).toBe('ACTIVE')
    expect(detail.body.plan.code).toBe('free')
    expect(detail.body.pendingPlan).toBeNull()
    expect(detail.body.usage).toEqual({ activeStudents: 1, studentLimit: 30 })
    expect(detail.body.domains).toHaveLength(1)
    expect(detail.body.domains[0]).toMatchObject({
      hostname: 'www.alpha.example',
      type: 'CUSTOM',
      status: 'VERIFIED',
    })
    expect(detail.body.stats).toEqual({ students: 1, staff: 0, studentFees: 0, feeSchedules: 0, announcements: 0 })
    expect(detail.body.recentAuditLogs.length).toBeGreaterThan(0)
    expect(detail.body.recentAuditLogs[0]).toMatchObject({
      id: expect.any(String),
      action: expect.any(String),
      actor: expect.anything(),
    })

    const missing = await request(app)
      .get('/api/platform/schools/missing-school')
      .set(auth(platform.token))
    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('SCHOOL_NOT_FOUND')

    const badPage = await request(app)
      .get('/api/platform/schools?page=0')
      .set(auth(platform.token))
    expect(badPage.status).toBe(400)
    expect(badPage.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('suspends and activates schools with audits and access blocking', async () => {
    const platform = await createPlatformAdmin()
    const admin = await createAdmin('admin@example.com', 'Suspend Test School')

    const missingReason = await request(app)
      .post(`/api/platform/schools/${admin.activeSchool.id}/suspend`)
      .set(auth(platform.token))
      .send({})
    expect(missingReason.status).toBe(400)

    const suspended = await request(app)
      .post(`/api/platform/schools/${admin.activeSchool.id}/suspend`)
      .set(auth(platform.token))
      .send({ reason: 'Policy review' })
    expect(suspended.status).toBe(200)
    expect(suspended.body.school).toMatchObject({
      id: admin.activeSchool.id,
      status: 'SUSPENDED',
    })
    const suspendAudit = await testPrisma.auditLog.findFirst({
      where: { schoolId: admin.activeSchool.id, action: 'platform.school_suspended' },
    })
    expect(suspendAudit).toMatchObject({
      actorUserId: platform.id,
      targetType: 'School',
      targetId: admin.activeSchool.id,
      metadata: { reason: 'Policy review' },
    })

    const tokens = await testPrisma.refreshToken.findMany({
      where: { userId: admin.user.id },
    })
    expect(tokens.length).toBeGreaterThan(0)
    expect(tokens.every((token) => token.revokedAt !== null)).toBe(true)
    const refreshAfterSuspend = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: admin.refreshToken })
    expect(refreshAfterSuspend.status).toBe(401)
    const loginWhileSuspended = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: PASSWORD })
    expect(loginWhileSuspended.status).toBe(403)
    expect(loginWhileSuspended.body.error.code).toBe('SCHOOL_SUSPENDED')

    const memberAccess = await request(app)
      .get(`/api/schools/${admin.activeSchool.id}`)
      .set(auth(admin.accessToken))
    expect(memberAccess.status).toBe(403)
    expect(memberAccess.body.error.code).toBe('FORBIDDEN')

    const publicSite = await request(app)
      .get('/api/public/school')
      .query({ host: `${admin.activeSchool.slug}.localhost:5173` })
    expect(publicSite.status).toBe(404)
    const publicPage = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/pages/home`,
    )
    expect(publicPage.status).toBe(404)

    const filtered = await request(app)
      .get('/api/platform/schools?status=SUSPENDED')
      .set(auth(platform.token))
    expect(filtered.body.schools.map((school: { id: string }) => school.id)).toContain(
      admin.activeSchool.id,
    )
    expect(
      filtered.body.schools.find((school: { id: string }) => school.id === admin.activeSchool.id)
        .status,
    ).toBe('SUSPENDED')

    const activated = await request(app)
      .post(`/api/platform/schools/${admin.activeSchool.id}/activate`)
      .set(auth(platform.token))
      .send({ reason: 'Resolved' })
    expect(activated.status).toBe(200)
    expect(activated.body.school.status).toBe('ACTIVE')
    const activateAudit = await testPrisma.auditLog.findFirst({
      where: { schoolId: admin.activeSchool.id, action: 'platform.school_activated' },
    })
    expect(activateAudit).toMatchObject({
      actorUserId: platform.id,
      targetType: 'School',
      metadata: { reason: 'Resolved' },
    })
    const loginAfterActivate = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: PASSWORD })
    expect(loginAfterActivate.status).toBe(200)
    expect(loginAfterActivate.body.activeSchool.id).toBe(admin.activeSchool.id)
    const publicSiteRestored = await request(app)
      .get('/api/public/school')
      .query({ host: `${admin.activeSchool.slug}.localhost:5173` })
    expect(publicSiteRestored.status).toBe(200)
  })

  it('lists and filters platform billing invoices while preserving existing billing controls', async () => {
    const platform = await createPlatformAdmin()
    const admin = await createAdmin()
    const starterPlan = await testPrisma.plan.findUniqueOrThrow({ where: { code: 'starter' } })
    await testPrisma.subscription.update({
      where: { schoolId: admin.activeSchool.id },
      data: { planId: starterPlan.id },
    })

    const forbidden = await request(app)
      .get('/api/platform/billing/invoices')
      .set(auth(admin.accessToken))
    expect(forbidden.status).toBe(403)

    const created = await request(app)
      .post(`/api/schools/${admin.activeSchool.id}/billing/invoices`)
      .set(auth(admin.accessToken))
      .send({})
    expect(created.status).toBe(201)
    const invoice = created.body.invoice

    const overview = await request(app)
      .get('/api/platform/billing/overview')
      .set(auth(platform.token))
    expect(overview.status).toBe(200)
    expect(overview.body.schools).toHaveLength(1)

    const list = await request(app)
      .get(`/api/platform/billing/invoices?status=OPEN&schoolId=${admin.activeSchool.id}`)
      .set(auth(platform.token))
    expect(list.status).toBe(200)
    expect(list.body.invoices).toHaveLength(1)
    expect(list.body.invoices[0]).toMatchObject({
      id: invoice.id,
      invoiceNo: invoice.invoiceNo,
      status: 'OPEN',
      amount: 50000,
      plan: { code: 'starter', name: 'Starter' },
      school: {
        id: admin.activeSchool.id,
        name: admin.activeSchool.name,
        slug: admin.activeSchool.slug,
      },
    })
    expect(list.body.pagination).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 })

    const paidFilterBefore = await request(app)
      .get('/api/platform/billing/invoices?status=PAID')
      .set(auth(platform.token))
    expect(paidFilterBefore.body.invoices).toHaveLength(0)

    const marked = await request(app)
      .post(`/api/platform/billing/invoices/${invoice.id}/mark-paid`)
      .set(auth(platform.token))
      .send({ reference: 'TRF-PLAT-001' })
    expect(marked.status).toBe(200)
    expect(marked.body.invoice.status).toBe('PAID')

    const paidList = await request(app)
      .get('/api/platform/billing/invoices?status=PAID&pageSize=1')
      .set(auth(platform.token))
    expect(paidList.status).toBe(200)
    expect(paidList.body.invoices).toHaveLength(1)
    expect(paidList.body.invoices[0]).toMatchObject({
      id: invoice.id,
      status: 'PAID',
      paidAt: expect.any(String),
      school: { id: admin.activeSchool.id },
    })

    const invalidStatus = await request(app)
      .get('/api/platform/billing/invoices?status=WRONG')
      .set(auth(platform.token))
    expect(invalidStatus.status).toBe(400)
  })

  it('filters and paginates platform audit logs with actor and school context', async () => {
    const platform = await createPlatformAdmin()
    const admin = await createAdmin()
    const suspended = await request(app)
      .post(`/api/platform/schools/${admin.activeSchool.id}/suspend`)
      .set(auth(platform.token))
      .send({ reason: 'Audit log check' })
    expect(suspended.status).toBe(200)
    await request(app)
      .post(`/api/platform/schools/${admin.activeSchool.id}/activate`)
      .set(auth(platform.token))
      .send({ reason: 'Done' })

    const logs = await request(app)
      .get(`/api/platform/audit-logs?schoolId=${admin.activeSchool.id}&page=1&pageSize=20`)
      .set(auth(platform.token))
    expect(logs.status).toBe(200)
    expect(logs.body.logs.length).toBeGreaterThanOrEqual(2)
    expect(
      logs.body.logs.every(
        (entry: { school: { id: string } | null }) => entry.school?.id === admin.activeSchool.id,
      ),
    ).toBe(true)
    const entry = logs.body.logs.find(
      (log: { action: string }) => log.action === 'platform.school_suspended',
    )
    expect(entry).toMatchObject({
      action: 'platform.school_suspended',
      targetType: 'School',
      targetId: admin.activeSchool.id,
      metadata: { reason: 'Audit log check' },
      actor: { id: platform.id, email: 'platform@sam.test', name: 'Platform Admin' },
      school: {
        id: admin.activeSchool.id,
        name: admin.activeSchool.name,
        slug: admin.activeSchool.slug,
      },
    })

    const filtered = await request(app)
      .get('/api/platform/audit-logs?action=platform.school_activated')
      .set(auth(platform.token))
    expect(filtered.status).toBe(200)
    expect(filtered.body.logs.every((log: { action: string }) => log.action === 'platform.school_activated')).toBe(true)
    expect(filtered.body.logs.length).toBe(1)

    const paged = await request(app)
      .get(`/api/platform/audit-logs?schoolId=${admin.activeSchool.id}&page=1&pageSize=1`)
      .set(auth(platform.token))
    expect(paged.status).toBe(200)
    expect(paged.body.logs).toHaveLength(1)
    expect(paged.body.pagination).toMatchObject({ page: 1, pageSize: 1, totalPages: expect.any(Number) })
  })
})
