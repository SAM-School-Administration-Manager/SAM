import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { apiFetch } from '../../../lib/api'
import { formatDateOnly } from '../../../lib/dates'
import { formatNaira } from '../../../lib/money'
import type { BillingSummary } from '../../../lib/types'
import { primaryButtonClass, secondaryButtonClass } from '../academics/styles'
import {
  apiErrorMessage,
  SUBSCRIPTION_STATUS_LABELS,
  SUBSCRIPTION_STATUS_TONES,
} from './utils'

function statusCopy(summary: BillingSummary): string {
  if (summary.corePlan.id === summary.plan.id) {
    return 'Active free core workspace — no renewal required. Add paid modules when final module pricing is configured.'
  }
  const { subscription } = summary
  const status = subscription.effectiveStatus
  if (status === 'ACTIVE') {
    return `Renews ${formatDateOnly(subscription.currentPeriodEnd)} (${subscription.billingCycle.toLowerCase()}).`
  }
  if (status === 'PAST_DUE') {
    return subscription.graceEndsAt
      ? `Payment overdue — grace period until ${formatDateOnly(subscription.graceEndsAt)}. Writes remain available until then.`
      : 'Payment overdue — renew to avoid read-only mode. Writes remain available during the grace period.'
  }
  if (status === 'GRACE') {
    return 'Grace period ended — renew to restore write access. Your data is safe.'
  }
  return 'Subscription canceled — choose a plan to reactivate your workspace.'
}

export function StatusCard({
  schoolId,
  summary,
}: {
  schoolId: string
  summary: BillingSummary
}) {
  const queryClient = useQueryClient()
  const { plan, pendingPlan, subscription } = summary
  const status = subscription.effectiveStatus
  const isCore = summary.corePlan.id === plan.id

  const cancelMutation = useMutation({
    mutationFn: (cancelAtPeriodEnd: boolean) =>
      apiFetch<{ subscription: BillingSummary['subscription'] }>(
        `/schools/${schoolId}/billing/subscription`,
        { method: 'PATCH', body: { cancelAtPeriodEnd } },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['billing', schoolId] })
    },
  })

  return (
    <section
      aria-labelledby="billing-status-heading"
      className="flex flex-col gap-md rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
    >
      <div className="flex flex-wrap items-start justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <p className="font-label text-label-sm uppercase text-on-surface-variant">
            {isCore ? 'Current workspace' : 'Current plan'}
          </p>
          <h2
            id="billing-status-heading"
            className="font-headline text-headline-md text-on-surface"
          >
            {plan.name}
          </h2>
          <p className="text-pretty font-body text-body-sm text-on-surface-variant">
            {plan.description}
          </p>
        </div>
        <span
          className={`inline-flex items-center rounded-full px-md py-xs font-label text-label-sm uppercase ${SUBSCRIPTION_STATUS_TONES[status]}`}
        >
          {SUBSCRIPTION_STATUS_LABELS[status]}
        </span>
      </div>

      <div className="flex flex-wrap gap-sm">
        {subscription.comped && (
          <span className="rounded-full bg-secondary/20 px-md py-xs font-label text-label-sm text-on-surface">
            Complimentary subscription
          </span>
        )}
        {subscription.discountPercent > 0 && (
          <span className="rounded-full bg-secondary/20 px-md py-xs font-label text-label-sm text-on-surface">
            {subscription.discountPercent}% discount
          </span>
        )}
        {subscription.customPricePerTerm !== null && (
          <span className="rounded-full bg-secondary/20 px-md py-xs font-label text-label-sm text-on-surface">
            Custom price: {formatNaira(subscription.customPricePerTerm)} per term
          </span>
        )}
        {plan.isCustomPricing && (
          <span className="rounded-full bg-surface-container-high px-md py-xs font-label text-label-sm text-on-surface-variant">
            Custom pricing
          </span>
        )}
      </div>

      <p className="font-body text-body-md text-on-surface">{statusCopy(summary)}</p>

      {subscription.readOnly && (
        <Alert tone="error">
          <div className="flex flex-col gap-sm">
            <span>
              Read-only mode — your school is in read-only mode because billing is past due.
              View, export and pay below; data is never deleted.
            </span>
            <div>
              <a href="#billing-invoices" className="font-label text-label-md underline underline-offset-2">
                Pay or create an invoice
              </a>
            </div>
          </div>
        </Alert>
      )}

      {status === 'PAST_DUE' && !subscription.readOnly && (
        <Alert tone="error">
          {subscription.graceEndsAt
            ? `Payment overdue — grace period until ${formatDateOnly(subscription.graceEndsAt)}. Writes remain available until then.`
            : 'Payment overdue — renew to avoid read-only mode.'}
        </Alert>
      )}

      {pendingPlan && (
        <div className="rounded-xl border border-secondary/40 bg-secondary/10 px-md py-sm font-body text-body-sm text-on-surface">
          Downgrade to {pendingPlan.name} scheduled for{' '}
          {formatDateOnly(subscription.currentPeriodEnd)}.
        </div>
      )}

      {!isCore && subscription.cancelAtPeriodEnd && (
        <div className="rounded-xl border border-outline-variant bg-surface-container-low px-md py-sm font-body text-body-sm text-on-surface-variant">
          Subscription cancels at the end of the current period (
          {formatDateOnly(subscription.currentPeriodEnd)}).
        </div>
      )}

      {subscription.notes && (
        <p className="font-body text-body-sm text-on-surface-variant">{subscription.notes}</p>
      )}

      {cancelMutation.isError && (
        <Alert>
          {apiErrorMessage(cancelMutation.error, 'Could not update your subscription. Please try again.')}
        </Alert>
      )}

      {!isCore && (
        <div className="flex flex-wrap items-center gap-sm border-t border-outline-variant/60 pt-md">
          {subscription.cancelAtPeriodEnd ? (
            <button
              type="button"
              onClick={() => cancelMutation.mutate(false)}
              disabled={cancelMutation.isPending}
              className={primaryButtonClass}
            >
              {cancelMutation.isPending ? 'Resuming…' : 'Resume subscription'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => cancelMutation.mutate(true)}
              disabled={cancelMutation.isPending || subscription.status === 'CANCELED'}
              className={secondaryButtonClass}
            >
              {cancelMutation.isPending ? 'Updating…' : 'Cancel at period end'}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
