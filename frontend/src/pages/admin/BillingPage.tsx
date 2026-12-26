import { useQuery } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { apiFetch } from '../../lib/api'
import type { BillingSummary } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { InvoicesPanel } from './billing/InvoicesPanel'
import { PlansPanel } from './billing/PlansPanel'
import { StatusCard } from './billing/StatusCard'
import { UsageCard } from './billing/UsageCard'
import { apiErrorMessage } from './billing/utils'

export function BillingPage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''

  const billingQuery = useQuery({
    queryKey: ['billing', schoolId],
    queryFn: () => apiFetch<BillingSummary>(`/schools/${schoolId}/billing`),
    enabled: Boolean(schoolId),
  })

  if (!activeSchool) return null

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Account</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Billing &amp; plan
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Manage your school&apos;s subscription, student limit, renewal invoices and receipts.
        </p>
      </div>

      {billingQuery.isPending && (
        <section
          aria-label="Loading billing"
          className="rounded-2xl border border-outline-variant/70 bg-surface p-xl text-center shadow-sm shadow-primary/5"
        >
          <p className="font-body text-body-md text-on-surface-variant">Loading billing…</p>
        </section>
      )}

      {billingQuery.isError && (
        <Alert>
          <div className="flex flex-col gap-sm">
            <span>
              {apiErrorMessage(billingQuery.error, 'Could not load billing details. Please try again.')}
            </span>
            <div>
              <button
                type="button"
                onClick={() => void billingQuery.refetch()}
                className="font-label text-label-md underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </div>
        </Alert>
      )}

      {billingQuery.data && (
        <>
          {billingQuery.data.pricingNote && (
            <div className="flex items-start gap-sm rounded-xl border border-outline-variant/70 bg-surface-container-low px-md py-sm font-body text-body-sm text-on-surface-variant">
              <span
                className="mt-[6px] inline-block h-2 w-2 shrink-0 rounded-full bg-accent"
                aria-hidden="true"
              />
              <span>{billingQuery.data.pricingNote}</span>
            </div>
          )}

          <StatusCard schoolId={schoolId} summary={billingQuery.data} />
          <UsageCard usage={billingQuery.data.usage} />
          <PlansPanel schoolId={schoolId} summary={billingQuery.data} />
          <InvoicesPanel
            schoolId={schoolId}
            schoolName={activeSchool.name}
            summary={billingQuery.data}
          />
        </>
      )}
    </div>
  )
}
