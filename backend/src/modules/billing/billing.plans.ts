import { Prisma, type Plan, type PrismaClient } from '@prisma/client'
import { prisma } from '../../lib/prisma.js'

export type Db = PrismaClient | Prisma.TransactionClient

/**
 * PLACEHOLDER PRICING — the owner will provide exact plan prices, student limits
 * and SMS allowances. These values exist only so the billing flows can be built
 * and tested end to end. Update via the seeded `Plan` rows (or replace here)
 * once final numbers are confirmed. Do not treat them as commercial pricing.
 */
export const PLACEHOLDER_PRICING_NOTE =
  'Pricing shown is placeholder pricing awaiting final plan configuration.'

export const DEFAULT_PLAN_SEEDS = [
  {
    code: 'free',
    name: 'Free',
    description: 'Core school administration for small schools.',
    /** PLACEHOLDER PRICING (whole NGN per term). */
    pricePerTerm: 0,
    pricePerYear: 0,
    studentMax: 30,
    features: {
      customDomain: false,
      feePayments: true,
      branding: true,
      smsCreditsAllowance: 0,
    },
    isCustomPricing: false,
    sortOrder: 0,
  },
  {
    code: 'starter',
    name: 'Starter',
    description: 'Growing schools that need more students and a custom domain.',
    /** PLACEHOLDER PRICING (whole NGN per term; annual = 10 months for 12). */
    pricePerTerm: 50_000,
    pricePerYear: 500_000,
    studentMax: 150,
    features: {
      customDomain: true,
      feePayments: true,
      branding: true,
      smsCreditsAllowance: 200,
    },
    isCustomPricing: false,
    sortOrder: 1,
  },
  {
    code: 'growth',
    name: 'Growth',
    description: 'Larger schools with higher student and messaging volumes.',
    /** PLACEHOLDER PRICING (whole NGN per term; annual = 10 months for 12). */
    pricePerTerm: 120_000,
    pricePerYear: 1_200_000,
    studentMax: 500,
    features: {
      customDomain: true,
      feePayments: true,
      branding: true,
      smsCreditsAllowance: 1_000,
    },
    isCustomPricing: false,
    sortOrder: 2,
  },
  {
    code: 'pro',
    name: 'Pro',
    description: 'Unlimited students with custom pricing for large groups.',
    /** PLACEHOLDER PRICING — Pro is custom-priced; contact SAM. */
    pricePerTerm: 0,
    pricePerYear: 0,
    studentMax: null,
    features: {
      customDomain: true,
      feePayments: true,
      branding: true,
      smsCreditsAllowance: 5_000,
    },
    isCustomPricing: true,
    sortOrder: 3,
  },
] as const

/**
 * Idempotently seeds the placeholder plan tiers. Existing plans are left
 * untouched so configured prices are never overwritten on boot.
 */
export async function ensureDefaultPlans(db: Db = prisma): Promise<Record<string, Plan>> {
  const plans = await Promise.all(
    DEFAULT_PLAN_SEEDS.map((seed) =>
      db.plan.upsert({
        where: { code: seed.code },
        update: {},
        create: {
          code: seed.code,
          name: seed.name,
          description: seed.description,
          pricePerTerm: seed.pricePerTerm,
          pricePerYear: seed.pricePerYear,
          studentMax: seed.studentMax,
          features: seed.features as Prisma.InputJsonValue,
          isCustomPricing: seed.isCustomPricing,
          sortOrder: seed.sortOrder,
        },
      }),
    ),
  )
  return Object.fromEntries(plans.map((plan) => [plan.code, plan]))
}

export async function getStarterPlan(db: Db = prisma): Promise<Plan> {
  const plans = await ensureDefaultPlans(db)
  return plans.starter!
}

export function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export type PlanFeatures = {
  customDomain: boolean
  feePayments: boolean
  branding: boolean
  smsCreditsAllowance: number
  [key: string]: unknown
}

export function normalizePlanFeatures(value: Prisma.JsonValue | null | undefined): PlanFeatures {
  const stored = asRecord(value)
  return {
    ...stored,
    customDomain: stored.customDomain !== false,
    feePayments: stored.feePayments !== false,
    branding: stored.branding !== false,
    smsCreditsAllowance:
      typeof stored.smsCreditsAllowance === 'number' && Number.isFinite(stored.smsCreditsAllowance)
        ? stored.smsCreditsAllowance
        : 0,
  }
}

export type PlanPublic = {
  id: string
  code: string
  name: string
  description: string | null
  pricePerTerm: number
  pricePerYear: number
  studentMax: number | null
  features: PlanFeatures
  isCustomPricing: boolean
  sortOrder: number
}

export function serializePlan(plan: Plan): PlanPublic {
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    description: plan.description,
    pricePerTerm: plan.pricePerTerm,
    pricePerYear: plan.pricePerYear,
    studentMax: plan.studentMax,
    features: normalizePlanFeatures(plan.features),
    isCustomPricing: plan.isCustomPricing,
    sortOrder: plan.sortOrder,
  }
}

export async function listPublicPlans(db: Db = prisma): Promise<PlanPublic[]> {
  await ensureDefaultPlans(db)
  const plans = await db.plan.findMany({
    where: { isActive: true, isPublic: true },
    orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
  })
  return plans.map(serializePlan)
}
