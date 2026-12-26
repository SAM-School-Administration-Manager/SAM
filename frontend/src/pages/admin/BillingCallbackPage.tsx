import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import type { BillingPaymentVerifyResponse } from '../../lib/types'
import { primaryButtonClass } from './academics/styles'

type VerifyOutcome =
  | { reference: string; phase: 'done'; result: BillingPaymentVerifyResponse }
  | { reference: string; phase: 'error'; message: string }

export function BillingCallbackPage() {
  const [searchParams] = useSearchParams()
  const reference = searchParams.get('reference')?.trim() ?? ''
  const mock = searchParams.get('mock') === '1'
  const [outcome, setOutcome] = useState<VerifyOutcome | null>(null)
  const verifiedReference = useRef<string | null>(null)

  useEffect(() => {
    if (!reference) return
    if (verifiedReference.current === reference) return
    verifiedReference.current = reference

    apiFetch<BillingPaymentVerifyResponse>('/payments/billing/verify', {
      method: 'POST',
      body: { reference },
    })
      .then((result) => {
        setOutcome({ reference, phase: 'done', result })
      })
      .catch((error: unknown) => {
        setOutcome({
          reference,
          phase: 'error',
          message:
            error instanceof ApiError
              ? error.message
              : 'We could not verify this payment. Please check again.',
        })
      })
  }, [reference])

  const current = outcome && outcome.reference === reference ? outcome : null
  const loading = Boolean(reference) && current === null

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Billing</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Payment status
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          We verify every subscription payment with the server before updating your billing.
        </p>
      </div>

      {!reference && (
        <Alert>
          No payment reference was provided. Return to your billing page and try again.
        </Alert>
      )}

      {loading && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <p className="font-body text-body-md text-on-surface-variant">
            Verifying your payment…
          </p>
        </section>
      )}

      {current?.phase === 'error' && (
        <Alert>
          <div className="flex flex-col gap-sm">
            <span>{current.message}</span>
            <div>
              <Link to="/admin/billing" className="font-label text-label-md underline underline-offset-2">
                Back to billing
              </Link>
            </div>
          </div>
        </Alert>
      )}

      {current?.phase === 'done' && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          {current.result.status === 'SUCCESS' && (
            <>
              <h2 className="font-title text-title-lg text-success">
                Payment successful — your subscription is active.
              </h2>
              <p className="mt-xs font-body text-body-md text-on-surface-variant">
                {current.result.alreadyProcessed
                  ? 'This payment was already confirmed. Your subscription is up to date.'
                  : 'Your payment has been confirmed and your subscription has been updated.'}
              </p>
            </>
          )}
          {current.result.status === 'FAILED' && (
            <>
              <h2 className="font-title text-title-lg text-error">Payment failed</h2>
              <p className="mt-xs font-body text-body-md text-on-surface-variant">
                The payment was not completed. You can create or retry the invoice from your
                billing page.
              </p>
            </>
          )}
          {current.result.status === 'PENDING' && (
            <>
              <h2 className="font-title text-title-lg text-on-surface">Payment pending</h2>
              <p className="mt-xs font-body text-body-md text-on-surface-variant">
                The payment provider has not confirmed this payment yet. Check back shortly or
                refresh this page.
              </p>
            </>
          )}

          {mock && (
            <p className="mt-md rounded-xl border border-outline-variant bg-surface-container-low px-md py-sm font-body text-body-sm text-on-surface-variant">
              Development mock payment — no real charge was processed.
            </p>
          )}

          <dl className="mt-md grid grid-cols-1 gap-sm sm:grid-cols-2">
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                Invoice number
              </dt>
              <dd className="font-mono text-mono-md text-on-surface">
                {current.result.invoice.invoiceNo}
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">Amount</dt>
              <dd className="font-title text-title-md text-on-surface">
                {formatNaira(current.result.payment.amount)}
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                Subscription status
              </dt>
              <dd className="font-body text-body-md text-on-surface">
                {current.result.subscription.status}
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                Period ends
              </dt>
              <dd className="font-body text-body-md text-on-surface">
                {formatDateOnly(current.result.subscription.currentPeriodEnd)}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <div className="flex flex-wrap gap-sm">
        <Link to="/admin/billing" className={primaryButtonClass}>
          Back to billing
        </Link>
      </div>
    </div>
  )
}
