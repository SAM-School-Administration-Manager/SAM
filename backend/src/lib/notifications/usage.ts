import { normalizePlanFeatures } from '../../modules/billing/billing.plans.js'
import { prisma } from '../prisma.js'

export type SmsUsageSummary = {
  smsSentThisMonth: number
  smsAllowance: number | null
  smsRemaining: number | null
  smsAllowanceExceeded: boolean
  monthStart: string
}

/**
 * Usage tracking (not provider billing API): counts SENT SMS/WhatsApp outbox
 * messages in the current UTC calendar month and compares them to the plan's
 * smsCreditsAllowance feature flag.
 */
export async function getSmsUsageSummary(
  schoolId: string,
  options: { allowance?: number | null; now?: Date } = {},
): Promise<SmsUsageSummary> {
  const now = options.now ?? new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))

  const sentThisMonth = await prisma.outboxMessage.count({
    where: {
      schoolId,
      status: 'SENT',
      provider: { in: ['SMS', 'WHATSAPP'] },
      sentAt: { gte: monthStart },
    },
  })

  let allowance = options.allowance
  if (allowance === undefined) {
    const subscription = await prisma.subscription.findUnique({
      where: { schoolId },
      include: { plan: true },
    })
    allowance = subscription
      ? normalizePlanFeatures(subscription.plan.features).smsCreditsAllowance
      : 0
  }

  return {
    smsSentThisMonth: sentThisMonth,
    smsAllowance: allowance,
    smsRemaining: allowance === null ? null : Math.max(0, allowance - sentThisMonth),
    smsAllowanceExceeded: allowance !== null && sentThisMonth > allowance,
    monthStart: monthStart.toISOString(),
  }
}
