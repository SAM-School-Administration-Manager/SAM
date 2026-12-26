import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { normalizePlanFeatures } from './billing.plans.js'
import { syncSubscriptionState } from './billing.service.js'

export type PlanFeatureKey = 'customDomain' | 'feePayments' | 'branding'

const FEATURE_LABELS: Record<PlanFeatureKey, string> = {
  customDomain: 'Custom domains',
  feePayments: 'Fee payments',
  branding: 'Custom branding',
}

/**
 * Enforces the plan's active-student cap. `additional` lets bulk actions such
 * as student import check the whole batch before creating any records.
 */
export async function assertStudentLimit(schoolId: string, additional = 1): Promise<void> {
  const subscription = await syncSubscriptionState(schoolId)
  const limit = subscription.plan.studentMax
  if (limit === null) return

  const current = await prisma.studentProfile.count({
    where: { schoolId, status: 'ACTIVE' },
  })
  if (current + additional > limit) {
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `Your ${subscription.plan.name} plan allows up to ${limit} active students. Upgrade your plan in Billing to add more students.`,
      {
        limit,
        current,
        planCode: subscription.plan.code,
        planName: subscription.plan.name,
      },
    )
  }
}

export async function assertPlanFeature(
  schoolId: string,
  feature: PlanFeatureKey,
): Promise<void> {
  const subscription = await syncSubscriptionState(schoolId)
  const features = normalizePlanFeatures(subscription.plan.features)
  if (features[feature] === false) {
    throw new AppError(
      403,
      'PLAN_FEATURE_REQUIRED',
      `${FEATURE_LABELS[feature]} are not included in the ${subscription.plan.name} plan. Upgrade your plan in Billing to use this feature.`,
      {
        feature,
        planCode: subscription.plan.code,
      },
    )
  }
}
