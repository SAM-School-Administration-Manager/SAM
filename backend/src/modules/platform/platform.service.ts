import crypto from 'node:crypto'
import { Prisma, type Subscription } from '@prisma/client'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { getModuleDefaults, cleanModuleUpdates } from '../../lib/moduleDefaults.js'
import { hashPassword } from '../../lib/password.js'
import { prisma } from '../../lib/prisma.js'
import { resolveModules, type SchoolModules } from '../../lib/schoolModules.js'
import { checkSlugAvailability, generateAvailableSlug } from '../../lib/slug.js'
import { ensureDefaultPlans, serializePlan } from '../billing/billing.plans.js'
import {
  addDays,
  GRACE_DAYS,
  serializeSubscription,
  TERM_DAYS,
  TRIAL_DAYS,
} from '../billing/billing.service.js'
import { createDefaultSitePages } from '../site/site.defaults.js'
import type {
  ActivateSchoolInput,
  CreatePlatformSchoolInput,
  ListPlatformAuditLogsQuery,
  ListPlatformSchoolsQuery,
  SuspendSchoolInput,
} from './platform.schemas.js'

const auditInclude = {
  actor: { select: { id: true, name: true, email: true } },
  school: { select: { id: true, name: true, slug: true } },
} as const

type AuditLogWithRelations = Prisma.AuditLogGetPayload<{ include: typeof auditInclude }>

function serializeAuditLog(log: AuditLogWithRelations) {
  return {
    id: log.id,
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId,
    metadata: log.metadata,
    createdAt: log.createdAt,
    actor: log.actor
      ? { id: log.actor.id, name: log.actor.name, email: log.actor.email }
      : null,
    school: log.school
      ? { id: log.school.id, name: log.school.name, slug: log.school.slug }
      : null,
  }
}

export function computeEffectiveSubscriptionStatus(
  subscription: Pick<
    Subscription,
    'status' | 'trialEndsAt' | 'currentPeriodEnd' | 'graceEndsAt'
  >,
  now: Date = new Date(),
): Subscription['status'] {
  let status = subscription.status
  if (status === 'TRIAL') {
    const anchor = subscription.trialEndsAt ?? subscription.currentPeriodEnd
    if (anchor.getTime() < now.getTime()) status = 'PAST_DUE'
  } else if (status === 'ACTIVE') {
    if (subscription.currentPeriodEnd.getTime() < now.getTime()) status = 'PAST_DUE'
  }
  if (status === 'PAST_DUE') {
    const anchor = subscription.trialEndsAt ?? subscription.currentPeriodEnd
    const graceEndsAt = subscription.graceEndsAt ?? addDays(anchor, GRACE_DAYS)
    if (now.getTime() > graceEndsAt.getTime()) status = 'GRACE'
  }
  return status
}

export async function listPlatformSchools(query: ListPlatformSchoolsQuery) {
  const where: Prisma.SchoolWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { slug: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [total, schools] = await Promise.all([
    prisma.school.count({ where }),
    prisma.school.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        subscription: { include: { plan: true } },
        memberships: {
          where: { role: 'SCHOOL_ADMIN', status: 'ACTIVE' },
          select: { user: { select: { email: true } } },
        },
        _count: { select: { domains: true } },
      },
    }),
  ])

  const schoolIds = schools.map((school) => school.id)
  const studentCounts =
    schoolIds.length > 0
      ? await prisma.studentProfile.groupBy({
          by: ['schoolId'],
          where: { schoolId: { in: schoolIds }, status: 'ACTIVE' },
          _count: { _all: true },
        })
      : []
  const countMap = new Map(studentCounts.map((row) => [row.schoolId, row._count._all]))
  const now = new Date()

  return {
    schools: schools.map((school) => {
      const subscription = school.subscription
      const plan = subscription?.plan ?? null
      const adminEmails = Array.from(
        new Set(
          school.memberships
            .map((membership) => membership.user.email)
            .filter((email): email is string => Boolean(email)),
        ),
      )
      return {
        id: school.id,
        name: school.name,
        slug: school.slug,
        status: school.status,
        createdAt: school.createdAt,
        adminEmails,
        plan: plan ? { code: plan.code, name: plan.name } : null,
        subscriptionStatus: subscription?.status ?? null,
        effectiveSubscriptionStatus: subscription
          ? computeEffectiveSubscriptionStatus(subscription, now)
          : null,
        currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
        trialEndsAt: subscription?.trialEndsAt ?? null,
        activeStudents: countMap.get(school.id) ?? 0,
        studentLimit: plan?.studentMax ?? null,
        domainCount: school._count.domains,
      }
    }),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
  }
}

export async function getPlatformSchool(schoolId: string) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    include: {
      subscription: { include: { plan: true, pendingPlan: true } },
      domains: { orderBy: [{ createdAt: 'asc' }] },
      _count: { select: { studentProfiles: true } },
    },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }

  const [staff, invoices, announcements, activeStudents, recentAuditLogs] =
    await Promise.all([
      prisma.membership.count({ where: { schoolId, role: 'STAFF' } }),
      prisma.invoice.count({ where: { schoolId } }),
      prisma.announcement.count({ where: { schoolId } }),
      prisma.studentProfile.count({ where: { schoolId, status: 'ACTIVE' } }),
      prisma.auditLog.findMany({
        where: { schoolId },
        include: auditInclude,
        orderBy: [{ createdAt: 'desc' }],
        take: 20,
      }),
    ])

  const subscription = school.subscription
  return {
    school: {
      id: school.id,
      name: school.name,
      slug: school.slug,
      status: school.status,
      settings: school.settings,
      modules: resolveModules(school.modules),
      createdAt: school.createdAt,
      updatedAt: school.updatedAt,
    },
    subscription: subscription ? serializeSubscription(subscription) : null,
    plan: subscription ? serializePlan(subscription.plan) : null,
    pendingPlan: subscription?.pendingPlan ? serializePlan(subscription.pendingPlan) : null,
    usage: {
      activeStudents,
      studentLimit: subscription?.plan.studentMax ?? null,
    },
    domains: school.domains.map((domain) => ({
      id: domain.id,
      hostname: domain.hostname,
      type: domain.type,
      status: domain.status,
      createdAt: domain.createdAt,
      updatedAt: domain.updatedAt,
    })),
    stats: {
      students: school._count.studentProfiles,
      staff,
      invoices,
      announcements,
    },
    recentAuditLogs: recentAuditLogs.map(serializeAuditLog),
  }
}

function generateInitialPassword(): string {
  return `${crypto.randomBytes(12).toString('base64url')}!Aa1`
}

export async function createPlatformSchool(
  actorUserId: string,
  input: CreatePlatformSchoolInput,
) {
  const existingUser = await prisma.user.findUnique({
    where: { email: input.adminEmail },
    select: { id: true },
  })
  if (existingUser) {
    throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists')
  }

  let slug: string
  if (input.slug) {
    const availability = await checkSlugAvailability(prisma, input.slug)
    if (!availability.available) {
      throw new AppError(
        409,
        'SLUG_TAKEN',
        availability.reason === 'reserved'
          ? 'That school URL is reserved. Please choose another.'
          : 'That school URL is already taken. Please choose another.',
      )
    }
    slug = input.slug
  } else {
    slug = await generateAvailableSlug(prisma, input.name)
  }

  const plans = await ensureDefaultPlans()
  let selectedPlan = null
  if (input.planCode) {
    selectedPlan = await prisma.plan.findUnique({ where: { code: input.planCode } })
    if (!selectedPlan || !selectedPlan.isActive) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found')
    }
  }

  const generatedPassword = input.adminPassword ? null : generateInitialPassword()
  const rawPassword = input.adminPassword ?? generatedPassword!
  const passwordHash = await hashPassword(rawPassword)

  try {
    const result = await prisma.$transaction(async (tx) => {
      const defaultModules = await getModuleDefaults(tx)
      const admin = await tx.user.create({
        data: { email: input.adminEmail, name: input.adminName, passwordHash },
        select: { id: true, email: true, name: true },
      })
      const school = await tx.school.create({
        data: {
          name: input.name,
          slug,
          settings: { contactEmail: input.adminEmail },
          modules: defaultModules as Prisma.InputJsonValue,
        },
        select: { id: true, name: true, slug: true, status: true },
      })
      await tx.membership.create({
        data: {
          userId: admin.id,
          schoolId: school.id,
          role: 'SCHOOL_ADMIN',
          status: 'ACTIVE',
        },
      })
      await createDefaultSitePages(tx, school.id, school.name)

      const now = new Date()
      if (selectedPlan) {
        const currentPeriodEnd = addDays(now, TERM_DAYS)
        await tx.subscription.create({
          data: {
            schoolId: school.id,
            planId: selectedPlan.id,
            status: 'ACTIVE',
            billingCycle: 'TERM',
            currentPeriodStart: now,
            currentPeriodEnd,
            trialEndsAt: null,
          },
        })
      } else {
        const trialEndsAt = addDays(now, TRIAL_DAYS)
        await tx.subscription.create({
          data: {
            schoolId: school.id,
            planId: plans.starter!.id,
            status: 'TRIAL',
            billingCycle: 'TERM',
            currentPeriodStart: now,
            currentPeriodEnd: trialEndsAt,
            trialEndsAt,
          },
        })
      }

      await recordAudit(tx, {
        schoolId: school.id,
        actorUserId,
        action: 'platform.school_created',
        targetType: 'School',
        targetId: school.id,
        metadata: {
          slug: school.slug,
          adminEmail: admin.email,
          planCode: selectedPlan?.code ?? 'starter',
          subscriptionStatus: selectedPlan ? 'ACTIVE' : 'TRIAL',
          initialPasswordGenerated: Boolean(generatedPassword),
        },
      })

      return { school, admin }
    })

    return {
      school: result.school,
      admin: result.admin,
      ...(generatedPassword ? { initialPassword: generatedPassword } : {}),
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const target = Array.isArray(error.meta?.target)
        ? error.meta.target.join(',')
        : String(error.meta?.target ?? '')
      if (target.includes('slug')) {
        throw new AppError(409, 'SLUG_TAKEN', 'That school URL is already taken. Please choose another.')
      }
      if (target.includes('email')) {
        throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists')
      }
      throw new AppError(409, 'CONFLICT', 'School could not be created')
    }
    throw error
  }
}

async function requireSchoolForPlatform(schoolId: string) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, name: true, slug: true, status: true },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  return school
}

export async function suspendPlatformSchool(
  schoolId: string,
  actorUserId: string,
  input: SuspendSchoolInput,
) {
  const school = await requireSchoolForPlatform(schoolId)
  return prisma.$transaction(async (tx) => {
    const updated = await tx.school.update({
      where: { id: schoolId },
      data: { status: 'SUSPENDED' },
      select: { id: true, name: true, slug: true, status: true, updatedAt: true },
    })
    const memberships = await tx.membership.findMany({
      where: { schoolId },
      select: { userId: true },
    })
    const userIds = Array.from(new Set(memberships.map((membership) => membership.userId)))
    if (userIds.length > 0) {
      await tx.refreshToken.updateMany({
        where: { userId: { in: userIds }, revokedAt: null },
        data: { revokedAt: new Date() },
      })
    }
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'platform.school_suspended',
      targetType: 'School',
      targetId: schoolId,
      metadata: { reason: input.reason, previousStatus: school.status },
    })
    return { school: updated }
  })
}

export async function activatePlatformSchool(
  schoolId: string,
  actorUserId: string,
  input: ActivateSchoolInput,
) {
  const school = await requireSchoolForPlatform(schoolId)
  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.school.update({
      where: { id: schoolId },
      data: { status: 'ACTIVE' },
      select: { id: true, name: true, slug: true, status: true, updatedAt: true },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'platform.school_activated',
      targetType: 'School',
      targetId: schoolId,
      metadata: {
        reason: input.reason?.trim() || null,
        previousStatus: school.status,
      },
    })
    return next
  })
  return { school: updated }
}

export async function updatePlatformSchoolModules(
  schoolId: string,
  actorUserId: string,
  input: Partial<SchoolModules>,
) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, modules: true },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  const current = resolveModules(school.modules)
  const updates = cleanModuleUpdates(input)
  const next = { ...current, ...updates }

  return prisma.$transaction(async (tx) => {
    await tx.school.update({
      where: { id: schoolId },
      data: { modules: next as Prisma.InputJsonValue },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'platform.school_modules_updated',
      targetType: 'School',
      targetId: schoolId,
      metadata: { modules: updates, previous: current, next },
    })
    return { modules: next }
  })
}

export async function listPlatformAuditLogs(query: ListPlatformAuditLogsQuery) {
  const where: Prisma.AuditLogWhereInput = {
    ...(query.schoolId ? { schoolId: query.schoolId } : {}),
    ...(query.action
      ? { action: { contains: query.action, mode: 'insensitive' } }
      : {}),
  }
  const [total, logs] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      include: auditInclude,
      orderBy: [{ createdAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ])
  return {
    logs: logs.map(serializeAuditLog),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
  }
}
