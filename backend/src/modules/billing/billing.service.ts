import { randomBytes } from 'node:crypto'
import {
  Prisma,
  type BillingCycle,
  type BillingInvoiceStatus,
  type BillingPayment,
  type BillingPaymentMethod,
  type Plan,
  type Subscription,
  type SubscriptionStatus,
} from '@prisma/client'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { getSmsUsageSummary } from '../../lib/notifications/usage.js'
import { buildBillingReminderTemplate } from '../../lib/notifications/templates.js'
import { getPaymentProvider } from '../../lib/payments/index.js'
import { prisma } from '../../lib/prisma.js'
import {
  asRecord,
  ensureDefaultPlans,
  getStarterPlan,
  listPublicPlans,
  normalizePlanFeatures,
  PLACEHOLDER_PRICING_NOTE,
  serializePlan,
  type Db,
  type PlanPublic,
} from './billing.plans.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** PLACEHOLDER DURATIONS — awaiting configurable academic/billing calendars. */
export const TRIAL_DAYS = 14
export const GRACE_DAYS = 7
export const TERM_DAYS = 90
export const ANNUAL_DAYS = 365
/** PLACEHOLDER: custom per-term pricing bills annual as 10 terms (2 months free). */
const ANNUAL_TERM_MULTIPLIER = 10
const REMINDER_BUCKETS = [14, 7, 1] as const

export type SubscriptionWithPlans = Prisma.SubscriptionGetPayload<{
  include: { plan: true; pendingPlan: true }
}>
export type InvoiceWithPlan = Prisma.BillingInvoiceGetPayload<{ include: { plan: true } }>

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS)
}

function addMonths30(date: Date, months: number): Date {
  return addDays(date, months * 30)
}

export function isSubscriptionReadOnly(subscription: { status: SubscriptionStatus }): boolean {
  return subscription.status === 'GRACE' || subscription.status === 'CANCELED'
}

/**
 * Ensures a school has a subscription row. Existing schools created before
 * Phase 7 are backfilled additively as a 14-day TRIAL on the Starter plan.
 */
export async function ensureSchoolSubscription(
  schoolId: string,
  db: Db = prisma,
  now: Date = new Date(),
  planCode?: string,
): Promise<Subscription> {
  const existing = await db.subscription.findUnique({ where: { schoolId } })
  if (existing) return existing

  const plans = await ensureDefaultPlans(db)
  const requested = planCode ? plans[planCode.trim().toLowerCase()] : undefined
  const selected =
    requested && requested.isActive && requested.isPublic && !requested.isCustomPricing
      ? requested
      : await getStarterPlan(db)
  const trialEndsAt = addDays(now, TRIAL_DAYS)
  try {
    return await db.subscription.create({
      data: {
        schoolId,
        planId: selected.id,
        status: 'TRIAL',
        billingCycle: 'TERM',
        currentPeriodStart: now,
        currentPeriodEnd: trialEndsAt,
        trialEndsAt,
      },
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return db.subscription.findUniqueOrThrow({ where: { schoolId } })
    }
    throw error
  }
}

/**
 * Applies time-based lifecycle transitions and persists them:
 * - TRIAL past trialEndsAt -> PAST_DUE with a 7-day grace window
 * - ACTIVE past currentPeriodEnd -> PAST_DUE with a 7-day grace window
 * - PAST_DUE past graceEndsAt -> GRACE (read-only)
 */
export async function syncSubscriptionState(
  schoolId: string,
  now: Date = new Date(),
): Promise<SubscriptionWithPlans> {
  await ensureSchoolSubscription(schoolId, prisma, now)
  const sub = await prisma.subscription.findUniqueOrThrow({
    where: { schoolId },
    include: { plan: true, pendingPlan: true },
  })

  let status: SubscriptionStatus = sub.status
  let graceEndsAt = sub.graceEndsAt

  const trialAnchor = sub.trialEndsAt ?? sub.currentPeriodEnd
  if (status === 'TRIAL') {
    if (trialAnchor.getTime() < now.getTime()) {
      status = 'PAST_DUE'
      graceEndsAt = graceEndsAt ?? addDays(trialAnchor, GRACE_DAYS)
    }
  } else if (status === 'ACTIVE') {
    if (sub.currentPeriodEnd.getTime() < now.getTime()) {
      status = 'PAST_DUE'
      graceEndsAt = graceEndsAt ?? addDays(sub.currentPeriodEnd, GRACE_DAYS)
    }
  }

  if (status === 'PAST_DUE') {
    const effectiveGrace = graceEndsAt ?? addDays(sub.trialEndsAt ?? sub.currentPeriodEnd, GRACE_DAYS)
    if (now.getTime() > effectiveGrace.getTime()) {
      status = 'GRACE'
      graceEndsAt = effectiveGrace
    }
  }

  const statusChanged = status !== sub.status
  const graceChanged =
    (graceEndsAt?.getTime() ?? null) !== (sub.graceEndsAt?.getTime() ?? null)
  if (!statusChanged && !graceChanged) return sub

  await prisma.subscription.update({
    where: { id: sub.id },
    data: { status, graceEndsAt },
  })
  return prisma.subscription.findUniqueOrThrow({
    where: { id: sub.id },
    include: { plan: true, pendingPlan: true },
  })
}

export function serializeSubscription(subscription: Subscription) {
  return {
    id: subscription.id,
    status: subscription.status,
    effectiveStatus: subscription.status,
    readOnly: isSubscriptionReadOnly(subscription),
    billingCycle: subscription.billingCycle,
    currentPeriodStart: subscription.currentPeriodStart,
    currentPeriodEnd: subscription.currentPeriodEnd,
    trialEndsAt: subscription.trialEndsAt,
    graceEndsAt: subscription.graceEndsAt,
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    discountPercent: subscription.discountPercent,
    customPricePerTerm: subscription.customPricePerTerm,
    comped: subscription.comped,
    notes: subscription.notes,
  }
}

export function serializeInvoice(invoice: InvoiceWithPlan) {
  return {
    id: invoice.id,
    invoiceNo: invoice.invoiceNo,
    schoolId: invoice.schoolId,
    subscriptionId: invoice.subscriptionId,
    status: invoice.status,
    amount: invoice.amount,
    subtotal: invoice.subtotal,
    discountAmount: invoice.discountAmount,
    currency: invoice.currency,
    billingCycle: invoice.billingCycle,
    periodStart: invoice.periodStart,
    periodEnd: invoice.periodEnd,
    issuedAt: invoice.issuedAt,
    dueAt: invoice.dueAt,
    paidAt: invoice.paidAt,
    paymentMethod: invoice.paymentMethod,
    paymentReference: invoice.paymentReference,
    notes: invoice.notes,
    plan: invoice.plan ? { code: invoice.plan.code, name: invoice.plan.name } : null,
  }
}

export function serializeBillingPayment(payment: BillingPayment) {
  return {
    id: payment.id,
    schoolId: payment.schoolId,
    invoiceId: payment.invoiceId,
    amount: payment.amount,
    method: payment.method,
    status: payment.status,
    providerRef: payment.providerRef,
    paidAt: payment.paidAt,
    recordedByUserId: payment.recordedByUserId,
    note: payment.note,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  }
}

export type InvoiceAmounts = {
  subtotal: number
  discountAmount: number
  amount: number
}

export function computeInvoiceAmount(
  plan: Pick<Plan, 'pricePerTerm' | 'pricePerYear' | 'isCustomPricing'>,
  billingCycle: BillingCycle,
  options: { customPricePerTerm?: number | null; discountPercent?: number } = {},
): InvoiceAmounts | null {
  const custom = options.customPricePerTerm ?? null
  if (plan.isCustomPricing && custom == null) return null

  let base: number
  if (custom != null) {
    base =
      billingCycle === 'ANNUAL' ? custom * ANNUAL_TERM_MULTIPLIER : custom
  } else {
    base = billingCycle === 'ANNUAL' ? plan.pricePerYear : plan.pricePerTerm
  }
  const discountPercent = Math.min(100, Math.max(0, options.discountPercent ?? 0))
  const discountAmount = Math.round((base * discountPercent) / 100)
  return {
    subtotal: base,
    discountAmount,
    amount: base - discountAmount,
  }
}

function renewalAmountFor(
  plan: Pick<Plan, 'code' | 'name' | 'pricePerTerm' | 'pricePerYear' | 'isCustomPricing'>,
  subscription: Pick<Subscription, 'discountPercent' | 'customPricePerTerm'>,
  cycle: BillingCycle,
): number {
  const amounts = computeInvoiceAmount(plan, cycle, {
    customPricePerTerm: subscription.customPricePerTerm,
    discountPercent: subscription.discountPercent,
  })
  return amounts?.amount ?? 0
}

export async function getPublicPlans() {
  const plans = await listPublicPlans()
  return {
    plans,
    pricingPlaceholder: true as const,
    pricingNote: PLACEHOLDER_PRICING_NOTE,
  }
}

export async function getBillingSummary(schoolId: string) {
  await ensureDefaultPlans()
  const subscription = await syncSubscriptionState(schoolId)
  const [plans, invoices, activeStudents] = await Promise.all([
    listPublicPlans(),
    prisma.billingInvoice.findMany({
      where: { schoolId },
      include: { plan: true },
      orderBy: [{ issuedAt: 'desc' }],
      take: 100,
    }),
    prisma.studentProfile.count({ where: { schoolId, status: 'ACTIVE' } }),
  ])

  const plan = subscription.plan
  const smsUsage = await getSmsUsageSummary(schoolId, {
    allowance: normalizePlanFeatures(plan.features).smsCreditsAllowance,
  })
  const now = new Date()
  const renewalEnd =
    subscription.status === 'TRIAL'
      ? (subscription.trialEndsAt ?? subscription.currentPeriodEnd)
      : subscription.currentPeriodEnd
  const daysUntilRenewal = Math.max(
    0,
    Math.ceil((renewalEnd.getTime() - now.getTime()) / DAY_MS),
  )
  const usagePercent =
    plan.studentMax != null && plan.studentMax > 0
      ? Math.round((activeStudents / plan.studentMax) * 100)
      : null

  return {
    plan: serializePlan(plan),
    pendingPlan: subscription.pendingPlan ? serializePlan(subscription.pendingPlan) : null,
    subscription: serializeSubscription(subscription),
    usage: {
      activeStudents,
      studentLimit: plan.studentMax,
      studentUsagePercent: usagePercent,
      smsSentThisMonth: smsUsage.smsSentThisMonth,
      smsAllowance: smsUsage.smsAllowance,
    },
    plans,
    invoices: invoices.map(serializeInvoice),
    pricingNote: PLACEHOLDER_PRICING_NOTE,
    renewalAmount: {
      TERM: renewalAmountFor(plan, subscription, 'TERM'),
      ANNUAL: renewalAmountFor(plan, subscription, 'ANNUAL'),
    },
    daysUntilRenewal,
  }
}

export type CreateRenewalInvoiceInput = {
  planCode?: string
  billingCycle?: BillingCycle
}

export async function createRenewalInvoice(
  schoolId: string,
  actorUserId: string,
  input: CreateRenewalInvoiceInput,
) {
  await ensureDefaultPlans()
  const subscription = await syncSubscriptionState(schoolId)

  let plan: Plan = subscription.pendingPlan ?? subscription.plan
  if (input.planCode) {
    const selected = await prisma.plan.findUnique({ where: { code: input.planCode } })
    if (!selected || !selected.isActive) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found')
    }
    plan = selected
  }

  const billingCycle: BillingCycle = input.billingCycle ?? subscription.billingCycle
  const amounts = computeInvoiceAmount(plan, billingCycle, {
    customPricePerTerm: subscription.customPricePerTerm,
    discountPercent: subscription.discountPercent,
  })
  if (!amounts) {
    throw new AppError(
      409,
      'PLAN_CUSTOM_PRICING_REQUIRED',
      'Contact SAM to configure pricing for this plan',
    )
  }

  const now = new Date()
  const periodStart =
    subscription.currentPeriodEnd.getTime() > now.getTime()
      ? subscription.currentPeriodEnd
      : now
  const periodEnd = addDays(
    periodStart,
    billingCycle === 'ANNUAL' ? ANNUAL_DAYS : TERM_DAYS,
  )

  let invoiceNo = ''
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `BILL-${now.getUTCFullYear()}-${randomBytes(4)
      .toString('hex')
      .toUpperCase()}`
    const clash = await prisma.billingInvoice.findUnique({
      where: { invoiceNo: candidate },
      select: { id: true },
    })
    if (!clash) {
      invoiceNo = candidate
      break
    }
  }
  if (!invoiceNo) {
    throw new AppError(500, 'INVOICE_NUMBER_GENERATION_FAILED', 'Could not allocate an invoice number')
  }

  const invoice = await prisma.$transaction(async (tx) => {
    const created = await tx.billingInvoice.create({
      data: {
        schoolId,
        subscriptionId: subscription.id,
        invoiceNo,
        planId: plan.id,
        status: 'OPEN',
        amount: amounts.amount,
        subtotal: amounts.subtotal,
        discountAmount: amounts.discountAmount,
        billingCycle,
        periodStart,
        periodEnd,
        dueAt: periodStart,
      },
      include: { plan: true },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'billing.invoice_created',
      targetType: 'BillingInvoice',
      targetId: created.id,
      metadata: {
        invoiceNo,
        amount: amounts.amount,
        billingCycle,
        planCode: plan.code,
        periodStart: periodStart.toISOString(),
        periodEnd: periodEnd.toISOString(),
      },
    })
    return created
  })

  return { invoice: serializeInvoice(invoice) }
}

export type MarkInvoicePaidInput = {
  method: BillingPaymentMethod
  reference?: string | null
  amount?: number
  paidAt?: Date
  recordedByUserId?: string | null
  note?: string | null
  source?: string
}

export async function markInvoicePaid(invoiceId: string, data: MarkInvoicePaidInput) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.billingInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        plan: true,
        subscription: { include: { plan: true, pendingPlan: true } },
      },
    })
    if (!invoice) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found')
    }

    const reference = data.reference?.trim() || null

    if (invoice.status === 'PAID') {
      if (reference && invoice.paymentReference === reference) {
        const payment =
          (await tx.billingPayment.findFirst({
            where: { invoiceId: invoice.id, providerRef: reference },
          })) ??
          (await tx.billingPayment.findFirst({
            where: { invoiceId: invoice.id, status: 'SUCCESS' },
            orderBy: { createdAt: 'desc' },
          }))
        return {
          alreadyProcessed: true,
          invoice: invoice as InvoiceWithPlan,
          payment: payment as BillingPayment,
          subscription: invoice.subscription,
        }
      }
      throw new AppError(409, 'INVOICE_NOT_OPEN', 'This invoice is no longer open for payment')
    }
    if (invoice.status !== 'OPEN') {
      throw new AppError(409, 'INVOICE_NOT_OPEN', 'This invoice is no longer open for payment')
    }

    const paidAt = data.paidAt ?? new Date()
    const amount = data.amount ?? invoice.amount
    let payment: BillingPayment
    const existing = reference
      ? await tx.billingPayment.findUnique({ where: { providerRef: reference } })
      : null
    if (existing) {
      if (existing.invoiceId !== invoice.id) {
        throw new AppError(
          409,
          'PAYMENT_REFERENCE_CONFLICT',
          'Payment reference already belongs to another invoice',
        )
      }
      if (existing.status === 'SUCCESS') {
        payment = existing
      } else {
        payment = await tx.billingPayment.update({
          where: { id: existing.id },
          data: {
            status: 'SUCCESS',
            paidAt,
            method: data.method,
            amount,
            recordedByUserId: data.recordedByUserId ?? existing.recordedByUserId,
            note: data.note ?? existing.note,
          },
        })
      }
    } else {
      payment = await tx.billingPayment.create({
        data: {
          schoolId: invoice.schoolId,
          invoiceId: invoice.id,
          amount,
          method: data.method,
          status: 'SUCCESS',
          providerRef: reference,
          paidAt,
          recordedByUserId: data.recordedByUserId ?? null,
          note: data.note ?? null,
        },
      })
    }

    await tx.billingInvoice.update({
      where: { id: invoice.id },
      data: {
        status: 'PAID',
        paidAt,
        paymentMethod: data.method,
        paymentReference: reference ?? invoice.paymentReference,
      },
    })

    const subscription = invoice.subscription
    const nextPlanId = subscription.pendingPlanId ?? invoice.planId ?? subscription.planId
    const updatedSubscription = await tx.subscription.update({
      where: { id: subscription.id },
      data: {
        planId: nextPlanId,
        pendingPlanId: null,
        status: 'ACTIVE',
        currentPeriodStart: invoice.periodStart,
        currentPeriodEnd: invoice.periodEnd,
        trialEndsAt: null,
        graceEndsAt: null,
        cancelAtPeriodEnd: false,
      },
      include: { plan: true, pendingPlan: true },
    })

    await recordAudit(tx, {
      schoolId: invoice.schoolId,
      actorUserId: data.recordedByUserId ?? null,
      action: 'billing.invoice_paid',
      targetType: 'BillingInvoice',
      targetId: invoice.id,
      metadata: {
        invoiceNo: invoice.invoiceNo,
        amount,
        method: data.method,
        reference,
        invoicePlanCode: invoice.plan?.code ?? null,
        planCode: updatedSubscription.plan.code,
        source: data.source ?? 'manual',
      },
    })
    await recordAudit(tx, {
      schoolId: invoice.schoolId,
      actorUserId: data.recordedByUserId ?? null,
      action: 'billing.subscription_activated',
      targetType: 'Subscription',
      targetId: updatedSubscription.id,
      metadata: {
        planCode: updatedSubscription.plan.code,
        status: updatedSubscription.status,
        currentPeriodEnd: updatedSubscription.currentPeriodEnd.toISOString(),
      },
    })

    const updatedInvoice = await tx.billingInvoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: { plan: true },
    })
    return {
      alreadyProcessed: false,
      invoice: updatedInvoice,
      payment,
      subscription: updatedSubscription,
    }
  })
}

export async function markInvoicePaidManual(
  invoiceId: string,
  actorUserId: string,
  input: { amount?: number; reference?: string; note?: string },
) {
  const invoice = await prisma.billingInvoice.findUnique({
    where: { id: invoiceId },
    select: { id: true, status: true, amount: true },
  })
  if (!invoice) {
    throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found')
  }
  if (invoice.status !== 'OPEN') {
    throw new AppError(409, 'INVOICE_NOT_OPEN', 'This invoice is no longer open for payment')
  }
  if (input.amount !== undefined && input.amount !== invoice.amount) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      {
        path: 'amount',
        message: `Amount must match the invoice total (${invoice.amount})`,
      },
    ])
  }
  const settled = await markInvoicePaid(invoiceId, {
    method: 'BANK_TRANSFER',
    reference: input.reference,
    amount: input.amount,
    note: input.note,
    paidAt: new Date(),
    recordedByUserId: actorUserId,
    source: 'bank_transfer',
  })
  if (!settled.payment) {
    throw new AppError(500, 'PAYMENT_RECORD_MISSING', 'Payment could not be recorded')
  }
  return {
    invoice: serializeInvoice(settled.invoice),
    payment: serializeBillingPayment(settled.payment),
    subscription: serializeSubscription(settled.subscription),
  }
}

export async function changePlan(schoolId: string, actorUserId: string, planCode: string) {
  await ensureDefaultPlans()
  const subscription = await syncSubscriptionState(schoolId)
  const target = await prisma.plan.findUnique({ where: { code: planCode } })
  if (!target || !target.isActive) {
    throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found')
  }

  if (target.id === subscription.planId) {
    if (!subscription.pendingPlanId) {
      return {
        subscription: serializeSubscription(subscription),
        plan: serializePlan(subscription.plan),
        pendingPlan: null,
      }
    }
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.subscription.update({
        where: { id: subscription.id },
        data: { pendingPlanId: null },
        include: { plan: true, pendingPlan: true },
      })
      await recordAudit(tx, {
        schoolId,
        actorUserId,
        action: 'billing.plan_changed',
        targetType: 'Subscription',
        targetId: subscription.id,
        metadata: {
          fromPlanCode: subscription.plan.code,
          toPlanCode: target.code,
          mode: 'pending_cleared',
        },
      })
      return result
    })
    return {
      subscription: serializeSubscription(updated),
      plan: serializePlan(updated.plan),
      pendingPlan: null,
    }
  }

  if (target.id === subscription.pendingPlanId) {
    return {
      subscription: serializeSubscription(subscription),
      plan: serializePlan(subscription.plan),
      pendingPlan: subscription.pendingPlan ? serializePlan(subscription.pendingPlan) : null,
    }
  }

  const isUpgrade = target.sortOrder > subscription.plan.sortOrder
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.subscription.update({
      where: { id: subscription.id },
      data: isUpgrade
        ? { planId: target.id, pendingPlanId: null }
        : { pendingPlanId: target.id },
      include: { plan: true, pendingPlan: true },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'billing.plan_changed',
      targetType: 'Subscription',
      targetId: subscription.id,
      metadata: {
        fromPlanCode: subscription.plan.code,
        toPlanCode: target.code,
        mode: isUpgrade ? 'immediate' : 'scheduled',
      },
    })
    return result
  })

  return {
    subscription: serializeSubscription(updated),
    plan: serializePlan(updated.plan),
    pendingPlan: updated.pendingPlan ? serializePlan(updated.pendingPlan) : null,
  }
}

export async function updateSubscription(
  schoolId: string,
  actorUserId: string,
  input: { cancelAtPeriodEnd?: boolean },
) {
  const subscription = await syncSubscriptionState(schoolId)
  if (input.cancelAtPeriodEnd === undefined) {
    return { subscription: serializeSubscription(subscription) }
  }
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.subscription.update({
      where: { id: subscription.id },
      data: { cancelAtPeriodEnd: input.cancelAtPeriodEnd },
      include: { plan: true, pendingPlan: true },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'billing.subscription_updated',
      targetType: 'Subscription',
      targetId: subscription.id,
      metadata: { cancelAtPeriodEnd: input.cancelAtPeriodEnd },
    })
    return result
  })
  return { subscription: serializeSubscription(updated) }
}

async function assertBillingAdmin(userId: string, schoolId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_schoolId: { userId, schoolId } },
    include: {
      school: { select: { status: true, slug: true } },
      user: { select: { email: true } },
    },
  })
  if (
    !membership ||
    membership.status !== 'ACTIVE' ||
    membership.school.status !== 'ACTIVE'
  ) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this school')
  }
  if (membership.role !== 'SCHOOL_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'Only school admins can manage billing')
  }
  return membership
}

export async function initializeBillingPayment(actorUserId: string, invoiceId: string) {
  const invoice = await prisma.billingInvoice.findUnique({
    where: { id: invoiceId },
    include: { school: { select: { id: true, status: true, slug: true } } },
  })
  if (!invoice) {
    throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found')
  }
  const membership = await assertBillingAdmin(actorUserId, invoice.schoolId)
  if (invoice.status !== 'OPEN') {
    throw new AppError(409, 'INVOICE_NOT_OPEN', 'This invoice is no longer open for payment')
  }
  if (invoice.amount <= 0) {
    throw new AppError(409, 'INVOICE_NOT_PAYABLE', 'This invoice does not require payment')
  }

  let reference = ''
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `SAMBILL-${randomBytes(5).toString('hex').toUpperCase()}`
    const clash = await prisma.billingPayment.findUnique({
      where: { providerRef: candidate },
      select: { id: true },
    })
    if (!clash) {
      reference = candidate
      break
    }
  }
  if (!reference) {
    throw new AppError(500, 'REFERENCE_GENERATION_FAILED', 'Could not allocate a payment reference')
  }

  const payment = await prisma.billingPayment.create({
    data: {
      schoolId: invoice.schoolId,
      invoiceId: invoice.id,
      amount: invoice.amount,
      method: 'PAYSTACK',
      status: 'PENDING',
      providerRef: reference,
    },
  })

  const email =
    membership.user.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(membership.user.email)
      ? membership.user.email
      : `billing@${invoice.school.slug}.sam.local`
  const callbackUrl = `${env.APP_URL.replace(/\/+$/, '')}/admin/billing/callback`
  const provider = getPaymentProvider()

  try {
    const initialized = await provider.initializeTransaction({
      email,
      amountKobo: invoice.amount * 100,
      reference,
      callbackUrl,
      metadata: {
        kind: 'BILLING',
        invoiceId: invoice.id,
        schoolId: invoice.schoolId,
      },
    })
    await recordAudit(prisma, {
      schoolId: invoice.schoolId,
      actorUserId,
      action: 'billing.payment_initialized',
      targetType: 'BillingPayment',
      targetId: payment.id,
      metadata: {
        invoiceId: invoice.id,
        reference,
        amount: invoice.amount,
        mock: env.PAYSTACK_MODE !== 'live',
      },
    })
    return {
      authorizationUrl: initialized.authorizationUrl,
      reference,
      amount: invoice.amount,
      invoiceId: invoice.id,
      mock: env.PAYSTACK_MODE !== 'live',
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Payment initialization failed'
    await prisma.billingPayment.update({
      where: { id: payment.id },
      data: { status: 'FAILED', note: `Initialization failed: ${message}`.slice(0, 500) },
    })
    if (error instanceof AppError) throw error
    throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Could not start the payment. Please try again.')
  }
}

async function loadInvoiceForPayment(invoiceId: string): Promise<InvoiceWithPlan> {
  return prisma.billingInvoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: { plan: true },
  })
}

export async function verifyBillingPayment(actorUserId: string, reference: string) {
  const payment = await prisma.billingPayment.findUnique({
    where: { providerRef: reference },
  })
  if (!payment || payment.method !== 'PAYSTACK') {
    throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found')
  }
  await assertBillingAdmin(actorUserId, payment.schoolId)

  const currentSubscription = async () =>
    serializeSubscription(await syncSubscriptionState(payment.schoolId))

  if (payment.status === 'SUCCESS') {
    return {
      status: 'SUCCESS' as const,
      alreadyProcessed: true,
      payment: serializeBillingPayment(payment),
      invoice: serializeInvoice(await loadInvoiceForPayment(payment.invoiceId)),
      subscription: await currentSubscription(),
    }
  }
  if (payment.status === 'FAILED') {
    return {
      status: 'FAILED' as const,
      alreadyProcessed: false,
      payment: serializeBillingPayment(payment),
      invoice: serializeInvoice(await loadInvoiceForPayment(payment.invoiceId)),
      subscription: await currentSubscription(),
    }
  }

  const provider = getPaymentProvider()
  const verification = await provider.verifyTransaction(reference)

  if (verification.status === 'success') {
    const expectedKobo = payment.amount * 100
    if (verification.amountKobo !== null && verification.amountKobo !== expectedKobo) {
      await prisma.$transaction(async (tx) => {
        await tx.billingPayment.updateMany({
          where: { id: payment.id, status: 'PENDING' },
          data: {
            status: 'FAILED',
            note: `Amount mismatch: expected ${expectedKobo} kobo, provider reported ${verification.amountKobo} kobo`,
          },
        })
        await recordAudit(tx, {
          schoolId: payment.schoolId,
          actorUserId,
          action: 'billing.payment_failed',
          targetType: 'BillingPayment',
          targetId: payment.id,
          metadata: {
            invoiceId: payment.invoiceId,
            reference,
            expectedKobo,
            providerAmountKobo: verification.amountKobo,
            source: 'verify',
          },
        })
      })
      const failed = await prisma.billingPayment.findUniqueOrThrow({ where: { id: payment.id } })
      return {
        status: 'FAILED' as const,
        alreadyProcessed: false,
        payment: serializeBillingPayment(failed),
        invoice: serializeInvoice(await loadInvoiceForPayment(payment.invoiceId)),
        subscription: await currentSubscription(),
      }
    }

    const settled = await markInvoicePaid(payment.invoiceId, {
      method: 'PAYSTACK',
      reference,
      amount: payment.amount,
      paidAt: new Date(),
      recordedByUserId: actorUserId,
      source: 'verify',
    })
    return {
      status: 'SUCCESS' as const,
      alreadyProcessed: settled.alreadyProcessed,
      payment: serializeBillingPayment(settled.payment),
      invoice: serializeInvoice(settled.invoice),
      subscription: serializeSubscription(settled.subscription),
    }
  }

  if (verification.status === 'failed') {
    await prisma.$transaction(async (tx) => {
      await tx.billingPayment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: {
          status: 'FAILED',
          note: `Payment verification failed (${verification.rawStatus ?? 'failed'})`,
        },
      })
      await recordAudit(tx, {
        schoolId: payment.schoolId,
        actorUserId,
        action: 'billing.payment_failed',
        targetType: 'BillingPayment',
        targetId: payment.id,
        metadata: { invoiceId: payment.invoiceId, reference, source: 'verify' },
      })
    })
    const failed = await prisma.billingPayment.findUniqueOrThrow({ where: { id: payment.id } })
    return {
      status: 'FAILED' as const,
      alreadyProcessed: false,
      payment: serializeBillingPayment(failed),
      invoice: serializeInvoice(await loadInvoiceForPayment(payment.invoiceId)),
      subscription: await currentSubscription(),
    }
  }

  return {
    status: 'PENDING' as const,
    alreadyProcessed: false,
    payment: serializeBillingPayment(payment),
    invoice: serializeInvoice(await loadInvoiceForPayment(payment.invoiceId)),
    subscription: await currentSubscription(),
  }
}

// ---------------------------------------------------------------------------
// Platform admin billing controls
// ---------------------------------------------------------------------------

export async function getPlatformBillingOverview() {
  await ensureDefaultPlans()
  const [schools, counts] = await Promise.all([
    prisma.school.findMany({
      orderBy: [{ createdAt: 'asc' }],
      include: { subscription: { include: { plan: true, pendingPlan: true } } },
    }),
    prisma.studentProfile.groupBy({
      by: ['schoolId'],
      where: { status: 'ACTIVE' },
      _count: { _all: true },
    }),
  ])
  const countMap = new Map(counts.map((row) => [row.schoolId, row._count._all]))
  const syncedSchools = await Promise.all(
    schools.map(async (school) => {
      if (!school.subscription) return school
      const subscription = await syncSubscriptionState(school.id)
      return { ...school, subscription }
    }),
  )
  return {
    schools: syncedSchools.map((school) => {
      const subscription = school.subscription
      return {
        schoolId: school.id,
        schoolName: school.name,
        slug: school.slug,
        plan: subscription ? { code: subscription.plan.code, name: subscription.plan.name } : null,
        subscription: subscription ? serializeSubscription(subscription) : null,
        activeStudents: countMap.get(school.id) ?? 0,
        studentLimit: subscription?.plan.studentMax ?? null,
      }
    }),
  }
}

export async function listPlatformBillingInvoices(query: {
  status?: BillingInvoiceStatus
  schoolId?: string
  page: number
  pageSize: number
}) {
  const where: Prisma.BillingInvoiceWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.schoolId ? { schoolId: query.schoolId } : {}),
  }
  const [total, invoices] = await Promise.all([
    prisma.billingInvoice.count({ where }),
    prisma.billingInvoice.findMany({
      where,
      include: {
        plan: true,
        school: { select: { id: true, name: true, slug: true } },
      },
      orderBy: [{ issuedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ])

  return {
    invoices: invoices.map((invoice) => ({
      ...serializeInvoice(invoice),
      school: invoice.school,
    })),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
  }
}

async function requireSchool(schoolId: string) {
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true } })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
}

export async function extendTrial(schoolId: string, actorUserId: string, days: number) {
  await requireSchool(schoolId)
  const subscription = await syncSubscriptionState(schoolId)
  const now = new Date()
  const base =
    subscription.trialEndsAt && subscription.trialEndsAt.getTime() > now.getTime()
      ? subscription.trialEndsAt
      : now
  const trialEndsAt = addDays(base, days)
  const nextStatus: SubscriptionStatus =
    subscription.status === 'TRIAL' ||
    subscription.status === 'PAST_DUE' ||
    subscription.status === 'GRACE'
      ? 'TRIAL'
      : subscription.status

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.subscription.update({
      where: { id: subscription.id },
      data: {
        trialEndsAt,
        status: nextStatus,
        ...(nextStatus === 'TRIAL' ? { currentPeriodEnd: trialEndsAt, graceEndsAt: null } : {}),
      },
      include: { plan: true, pendingPlan: true },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'billing.trial_extended',
      targetType: 'Subscription',
      targetId: subscription.id,
      metadata: {
        days,
        previousTrialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
        trialEndsAt: trialEndsAt.toISOString(),
      },
    })
    return result
  })
  return { subscription: serializeSubscription(updated) }
}

export async function compSubscription(schoolId: string, actorUserId: string, months = 1) {
  await requireSchool(schoolId)
  const subscription = await syncSubscriptionState(schoolId)
  const now = new Date()
  const currentPeriodEnd = addMonths30(now, months)
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.subscription.update({
      where: { id: subscription.id },
      data: {
        status: 'ACTIVE',
        comped: true,
        currentPeriodStart: now,
        currentPeriodEnd,
        trialEndsAt: null,
        graceEndsAt: null,
      },
      include: { plan: true, pendingPlan: true },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'billing.comp_granted',
      targetType: 'Subscription',
      targetId: subscription.id,
      metadata: {
        months,
        currentPeriodEnd: currentPeriodEnd.toISOString(),
        planCode: result.plan.code,
      },
    })
    return result
  })
  return { subscription: serializeSubscription(updated) }
}

export async function updatePricing(
  schoolId: string,
  actorUserId: string,
  input: { discountPercent?: number; customPricePerTerm?: number | null; notes?: string | null },
) {
  await requireSchool(schoolId)
  const subscription = await syncSubscriptionState(schoolId)
  const data: Prisma.SubscriptionUncheckedUpdateInput = {}
  if (input.discountPercent !== undefined) data.discountPercent = input.discountPercent
  if (input.customPricePerTerm !== undefined) {
    data.customPricePerTerm = input.customPricePerTerm
  }
  if (input.notes !== undefined) data.notes = input.notes

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.subscription.update({
      where: { id: subscription.id },
      data,
      include: { plan: true, pendingPlan: true },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'billing.pricing_updated',
      targetType: 'Subscription',
      targetId: subscription.id,
      metadata: {
        discountPercent: result.discountPercent,
        customPricePerTerm: result.customPricePerTerm,
        notes: result.notes,
        fields: Object.keys(input),
      },
    })
    return result
  })
  return { subscription: serializeSubscription(updated) }
}

// ---------------------------------------------------------------------------
// Renewal reminders
// ---------------------------------------------------------------------------

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : []
}

function normalizeEmails(values: string[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => value.trim().toLowerCase())
        .filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)),
    ),
  )
}

/**
 * Enqueues renewal reminder emails at 14/7/1 days before the current period
 * (or trial) ends. Dedupe keys make repeated runs idempotent per school,
 * period end, bucket and recipient.
 */
export async function scheduleRenewalReminders(now: Date = new Date()) {
  const subscriptions = await prisma.subscription.findMany({
    where: {
      status: { in: ['TRIAL', 'ACTIVE'] },
      school: { status: 'ACTIVE' },
    },
    include: {
      plan: true,
      pendingPlan: true,
      school: {
        select: {
          id: true,
          name: true,
          slug: true,
          settings: true,
          notificationSetting: { select: { mgtEmails: true } },
        },
      },
    },
  })

  const baseUrl = env.APP_URL.replace(/\/+$/, '')
  let created = 0

  for (const subscription of subscriptions) {
    const end =
      subscription.status === 'TRIAL'
        ? (subscription.trialEndsAt ?? subscription.currentPeriodEnd)
        : subscription.currentPeriodEnd
    const daysUntilEnd = Math.ceil((end.getTime() - now.getTime()) / DAY_MS)
    if (daysUntilEnd < 0 || daysUntilEnd > REMINDER_BUCKETS[0]) continue

    // Smallest configured bucket that still covers the remaining days.
    const bucket = [...REMINDER_BUCKETS].reverse().find((candidate) => daysUntilEnd <= candidate)
    if (!bucket) continue

    const settingEmails = normalizeEmails(
      asStringArray(subscription.school.notificationSetting?.mgtEmails),
    )
    const fallbackEmails = normalizeEmails(
      asStringArray(asRecord(subscription.school.settings).mgtEmails),
    )
    const mgtEmails = settingEmails.length > 0 ? settingEmails : fallbackEmails

    const admins = await prisma.membership.findMany({
      where: {
        schoolId: subscription.schoolId,
        role: 'SCHOOL_ADMIN',
        status: 'ACTIVE',
        user: { email: { not: null } },
      },
      include: {
        user: {
          select: {
            email: true,
            notificationPreference: { select: { billingReminders: true } },
          },
        },
      },
    })
    const adminEmails = admins
      .filter((membership) => membership.user.notificationPreference?.billingReminders !== false)
      .map((membership) => membership.user.email ?? '')
      .filter(Boolean)

    const recipients = normalizeEmails([...mgtEmails, ...adminEmails])
    if (recipients.length === 0) continue

    const plan = subscription.pendingPlan ?? subscription.plan
    const amount = renewalAmountFor(plan, subscription, subscription.billingCycle)
    const renewalDate = end.toISOString().slice(0, 10)
    const daysLabel =
      daysUntilEnd <= 0 ? 'today' : `in ${daysUntilEnd} day${daysUntilEnd === 1 ? '' : 's'}`
    const rendered = buildBillingReminderTemplate({
      schoolName: subscription.school.name,
      planName: plan.name,
      isTrial: subscription.status === 'TRIAL',
      daysLabel,
      renewalDate,
      amountText: `NGN ${amount.toLocaleString('en-NG')}`,
      cycle: subscription.billingCycle,
      billingUrl: `${baseUrl}/admin/billing`,
      schoolId: subscription.schoolId,
      bucket,
      periodEnd: end.toISOString(),
    })

    const result = await prisma.outboxMessage.createMany({
      data: recipients.map((email) => ({
        schoolId: subscription.schoolId,
        kind: 'BILLING_REMINDER',
        provider: 'EMAIL' as const,
        recipient: email,
        subject: rendered.subject,
        body: rendered.text,
        payload: rendered.payload as Prisma.InputJsonValue,
        dedupeKey: `billing_reminder:${subscription.schoolId}:${end.toISOString()}:${bucket}:${email}`,
      })),
      skipDuplicates: true,
    })
    created += result.count
  }

  return { created }
}

export type { PlanPublic }
