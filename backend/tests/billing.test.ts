import { createHmac } from 'node:crypto'
import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { resetMockPaystackTransactions } from '../src/lib/payments/index.js'
import { getMockPaystackTransaction } from '../src/lib/payments/mock.js'
import { hashPassword } from '../src/lib/password.js'
import { ensureDefaultPlans } from '../src/modules/billing/billing.plans.js'
import {
  ensureSchoolSubscription,
  scheduleRenewalReminders,
} from '../src/modules/billing/billing.service.js'
import { testPrisma } from './db.js'

const PASSWORD = 'password123'
const DAY_MS = 24 * 60 * 60 * 1000

type AdminSession = {
  user: { id: string; email: string }
  activeSchool: { id: string; name: string; slug: string }
  accessToken: string
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

function base(admin: AdminSession) {
  return `/api/schools/${admin.activeSchool.id}`
}

async function createAdmin(email = 'admin@example.com', schoolName = 'Oak Ridge School') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: PASSWORD,
    schoolName,
  })
  expect(res.status).toBe(201)
  return res.body as AdminSession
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

async function createStaff(admin: AdminSession, email = 'staff@example.com') {
  const passwordHash = await hashPassword(PASSWORD)
  const user = await testPrisma.user.create({
    data: { email, name: 'Staff Member', passwordHash },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STAFF' },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: PASSWORD })
  expect(login.status).toBe(200)
  return { id: user.id, token: login.body.accessToken as string }
}

async function createStudentUser(
  admin: AdminSession,
  email = 'student@example.com',
  admissionNo = 'STU001',
) {
  const passwordHash = await hashPassword(PASSWORD)
  const user = await testPrisma.user.create({
    data: { email, name: 'Student User', passwordHash },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STUDENT' },
  })
  await testPrisma.studentProfile.create({
    data: { schoolId: admin.activeSchool.id, userId: user.id, admissionNo },
  })
  const channel = await testPrisma.announcementChannel.create({
    data: {
      schoolId: admin.activeSchool.id,
      type: 'EMAIL',
      value: email,
      verifiedAt: new Date(),
    },
  })
  await testPrisma.channelLink.create({
    data: { channelId: channel.id, userId: user.id, relationship: 'SELF', verifiedAt: new Date() },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: PASSWORD })
  expect(login.status).toBe(200)
  return { id: user.id, token: login.body.accessToken as string }
}

async function createClass(admin: AdminSession, level = 'JSS 1', arm = 'A') {
  const res = await request(app)
    .post(`${base(admin)}/academic/classes`)
    .set(auth(admin.accessToken))
    .send({ level, arm })
  expect(res.status).toBe(201)
  return res.body as { id: string; level: string; arm: string }
}

async function getSubscription(schoolId: string) {
  return testPrisma.subscription.findUniqueOrThrow({
    where: { schoolId },
    include: { plan: true, pendingPlan: true },
  })
}

async function setSubscriptionPlan(schoolId: string, planCode: string) {
  const plan = await testPrisma.plan.findUniqueOrThrow({ where: { code: planCode } })
  await testPrisma.subscription.update({
    where: { schoolId },
    data: { planId: plan.id },
  })
  return plan
}

async function createInvoice(
  admin: AdminSession,
  body: Record<string, unknown> = {},
) {
  const res = await request(app)
    .post(`${base(admin)}/billing/invoices`)
    .set(auth(admin.accessToken))
    .send(body)
  return res
}

let studentCounter = 0

async function addStudentViaApi(admin: AdminSession, admissionNo?: string) {
  studentCounter += 1
  const adm = admissionNo ?? `ADM${String(studentCounter).padStart(4, '0')}`
  return request(app)
    .post(`${base(admin)}/students`)
    .set(auth(admin.accessToken))
    .send({
      admissionNo: adm,
      fullName: 'Ada Student',
      passwordFields: ['admissionNo', 'fullName'],
    })
}

describe('Phase 7 — billing & plan enforcement', () => {
  beforeEach(() => {
    studentCounter = 0
    resetMockPaystackTransactions()
  })

  it('serves placeholder plans publicly, starts a 14-day Starter trial on signup, and backfills existing schools', async () => {
    const plansRes = await request(app).get('/api/public/plans')
    expect(plansRes.status).toBe(200)
    expect(plansRes.body.pricingPlaceholder).toBe(true)
    expect(typeof plansRes.body.pricingNote).toBe('string')
    expect(plansRes.body.plans).toHaveLength(4)
    expect(plansRes.body.plans.map((p: { code: string }) => p.code)).toEqual([
      'free',
      'starter',
      'growth',
      'pro',
    ])
    const starter = plansRes.body.plans.find((p: { code: string }) => p.code === 'starter')
    expect(starter).toMatchObject({
      name: 'Starter',
      pricePerTerm: 50000,
      pricePerYear: 500000,
      studentMax: 150,
      isCustomPricing: false,
      features: {
        customDomain: true,
        feePayments: true,
        branding: true,
        smsCreditsAllowance: 200,
      },
    })
    const free = plansRes.body.plans.find((p: { code: string }) => p.code === 'free')
    expect(free).toMatchObject({
      pricePerTerm: 0,
      studentMax: 30,
      features: { customDomain: false, smsCreditsAllowance: 0 },
    })
    const pro = plansRes.body.plans.find((p: { code: string }) => p.code === 'pro')
    expect(pro).toMatchObject({ studentMax: null, isCustomPricing: true })

    const admin = await createAdmin()
    const subscription = await getSubscription(admin.activeSchool.id)
    expect(subscription.status).toBe('TRIAL')
    expect(subscription.billingCycle).toBe('TERM')
    expect(subscription.plan.code).toBe('starter')
    expect(subscription.trialEndsAt).not.toBeNull()
    const trialDays = (subscription.trialEndsAt!.getTime() - Date.now()) / DAY_MS
    expect(trialDays).toBeGreaterThan(13.9)
    expect(trialDays).toBeLessThanOrEqual(14.01)
    expect(subscription.currentPeriodEnd.getTime()).toBe(subscription.trialEndsAt!.getTime())

    const summary = await request(app)
      .get(`${base(admin)}/billing`)
      .set(auth(admin.accessToken))
    expect(summary.status).toBe(200)
    expect(summary.body).toMatchObject({
      plan: { code: 'starter', studentMax: 150 },
      pendingPlan: null,
      usage: { activeStudents: 0, studentLimit: 150, studentUsagePercent: 0 },
      invoices: [],
      renewalAmount: { TERM: 50000, ANNUAL: 500000 },
    })
    expect(summary.body.pricingNote).toBe(plansRes.body.pricingNote)
    expect(summary.body.plans).toHaveLength(4)
    expect(summary.body.subscription).toMatchObject({
      status: 'TRIAL',
      effectiveStatus: 'TRIAL',
      readOnly: false,
      cancelAtPeriodEnd: false,
      discountPercent: 0,
      comped: false,
    })
    expect(summary.body.daysUntilRenewal).toBe(14)

    // Existing schools without a subscription are backfilled additively.
    const legacy = await testPrisma.school.create({
      data: { name: 'Legacy School', slug: 'legacy-school' },
    })
    const backfilled = await ensureSchoolSubscription(legacy.id)
    expect(backfilled.status).toBe('TRIAL')
    const legacySub = await getSubscription(legacy.id)
    expect(legacySub.plan.code).toBe('starter')
    const legacyDays = (legacySub.trialEndsAt!.getTime() - Date.now()) / DAY_MS
    expect(legacyDays).toBeGreaterThan(13.9)
    expect(legacyDays).toBeLessThanOrEqual(14.01)
    const again = await ensureSchoolSubscription(legacy.id)
    expect(again.id).toBe(backfilled.id)
  })

  it('honours a selected paid plan on signup and falls back to Starter for custom or unknown plans', async () => {
    const growthSignup = await request(app).post('/api/auth/signup').send({
      name: 'Growth Admin',
      email: 'growth@example.com',
      password: PASSWORD,
      schoolName: 'Growth Academy',
      planCode: 'growth',
    })
    expect(growthSignup.status).toBe(201)
    const growthSchoolId = growthSignup.body.activeSchool.id as string
    const growthSub = await getSubscription(growthSchoolId)
    expect(growthSub.status).toBe('TRIAL')
    expect(growthSub.plan.code).toBe('growth')

    const proSignup = await request(app).post('/api/auth/signup').send({
      name: 'Pro Admin',
      email: 'pro@example.com',
      password: PASSWORD,
      schoolName: 'Pro Academy',
      planCode: 'pro',
    })
    expect(proSignup.status).toBe(201)
    const proSub = await getSubscription(proSignup.body.activeSchool.id as string)
    expect(proSub.plan.code).toBe('starter')

    const unknownSignup = await request(app).post('/api/auth/signup').send({
      name: 'Unknown Admin',
      email: 'unknown@example.com',
      password: PASSWORD,
      schoolName: 'Unknown Academy',
      planCode: 'does-not-exist',
    })
    expect(unknownSignup.status).toBe(201)
    const unknownSub = await getSubscription(unknownSignup.body.activeSchool.id as string)
    expect(unknownSub.plan.code).toBe('starter')
  })

  it('enforces student caps across student creation, bulk import and admission acceptance', async () => {
    const admin = await createAdmin()
    await createClass(admin)
    const tiny = await testPrisma.plan.create({
      data: {
        code: 'tiny',
        name: 'Tiny',
        pricePerTerm: 1000,
        pricePerYear: 10000,
        studentMax: 2,
        features: { customDomain: true, feePayments: true, branding: true, smsCreditsAllowance: 0 },
        sortOrder: 5,
      },
    })
    await testPrisma.subscription.update({
      where: { schoolId: admin.activeSchool.id },
      data: { planId: tiny.id },
    })

    expect((await addStudentViaApi(admin, 'ADM0001')).status).toBe(201)
    expect((await addStudentViaApi(admin, 'ADM0002')).status).toBe(201)

    const blocked = await addStudentViaApi(admin, 'ADM0003')
    expect(blocked.status).toBe(403)
    expect(blocked.body.error.code).toBe('PLAN_LIMIT_REACHED')
    expect(blocked.body.error.details).toEqual({
      limit: 2,
      current: 2,
      planCode: 'tiny',
      planName: 'Tiny',
    })
    expect(blocked.body.error.message).toMatch(/Upgrade/i)
    expect(
      await testPrisma.studentProfile.count({ where: { schoolId: admin.activeSchool.id } }),
    ).toBe(2)

    const importRes = await request(app)
      .post(`${base(admin)}/students/import/commit`)
      .set(auth(admin.accessToken))
      .send({
        fileName: 'students.xlsx',
        passwordFields: ['admissionNo', 'fullName'],
        rows: [
          {
            admissionNo: 'IMP0001',
            fullName: 'Import One',
            className: 'JSS 1 A',
            phone: '',
            gender: '',
            dateOfBirth: '',
            guardianName: '',
            guardianPhone: '',
          },
        ],
      })
    expect(importRes.status).toBe(403)
    expect(importRes.body.error.code).toBe('PLAN_LIMIT_REACHED')
    expect(importRes.body.error.details).toMatchObject({ limit: 2, current: 2 })
    expect(
      await testPrisma.studentProfile.count({ where: { schoolId: admin.activeSchool.id } }),
    ).toBe(2)
    expect(await testPrisma.importJob.count({ where: { schoolId: admin.activeSchool.id } })).toBe(0)

    const application = await request(app).post('/api/public/admissions').send({
      schoolSlug: admin.activeSchool.slug,
      applicantName: 'New Applicant',
      applicantPhone: '08012345678',
    })
    expect(application.status).toBe(201)
    const accepted = await request(app)
      .post(`${base(admin)}/admissions/${application.body.application.id}/accept`)
      .set(auth(admin.accessToken))
      .send({})
    expect(accepted.status).toBe(403)
    expect(accepted.body.error.code).toBe('PLAN_LIMIT_REACHED')
    expect(
      await testPrisma.studentProfile.count({ where: { schoolId: admin.activeSchool.id } }),
    ).toBe(2)
    const appRow = await testPrisma.admissionApplication.findUniqueOrThrow({
      where: { id: application.body.application.id },
    })
    expect(appRow.status).toBe('NEW')
    expect(appRow.convertedStudentId).toBeNull()

    // Inactive students do not count against the cap.
    const firstStudent = await testPrisma.studentProfile.findFirstOrThrow({
      where: { schoolId: admin.activeSchool.id, admissionNo: 'ADM0001' },
    })
    await testPrisma.studentProfile.update({
      where: { id: firstStudent.id },
      data: { status: 'INACTIVE' },
    })
    expect((await addStudentViaApi(admin, 'ADM0003')).status).toBe(201)
  })

  it('gates custom domains behind the plan feature flag', async () => {
    const admin = await createAdmin()

    const allowed = await request(app)
      .post(`${base(admin)}/domains`)
      .set(auth(admin.accessToken))
      .send({ hostname: 'portal.oakridge.example' })
    expect(allowed.status).toBe(201)

    await setSubscriptionPlan(admin.activeSchool.id, 'free')
    const blocked = await request(app)
      .post(`${base(admin)}/domains`)
      .set(auth(admin.accessToken))
      .send({ hostname: 'campus.oakridge.example' })
    expect(blocked.status).toBe(403)
    expect(blocked.body.error.code).toBe('PLAN_FEATURE_REQUIRED')
    expect(blocked.body.error.details).toEqual({
      feature: 'customDomain',
      planCode: 'free',
    })
    expect(blocked.body.error.message).toMatch(/Upgrade/i)

    // Existing domains remain viewable.
    const list = await request(app)
      .get(`${base(admin)}/domains`)
      .set(auth(admin.accessToken))
    expect(list.status).toBe(200)
    expect(list.body.domains).toHaveLength(1)
  })

  it('lets a platform admin record a bank transfer, activates the subscription, and blocks replays', async () => {
    const admin = await createAdmin()
    const platform = await createPlatformAdmin()

    const overview = await request(app)
      .get('/api/platform/billing/overview')
      .set(auth(platform.token))
    expect(overview.status).toBe(200)
    const row = overview.body.schools.find(
      (entry: { schoolId: string }) => entry.schoolId === admin.activeSchool.id,
    )
    expect(row).toMatchObject({
      schoolName: 'Oak Ridge School',
      plan: { code: 'starter', name: 'Starter' },
      activeStudents: 0,
      studentLimit: 150,
      subscription: { status: 'TRIAL', readOnly: false },
    })

    // Non-platform users cannot use platform endpoints.
    const forbiddenOverview = await request(app)
      .get('/api/platform/billing/overview')
      .set(auth(admin.accessToken))
    expect(forbiddenOverview.status).toBe(403)
    expect(forbiddenOverview.body.error.code).toBe('FORBIDDEN')

    const created = await createInvoice(admin)
    expect(created.status).toBe(201)
    const invoice = created.body.invoice
    expect(invoice).toMatchObject({
      status: 'OPEN',
      amount: 50000,
      subtotal: 50000,
      discountAmount: 0,
      currency: 'NGN',
      billingCycle: 'TERM',
      plan: { code: 'starter', name: 'Starter' },
      paymentMethod: null,
      paymentReference: null,
      paidAt: null,
    })
    expect(invoice.invoiceNo).toMatch(/^BILL-\d{4}-[A-F0-9]+$/)
    const sub = await getSubscription(admin.activeSchool.id)
    expect(new Date(invoice.periodStart).getTime()).toBe(sub.currentPeriodEnd.getTime())
    expect(new Date(invoice.periodEnd).getTime() - new Date(invoice.periodStart).getTime()).toBe(
      90 * DAY_MS,
    )

    const auditCreated = await testPrisma.auditLog.findFirst({
      where: { action: 'billing.invoice_created', targetId: invoice.id },
    })
    expect(auditCreated?.actorUserId).toBe(admin.user.id)

    // School admin cannot mark invoices paid.
    const schoolMark = await request(app)
      .post(`/api/platform/billing/invoices/${invoice.id}/mark-paid`)
      .set(auth(admin.accessToken))
      .send({ reference: 'TRF-001' })
    expect(schoolMark.status).toBe(403)

    const marked = await request(app)
      .post(`/api/platform/billing/invoices/${invoice.id}/mark-paid`)
      .set(auth(platform.token))
      .send({ reference: 'TRF-001', note: 'Bank transfer confirmed' })
    expect(marked.status).toBe(200)
    expect(marked.body.invoice).toMatchObject({
      status: 'PAID',
      paymentMethod: 'BANK_TRANSFER',
      paymentReference: 'TRF-001',
    })
    expect(marked.body.payment).toMatchObject({
      invoiceId: invoice.id,
      amount: 50000,
      method: 'BANK_TRANSFER',
      status: 'SUCCESS',
      providerRef: 'TRF-001',
      recordedByUserId: platform.id,
      note: 'Bank transfer confirmed',
    })
    expect(marked.body.subscription).toMatchObject({
      status: 'ACTIVE',
      effectiveStatus: 'ACTIVE',
      readOnly: false,
      billingCycle: 'TERM',
      trialEndsAt: null,
      graceEndsAt: null,
    })

    const updatedSub = await getSubscription(admin.activeSchool.id)
    expect(updatedSub.status).toBe('ACTIVE')
    expect(new Date(updatedSub.currentPeriodStart).getTime()).toBe(
      new Date(invoice.periodStart).getTime(),
    )
    expect(new Date(updatedSub.currentPeriodEnd).getTime()).toBe(
      new Date(invoice.periodEnd).getTime(),
    )

    const audits = await testPrisma.auditLog.findMany({
      where: { schoolId: admin.activeSchool.id, action: 'billing.invoice_paid' },
    })
    expect(audits).toHaveLength(1)
    expect(audits[0]!.actorUserId).toBe(platform.id)
    expect(audits[0]!.metadata).toMatchObject({
      invoiceNo: invoice.invoiceNo,
      method: 'BANK_TRANSFER',
      reference: 'TRF-001',
      source: 'bank_transfer',
    })

    // Replaying or marking a non-open invoice is a conflict.
    const replay = await request(app)
      .post(`/api/platform/billing/invoices/${invoice.id}/mark-paid`)
      .set(auth(platform.token))
      .send({ reference: 'TRF-001' })
    expect(replay.status).toBe(409)
    expect(replay.body.error.code).toBe('INVOICE_NOT_OPEN')

    const voidInvoice = await createInvoice(admin)
    await testPrisma.billingInvoice.update({
      where: { id: voidInvoice.body.invoice.id },
      data: { status: 'VOID' },
    })
    const voidMark = await request(app)
      .post(`/api/platform/billing/invoices/${voidInvoice.body.invoice.id}/mark-paid`)
      .set(auth(platform.token))
      .send({})
    expect(voidMark.status).toBe(409)
    expect(voidMark.body.error.code).toBe('INVOICE_NOT_OPEN')

    const summary = await request(app)
      .get(`${base(admin)}/billing`)
      .set(auth(admin.accessToken))
    expect(summary.status).toBe(200)
    expect(summary.body.subscription.status).toBe('ACTIVE')
    expect(
      summary.body.invoices.find((inv: { id: string }) => inv.id === invoice.id),
    ).toMatchObject({ status: 'PAID', paymentMethod: 'BANK_TRANSFER' })
  })

  it('settles billing invoices via Paystack mock initialize/verify and signed webhooks without double extending', async () => {
    const admin = await createAdmin()
    const platform = await createPlatformAdmin()

    const firstInvoice = (await createInvoice(admin)).body.invoice
    const init = await request(app)
      .post('/api/payments/billing/initialize')
      .set(auth(admin.accessToken))
      .send({ invoiceId: firstInvoice.id })
    expect(init.status).toBe(200)
    expect(init.body).toMatchObject({
      invoiceId: firstInvoice.id,
      amount: 50000,
      mock: true,
    })
    const reference = init.body.reference as string
    expect(reference).toMatch(/^SAMBILL-/)
    expect(init.body.authorizationUrl).toBe(
      `${env.APP_URL}/admin/billing/callback?reference=${encodeURIComponent(reference)}&mock=1`,
    )
    const mockTx = getMockPaystackTransaction(reference)
    expect(mockTx).toMatchObject({ amountKobo: 5_000_000, email: 'admin@example.com' })
    // Platform account: billing payments must not use a school subaccount.
    expect(mockTx?.subaccount).toBeUndefined()
    const pending = await testPrisma.billingPayment.findUniqueOrThrow({
      where: { providerRef: reference },
    })
    expect(pending).toMatchObject({
      status: 'PENDING',
      method: 'PAYSTACK',
      amount: 50000,
      invoiceId: firstInvoice.id,
    })

    const verified = await request(app)
      .post('/api/payments/billing/verify')
      .set(auth(admin.accessToken))
      .send({ reference })
    expect(verified.status).toBe(200)
    expect(verified.body).toMatchObject({
      status: 'SUCCESS',
      alreadyProcessed: false,
      payment: { id: pending.id, status: 'SUCCESS', providerRef: reference },
      invoice: { id: firstInvoice.id, status: 'PAID', paymentMethod: 'PAYSTACK' },
      subscription: { status: 'ACTIVE', effectiveStatus: 'ACTIVE', readOnly: false },
    })
    expect(
      await testPrisma.billingPayment.count({ where: { invoiceId: firstInvoice.id } }),
    ).toBe(1)
    const subAfterFirst = await getSubscription(admin.activeSchool.id)
    expect(subAfterFirst.status).toBe('ACTIVE')
    expect(subAfterFirst.currentPeriodEnd.getTime()).toBe(
      new Date(firstInvoice.periodEnd).getTime(),
    )

    // Replaying verification is idempotent and does not extend the period.
    const replayVerify = await request(app)
      .post('/api/payments/billing/verify')
      .set(auth(admin.accessToken))
      .send({ reference })
    expect(replayVerify.status).toBe(200)
    expect(replayVerify.body).toMatchObject({
      status: 'SUCCESS',
      alreadyProcessed: true,
      invoice: { id: firstInvoice.id, status: 'PAID' },
    })
    const subAfterReplay = await getSubscription(admin.activeSchool.id)
    expect(subAfterReplay.currentPeriodEnd.getTime()).toBe(
      new Date(firstInvoice.periodEnd).getTime(),
    )
    expect(
      await testPrisma.auditLog.count({
        where: { action: 'billing.invoice_paid', targetId: firstInvoice.id },
      }),
    ).toBe(1)

    // A second invoice is settled by a valid signed webhook.
    const secondInvoice = (await createInvoice(admin)).body.invoice
    expect(new Date(secondInvoice.periodStart).getTime()).toBe(
      new Date(firstInvoice.periodEnd).getTime(),
    )
    const secondInit = await request(app)
      .post('/api/payments/billing/initialize')
      .set(auth(admin.accessToken))
      .send({ invoiceId: secondInvoice.id })
    expect(secondInit.status).toBe(200)
    const secondRef = secondInit.body.reference as string
    const payload = JSON.stringify({
      event: 'charge.success',
      data: { reference: secondRef, amount: 5_000_000, status: 'success' },
    })
    const sign = (body: string) =>
      createHmac('sha512', env.PAYSTACK_SECRET_KEY).update(body).digest('hex')

    const invalid = await request(app)
      .post('/api/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', 'deadbeef')
      .send(payload)
    expect(invalid.status).toBe(401)
    expect(invalid.body.error.code).toBe('INVALID_SIGNATURE')
    expect(
      (await testPrisma.billingInvoice.findUniqueOrThrow({ where: { id: secondInvoice.id } }))
        .status,
    ).toBe('OPEN')

    const webhook = await request(app)
      .post('/api/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', sign(payload))
      .send(payload)
    expect(webhook.status).toBe(200)
    expect(webhook.body).toMatchObject({ received: true, settled: true, duplicate: false })
    expect(
      (await testPrisma.billingInvoice.findUniqueOrThrow({ where: { id: secondInvoice.id } }))
        .status,
    ).toBe('PAID')
    const subAfterSecond = await getSubscription(admin.activeSchool.id)
    expect(subAfterSecond.currentPeriodEnd.getTime()).toBe(
      new Date(secondInvoice.periodEnd).getTime(),
    )

    const replayWebhook = await request(app)
      .post('/api/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', sign(payload))
      .send(payload)
    expect(replayWebhook.status).toBe(200)
    expect(replayWebhook.body).toMatchObject({ received: true, duplicate: true })
    const subAfterWebhookReplay = await getSubscription(admin.activeSchool.id)
    expect(subAfterWebhookReplay.currentPeriodEnd.getTime()).toBe(
      new Date(secondInvoice.periodEnd).getTime(),
    )

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'billing.invoice_paid', targetId: secondInvoice.id },
    })
    expect(audit?.actorUserId).toBeNull()
    expect(audit?.metadata).toMatchObject({ source: 'webhook', method: 'PAYSTACK' })

    // Platform admin can still inspect the school; non-admin cannot initialize.
    const blockedStaff = await createStaff(admin)
    const blockedInit = await request(app)
      .post('/api/payments/billing/initialize')
      .set(auth(blockedStaff.token))
      .send({ invoiceId: (await createInvoice(admin)).body.invoice.id })
    expect(blockedInit.status).toBe(403)
  })

  it('handles upgrades immediately, schedules downgrades until renewal payment, and toggles cancellation', async () => {
    const admin = await createAdmin()
    const platform = await createPlatformAdmin()

    const upgrade = await request(app)
      .post(`${base(admin)}/billing/change-plan`)
      .set(auth(admin.accessToken))
      .send({ planCode: 'growth' })
    expect(upgrade.status).toBe(200)
    expect(upgrade.body.plan).toMatchObject({ code: 'growth', name: 'Growth' })
    expect(upgrade.body.pendingPlan).toBeNull()
    expect(upgrade.body.subscription.status).toBe('TRIAL')
    expect((await getSubscription(admin.activeSchool.id)).plan.code).toBe('growth')

    const downgrade = await request(app)
      .post(`${base(admin)}/billing/change-plan`)
      .set(auth(admin.accessToken))
      .send({ planCode: 'free' })
    expect(downgrade.status).toBe(200)
    expect(downgrade.body.plan.code).toBe('growth')
    expect(downgrade.body.pendingPlan.code).toBe('free')
    const midTerm = await getSubscription(admin.activeSchool.id)
    expect(midTerm.plan.code).toBe('growth')
    expect(midTerm.pendingPlan?.code).toBe('free')

    const summary = await request(app)
      .get(`${base(admin)}/billing`)
      .set(auth(admin.accessToken))
    expect(summary.status).toBe(200)
    expect(summary.body.plan.code).toBe('growth')
    expect(summary.body.pendingPlan.code).toBe('free')

    // Renewal invoice uses the scheduled plan; paying it applies the downgrade.
    const renewal = await createInvoice(admin)
    expect(renewal.status).toBe(201)
    expect(renewal.body.invoice.plan).toEqual({ code: 'free', name: 'Free' })
    expect(renewal.body.invoice.amount).toBe(0)

    const paid = await request(app)
      .post(`/api/platform/billing/invoices/${renewal.body.invoice.id}/mark-paid`)
      .set(auth(platform.token))
      .send({})
    expect(paid.status).toBe(200)
    const applied = await getSubscription(admin.activeSchool.id)
    expect(applied.plan.code).toBe('free')
    expect(applied.pendingPlanId).toBeNull()
    expect(applied.status).toBe('ACTIVE')

    const planAudits = await testPrisma.auditLog.findMany({
      where: { schoolId: admin.activeSchool.id, action: 'billing.plan_changed' },
      orderBy: { createdAt: 'asc' },
    })
    expect(planAudits.map((entry) => entry.metadata)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ toPlanCode: 'growth', mode: 'immediate' }),
        expect.objectContaining({ toPlanCode: 'free', mode: 'scheduled' }),
      ]),
    )

    const cancel = await request(app)
      .patch(`${base(admin)}/billing/subscription`)
      .set(auth(admin.accessToken))
      .send({ cancelAtPeriodEnd: true })
    expect(cancel.status).toBe(200)
    expect(cancel.body.subscription.cancelAtPeriodEnd).toBe(true)
    expect(
      await testPrisma.auditLog.count({
        where: { schoolId: admin.activeSchool.id, action: 'billing.subscription_updated' },
      }),
    ).toBe(1)
  })

  it('applies discounts, custom pricing, trial extensions and comps through platform controls', async () => {
    const admin = await createAdmin()
    const platform = await createPlatformAdmin()

    const discounted = await request(app)
      .patch(`/api/platform/schools/${admin.activeSchool.id}/billing/pricing`)
      .set(auth(platform.token))
      .send({ discountPercent: 20 })
    expect(discounted.status).toBe(200)
    expect(discounted.body.subscription).toMatchObject({
      discountPercent: 20,
      notes: null,
    })

    const termInvoice = await createInvoice(admin)
    expect(termInvoice.status).toBe(201)
    expect(termInvoice.body.invoice).toMatchObject({
      billingCycle: 'TERM',
      subtotal: 50000,
      discountAmount: 10000,
      amount: 40000,
    })
    const annualInvoice = await createInvoice(admin, { billingCycle: 'ANNUAL' })
    expect(annualInvoice.status).toBe(201)
    expect(annualInvoice.body.invoice).toMatchObject({
      billingCycle: 'ANNUAL',
      subtotal: 500000,
      discountAmount: 100000,
      amount: 400000,
    })

    // Pro is custom-priced and cannot be invoiced until custom pricing is set.
    const pro = await request(app)
      .post(`${base(admin)}/billing/change-plan`)
      .set(auth(admin.accessToken))
      .send({ planCode: 'pro' })
    expect(pro.status).toBe(200)
    expect(pro.body.plan.code).toBe('pro')
    const customRequired = await createInvoice(admin)
    expect(customRequired.status).toBe(409)
    expect(customRequired.body.error.code).toBe('PLAN_CUSTOM_PRICING_REQUIRED')

    const priced = await request(app)
      .patch(`/api/platform/schools/${admin.activeSchool.id}/billing/pricing`)
      .set(auth(platform.token))
      .send({ discountPercent: 0, customPricePerTerm: 30000, notes: 'Founding school' })
    expect(priced.status).toBe(200)
    expect(priced.body.subscription).toMatchObject({
      discountPercent: 0,
      customPricePerTerm: 30000,
      notes: 'Founding school',
    })

    const summary = await request(app)
      .get(`${base(admin)}/billing`)
      .set(auth(admin.accessToken))
    expect(summary.body.plan.code).toBe('pro')
    expect(summary.body.renewalAmount).toEqual({ TERM: 30000, ANNUAL: 300000 })

    const proTerm = await createInvoice(admin)
    expect(proTerm.body.invoice).toMatchObject({
      plan: { code: 'pro', name: 'Pro' },
      billingCycle: 'TERM',
      subtotal: 30000,
      discountAmount: 0,
      amount: 30000,
    })
    const proAnnual = await createInvoice(admin, { billingCycle: 'ANNUAL' })
    expect(proAnnual.body.invoice).toMatchObject({
      billingCycle: 'ANNUAL',
      subtotal: 300000,
      amount: 300000,
    })

    const pricingAudit = await testPrisma.auditLog.findMany({
      where: { schoolId: admin.activeSchool.id, action: 'billing.pricing_updated' },
    })
    expect(pricingAudit.length).toBe(2)

    // School admins cannot call platform pricing or trial controls.
    const schoolAttempt = await request(app)
      .patch(`/api/platform/schools/${admin.activeSchool.id}/billing/pricing`)
      .set(auth(admin.accessToken))
      .send({ discountPercent: 50 })
    expect(schoolAttempt.status).toBe(403)

    // Extend trial and comp subscription.
    const other = await createAdmin('other@example.com', 'Other School')
    const before = await getSubscription(other.activeSchool.id)
    const extended = await request(app)
      .post(`/api/platform/schools/${other.activeSchool.id}/billing/extend-trial`)
      .set(auth(platform.token))
      .send({ days: 5 })
    expect(extended.status).toBe(200)
    expect(extended.body.subscription.status).toBe('TRIAL')
    const afterExtend = await getSubscription(other.activeSchool.id)
    expect(afterExtend.trialEndsAt!.getTime() - before.trialEndsAt!.getTime()).toBe(5 * DAY_MS)
    expect(afterExtend.currentPeriodEnd.getTime()).toBe(afterExtend.trialEndsAt!.getTime())
    expect(
      await testPrisma.auditLog.count({
        where: { schoolId: other.activeSchool.id, action: 'billing.trial_extended' },
      }),
    ).toBe(1)

    const comped = await request(app)
      .post(`/api/platform/schools/${other.activeSchool.id}/billing/comp`)
      .set(auth(platform.token))
      .send({ months: 2 })
    expect(comped.status).toBe(200)
    expect(comped.body.subscription).toMatchObject({
      status: 'ACTIVE',
      effectiveStatus: 'ACTIVE',
      comped: true,
      trialEndsAt: null,
      graceEndsAt: null,
    })
    const afterComp = await getSubscription(other.activeSchool.id)
    expect(afterComp.status).toBe('ACTIVE')
    expect(afterComp.comped).toBe(true)
    const compDays = (afterComp.currentPeriodEnd.getTime() - Date.now()) / DAY_MS
    expect(compDays).toBeGreaterThan(59.9)
    expect(compDays).toBeLessThanOrEqual(60.01)
    expect(
      await testPrisma.auditLog.count({
        where: { schoolId: other.activeSchool.id, action: 'billing.comp_granted' },
      }),
    ).toBe(1)

    const compDefault = await request(app)
      .post(`/api/platform/schools/${other.activeSchool.id}/billing/comp`)
      .set(auth(platform.token))
      .send({})
    expect(compDefault.status).toBe(200)
    const afterDefaultComp = await getSubscription(other.activeSchool.id)
    const defaultCompDays =
      (afterDefaultComp.currentPeriodEnd.getTime() - Date.now()) / DAY_MS
    expect(defaultCompDays).toBeGreaterThan(29.9)
    expect(defaultCompDays).toBeLessThanOrEqual(30.01)
  })

  it('allows writes inside the 7-day past-due grace window but blocks them once in GRACE read-only', async () => {
    const admin = await createAdmin()
    const platform = await createPlatformAdmin()
    const now = Date.now()

    // PAST_DUE inside the 7-day grace window: writes still allowed.
    await testPrisma.subscription.update({
      where: { schoolId: admin.activeSchool.id },
      data: {
        status: 'ACTIVE',
        trialEndsAt: null,
        currentPeriodStart: new Date(now - 12 * DAY_MS),
        currentPeriodEnd: new Date(now - 2 * DAY_MS),
        graceEndsAt: null,
      },
    })
    const pastDue = await request(app)
      .get(`${base(admin)}/billing`)
      .set(auth(admin.accessToken))
    expect(pastDue.status).toBe(200)
    expect(pastDue.body.subscription).toMatchObject({
      status: 'PAST_DUE',
      effectiveStatus: 'PAST_DUE',
      readOnly: false,
    })
    expect(pastDue.body.subscription.graceEndsAt).toEqual(expect.any(String))
    expect((await addStudentViaApi(admin, 'ADM1001')).status).toBe(201)

    // Move past the grace window: sync transitions to GRACE read-only.
    await testPrisma.subscription.update({
      where: { schoolId: admin.activeSchool.id },
      data: {
        status: 'ACTIVE',
        trialEndsAt: null,
        currentPeriodStart: new Date(now - 20 * DAY_MS),
        currentPeriodEnd: new Date(now - 8 * DAY_MS),
        graceEndsAt: null,
      },
    })
    const grace = await request(app)
      .get(`${base(admin)}/billing`)
      .set(auth(admin.accessToken))
    expect(grace.status).toBe(200)
    expect(grace.body.subscription).toMatchObject({
      status: 'GRACE',
      effectiveStatus: 'GRACE',
      readOnly: true,
    })
    expect(grace.body.subscription.graceEndsAt).toEqual(expect.any(String))

    // Mutating school endpoints are blocked with the friendly error.
    const blockedStudent = await addStudentViaApi(admin, 'ADM1002')
    expect(blockedStudent.status).toBe(403)
    expect(blockedStudent.body.error.code).toBe('SUBSCRIPTION_READ_ONLY')
    expect(blockedStudent.body.error.details).toMatchObject({
      status: 'GRACE',
      billingUrl: '/admin/billing',
      graceEndsAt: expect.any(String),
    })
    expect(blockedStudent.body.error.message).toMatch(/read-only/i)

    const blockedPage = await request(app)
      .post(`${base(admin)}/site/pages`)
      .set(auth(admin.accessToken))
      .send({ title: 'Read Only Page' })
    expect(blockedPage.status).toBe(403)
    expect(blockedPage.body.error.code).toBe('SUBSCRIPTION_READ_ONLY')

    const blockedAnnouncement = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(admin.accessToken))
      .send({ scope: 'SCHOOL', title: 'Term notice', body: 'School reopens Monday.' })
    expect(blockedAnnouncement.status).toBe(403)
    expect(blockedAnnouncement.body.error.code).toBe('SUBSCRIPTION_READ_ONLY')

    // Reads and the public site still work.
    const students = await request(app)
      .get(`${base(admin)}/students`)
      .set(auth(admin.accessToken))
    expect(students.status).toBe(200)
    const pages = await request(app)
      .get(`${base(admin)}/site/pages`)
      .set(auth(admin.accessToken))
    expect(pages.status).toBe(200)
    const publicHome = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/pages/home`,
    )
    expect(publicHome.status).toBe(200)

    // Billing writes remain allowed while read-only so the school can recover.
    const changePlan = await request(app)
      .post(`${base(admin)}/billing/change-plan`)
      .set(auth(admin.accessToken))
      .send({ planCode: 'growth' })
    expect(changePlan.status).toBe(200)
    const invoiceRes = await createInvoice(admin)
    expect(invoiceRes.status).toBe(201)
    expect(invoiceRes.body.invoice).toMatchObject({ status: 'OPEN', amount: 120000 })

    const paid = await request(app)
      .post(`/api/platform/billing/invoices/${invoiceRes.body.invoice.id}/mark-paid`)
      .set(auth(platform.token))
      .send({ reference: 'RECOVER-1' })
    expect(paid.status).toBe(200)
    expect(paid.body.subscription).toMatchObject({ status: 'ACTIVE', readOnly: false })

    const resumed = await addStudentViaApi(admin, 'ADM1002')
    expect(resumed.status).toBe(201)
  })

  it('enqueues deduplicated renewal reminders at 14/7/1 days for admins and MGT emails', async () => {
    const admin = await createAdmin()
    const schoolId = admin.activeSchool.id
    const now = new Date()

    await testPrisma.subscription.update({
      where: { schoolId },
      data: {
        status: 'ACTIVE',
        trialEndsAt: null,
        currentPeriodStart: new Date(now.getTime() - 83 * DAY_MS),
        currentPeriodEnd: new Date(now.getTime() + 7 * DAY_MS),
        graceEndsAt: null,
      },
    })
    const end7 = (await getSubscription(schoolId)).currentPeriodEnd

    const first = await scheduleRenewalReminders(now)
    expect(first.created).toBe(1)
    await scheduleRenewalReminders(now)
    let rows = await testPrisma.outboxMessage.findMany({
      where: { schoolId, kind: 'BILLING_REMINDER' },
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      status: 'QUEUED',
      provider: 'EMAIL',
      recipient: 'admin@example.com',
      dedupeKey: `billing_reminder:${schoolId}:${end7.toISOString()}:7:admin@example.com`,
    })
    expect(rows[0]!.payload).toMatchObject({
      schoolId,
      bucket: 7,
      periodEnd: end7.toISOString(),
    })
    expect(rows[0]!.subject).toContain('Starter')
    expect(rows[0]!.body).toContain('/admin/billing')

    // 1-day bucket uses a different periodEnd and remains deduped per key.
    await testPrisma.subscription.update({
      where: { schoolId },
      data: { currentPeriodEnd: new Date(now.getTime() + 1 * DAY_MS) },
    })
    await scheduleRenewalReminders(now)
    await scheduleRenewalReminders(now)
    rows = await testPrisma.outboxMessage.findMany({
      where: { schoolId, kind: 'BILLING_REMINDER' },
      orderBy: { createdAt: 'asc' },
    })
    expect(rows).toHaveLength(2)
    expect(rows.find((row) => (row.payload as { bucket?: number })?.bucket === 1)).toBeTruthy()

    // 14-day bucket also notifies configured MGT emails.
    await testPrisma.schoolNotificationSetting.create({
      data: { schoolId, mgtEmails: ['mgt@oakridge.test'] },
    })
    await testPrisma.subscription.update({
      where: { schoolId },
      data: { currentPeriodEnd: new Date(now.getTime() + 14 * DAY_MS) },
    })
    const bucket14 = await scheduleRenewalReminders(now)
    expect(bucket14.created).toBe(2)
    await scheduleRenewalReminders(now)
    rows = await testPrisma.outboxMessage.findMany({
      where: { schoolId, kind: 'BILLING_REMINDER' },
    })
    expect(rows).toHaveLength(4)
    const bucket14Rows = rows.filter(
      (row) => (row.payload as { bucket?: number })?.bucket === 14,
    )
    expect(bucket14Rows.map((row) => row.recipient).sort()).toEqual([
      'admin@example.com',
      'mgt@oakridge.test',
    ])

    // Subscriptions outside the reminder window are ignored.
    await testPrisma.subscription.update({
      where: { schoolId },
      data: { currentPeriodEnd: new Date(now.getTime() + 40 * DAY_MS) },
    })
    const none = await scheduleRenewalReminders(now)
    expect(none.created).toBe(0)
  })

  it('enforces billing role guards and tenant isolation across schools and payment endpoints', async () => {
    const adminA = await createAdmin('admina@example.com', 'School A')
    const adminB = await createAdmin('adminb@example.com', 'School B')
    const staffA = await createStaff(adminA)
    const studentA = await createStudentUser(adminA)
    const platform = await createPlatformAdmin()

    // Staff and students cannot access billing administration.
    for (const session of [staffA, studentA]) {
      const getBilling = await request(app)
        .get(`${base(adminA)}/billing`)
        .set(auth(session.token))
      expect(getBilling.status).toBe(403)
      expect(getBilling.body.error.code).toBe('FORBIDDEN')
      const invoice = await request(app)
        .post(`${base(adminA)}/billing/invoices`)
        .set(auth(session.token))
        .send({})
      expect(invoice.status).toBe(403)
    }

    // Unauthenticated requests are rejected; public plans stay public.
    expect((await request(app).get(`${base(adminA)}/billing`)).status).toBe(401)
    expect((await request(app).post(`${base(adminA)}/billing/invoices`).send({})).status).toBe(401)

    // Platform admin does not gain school membership implicitly.
    const platformOnSchool = await request(app)
      .get(`${base(adminA)}/billing`)
      .set(auth(platform.token))
    expect(platformOnSchool.status).toBe(403)

    // Cross-school invoice access is blocked for initialize and verify.
    const invoiceA = (await createInvoice(adminA)).body.invoice
    const crossInit = await request(app)
      .post('/api/payments/billing/initialize')
      .set(auth(adminB.accessToken))
      .send({ invoiceId: invoiceA.id })
    expect(crossInit.status).toBe(403)

    const ownInit = await request(app)
      .post('/api/payments/billing/initialize')
      .set(auth(adminA.accessToken))
      .send({ invoiceId: invoiceA.id })
    expect(ownInit.status).toBe(200)
    const crossVerify = await request(app)
      .post('/api/payments/billing/verify')
      .set(auth(adminB.accessToken))
      .send({ reference: ownInit.body.reference })
    expect(crossVerify.status).toBe(403)

    const crossBilling = await request(app)
      .get(`${base(adminA)}/billing`)
      .set(auth(adminB.accessToken))
    expect(crossBilling.status).toBe(403)

    const overview = await request(app)
      .get('/api/platform/billing/overview')
      .set(auth(platform.token))
    expect(overview.status).toBe(200)
    expect(
      overview.body.schools.find(
        (entry: { schoolId: string }) => entry.schoolId === adminB.activeSchool.id,
      ),
    ).toMatchObject({ schoolName: 'School B', subscription: { status: 'TRIAL' } })

    // Plans remain seeded idempotently after repeated calls.
    await ensureDefaultPlans()
    await ensureDefaultPlans()
    expect(await testPrisma.plan.count()).toBe(4)
  })
})
