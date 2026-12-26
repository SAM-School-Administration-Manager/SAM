import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { IconCheck } from '../../../components/icons'
import { apiFetch } from '../../../lib/api'
import { formatDateOnly } from '../../../lib/dates'
import { formatNaira } from '../../../lib/money'
import type { BillingSubscription, BillingSummary, PlanPublic } from '../../../lib/types'
import { primaryButtonClass, secondaryButtonClass } from '../academics/styles'
import { apiErrorMessage } from './utils'

type ChangePlanResponse = {
  subscription: BillingSubscription
  plan: PlanPublic
  pendingPlan: PlanPublic | null
}

type Notice = { tone: 'success' | 'error'; text: string }

function planPriceLabel(plan: PlanPublic): string {
  if (plan.isCustomPricing) return 'Custom pricing'
  if (plan.pricePerTerm === 0 && plan.pricePerYear === 0) return 'Free'
  return `${formatNaira(plan.pricePerTerm)} / term`
}

function planSecondaryPrice(plan: PlanPublic): string | null {
  if (plan.isCustomPricing) return null
  if (plan.pricePerTerm === 0 && plan.pricePerYear === 0) return null
  return `${formatNaira(plan.pricePerYear)} / year`
}

function planFeatures(plan: PlanPublic): string[] {
  const list: string[] = [
    plan.studentMax === null ? 'Unlimited students' : `Up to ${plan.studentMax} students`,
  ]
  if (plan.features.customDomain) list.push('Custom domain')
  if (plan.features.feePayments) list.push('Fee collection with Paystack')
  if (plan.features.branding) list.push('School branding')
  if (plan.features.smsCreditsAllowance > 0) {
    list.push(`${plan.features.smsCreditsAllowance.toLocaleString()} SMS/WhatsApp credits`)
  }
  list.push('All modules included')
  return list
}

export function PlansPanel({
  schoolId,
  summary,
}: {
  schoolId: string
  summary: BillingSummary
}) {
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState<Notice | null>(null)
  const [downgradeTarget, setDowngradeTarget] = useState<PlanPublic | null>(null)

  const plans = [...summary.plans].sort((a, b) => a.sortOrder - b.sortOrder)
  const currentPlan = summary.plan
  const pendingPlan = summary.pendingPlan

  const changePlanMutation = useMutation({
    mutationFn: (planCode: string) =>
      apiFetch<ChangePlanResponse>(`/schools/${schoolId}/billing/change-plan`, {
        method: 'POST',
        body: { planCode },
      }),
    onSuccess: (result) => {
      setDowngradeTarget(null)
      setNotice({
        tone: 'success',
        text: result.pendingPlan
          ? `Downgrade to ${result.pendingPlan.name} scheduled for ${formatDateOnly(result.subscription.currentPeriodEnd)}.`
          : `Your plan has been changed to ${result.plan.name}.`,
      })
      void queryClient.invalidateQueries({ queryKey: ['billing', schoolId] })
    },
    onError: (error) => {
      setNotice({
        tone: 'error',
        text: apiErrorMessage(error, 'Could not change your plan. Please try again.'),
      })
    },
  })

  return (
    <section
      aria-labelledby="billing-plans-heading"
      className="flex flex-col gap-md rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
    >
      <div>
        <h2 id="billing-plans-heading" className="font-title text-title-lg text-on-surface">
          Plans
        </h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Upgrades take effect immediately. Downgrades apply at the end of your current billing
          period.
        </p>
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {downgradeTarget && (
        <div
          role="alertdialog"
          aria-labelledby="downgrade-confirm-heading"
          className="flex flex-col gap-sm rounded-2xl border border-secondary/50 bg-surface-container-low p-md"
        >
          <h3
            id="downgrade-confirm-heading"
            className="font-label text-label-md text-on-surface"
          >
            Confirm downgrade to {downgradeTarget.name}
          </h3>
          <p className="font-body text-body-sm text-on-surface-variant">
            Downgrade takes effect at the end of your current period (
            {formatDateOnly(summary.subscription.currentPeriodEnd)}).
          </p>
          <div className="flex flex-wrap gap-sm">
            <button
              type="button"
              onClick={() => changePlanMutation.mutate(downgradeTarget.code)}
              disabled={changePlanMutation.isPending}
              className={primaryButtonClass}
            >
              {changePlanMutation.isPending ? 'Scheduling…' : 'Confirm downgrade'}
            </button>
            <button
              type="button"
              onClick={() => setDowngradeTarget(null)}
              disabled={changePlanMutation.isPending}
              className={secondaryButtonClass}
            >
              Keep current plan
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 items-stretch gap-md md:grid-cols-2 xl:grid-cols-4">
        {plans.map((plan) => {
          const isCurrent = plan.code === currentPlan.code
          const isPending = pendingPlan?.code === plan.code
          const isDowngrade = plan.sortOrder < currentPlan.sortOrder
          const busy = changePlanMutation.isPending && changePlanMutation.variables === plan.code
          return (
            <article
              key={plan.id}
              aria-label={plan.name}
              className={`flex flex-col gap-sm rounded-2xl border p-md ${
                isCurrent
                  ? 'border-primary bg-surface-container-low shadow-md shadow-primary/10'
                  : 'border-outline-variant/70 bg-surface'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-xs">
                <h3 className="font-title text-title-md text-on-surface">{plan.name}</h3>
                <div className="flex flex-wrap gap-xs">
                  {isCurrent && (
                    <span className="rounded-full bg-primary px-sm py-[2px] font-label text-label-sm text-on-primary">
                      Current plan
                    </span>
                  )}
                  {isPending && (
                    <span className="rounded-full bg-secondary/25 px-sm py-[2px] font-label text-label-sm text-on-surface">
                      Scheduled
                    </span>
                  )}
                </div>
              </div>

              <p className="text-pretty font-body text-body-sm text-on-surface-variant">
                {plan.description}
              </p>

              <div className="flex flex-col gap-[2px]">
                <p className="font-title text-title-md text-on-surface">{planPriceLabel(plan)}</p>
                {planSecondaryPrice(plan) && (
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {planSecondaryPrice(plan)}
                  </p>
                )}
                {plan.isCustomPricing && !isCurrent && (
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Custom pricing — SAM will confirm pricing.
                  </p>
                )}
              </div>

              <ul className="flex flex-1 flex-col gap-[4px]">
                {planFeatures(plan).map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-xs font-body text-body-sm text-on-surface-variant"
                  >
                    <IconCheck className="mt-[3px] h-3.5 w-3.5 shrink-0 text-success" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              {isCurrent ? (
                <button type="button" disabled className={secondaryButtonClass}>
                  Current plan
                </button>
              ) : isDowngrade ? (
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null)
                    setDowngradeTarget(plan)
                  }}
                  disabled={changePlanMutation.isPending}
                  className={secondaryButtonClass}
                >
                  Downgrade to {plan.name}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null)
                    changePlanMutation.mutate(plan.code)
                  }}
                  disabled={changePlanMutation.isPending}
                  className={primaryButtonClass}
                >
                  {busy ? 'Updating…' : `Upgrade to ${plan.name}`}
                </button>
              )}

              {isPending && (
                <p className="font-body text-body-sm text-on-surface-variant">
                  Scheduled for {formatDateOnly(summary.subscription.currentPeriodEnd)}
                </p>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
