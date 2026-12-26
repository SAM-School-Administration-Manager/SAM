import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import { formatNaira } from '../../lib/money'
import type { PaystackVerifyResponse } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { secondaryButtonClass } from '../admin/academics/styles'

export function StudentFeesCallbackPage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''
  const [searchParams] = useSearchParams()
  const reference = searchParams.get('reference') ?? ''
  const mock = searchParams.get('mock') === '1'
  const queryClient = useQueryClient()

  const verifyQuery = useQuery({
    queryKey: ['paystack-verify', schoolId, reference],
    queryFn: () =>
      apiFetch<PaystackVerifyResponse>('/payments/paystack/verify', {
        method: 'POST',
        body: { reference },
      }),
    enabled: Boolean(schoolId && reference),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })

  useEffect(() => {
    if (verifyQuery.data?.status === 'SUCCESS') {
      void queryClient.invalidateQueries({ queryKey: ['student-fees', schoolId] })
    }
  }, [verifyQuery.data?.status, queryClient, schoolId])

  if (!activeSchool) return null

  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Student portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Payment status
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          We verify every Paystack payment with the server before updating your invoice.
        </p>
      </div>

      {!reference && (
        <Alert>
          <p>No payment reference was provided. Return to your fees page and try again.</p>
        </Alert>
      )}

      {reference && verifyQuery.isPending && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <p className="font-body text-body-md text-on-surface-variant">
            Verifying your payment…
          </p>
        </section>
      )}

      {reference && verifyQuery.isError && (
        <Alert>
          <div className="flex flex-col gap-sm">
            <span>
              {verifyQuery.error instanceof ApiError
                ? verifyQuery.error.message
                : 'We could not verify this payment. Please check again.'}
            </span>
            <div>
              <button
                type="button"
                onClick={() => void verifyQuery.refetch()}
                className="font-label text-label-md underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </div>
        </Alert>
      )}

      {verifyQuery.data && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          {verifyQuery.data.status === 'SUCCESS' && (
            <>
              <h2 className="font-title text-title-lg text-success">Payment successful</h2>
              <p className="mt-xs font-body text-body-md text-on-surface-variant">
                {verifyQuery.data.alreadyProcessed
                  ? 'This payment was already confirmed. Your invoice is up to date.'
                  : 'Your payment has been confirmed and your invoice has been updated.'}
              </p>
            </>
          )}
          {verifyQuery.data.status === 'FAILED' && (
            <>
              <h2 className="font-title text-title-lg text-error">Payment failed</h2>
              <p className="mt-xs font-body text-body-md text-on-surface-variant">
                The payment was not completed. You can try again from your fees page.
              </p>
            </>
          )}
          {verifyQuery.data.status === 'PENDING' && (
            <>
              <h2 className="font-title text-title-lg text-on-surface">Payment pending</h2>
              <p className="mt-xs font-body text-body-md text-on-surface-variant">
                Paystack has not confirmed this payment yet. Refresh or check back shortly.
              </p>
            </>
          )}

          {mock && (
            <p className="mt-md rounded-xl border border-outline-variant bg-surface-container-low px-md py-sm font-body text-body-sm text-on-surface-variant">
              Mock Paystack mode is on — no real charge was processed.
            </p>
          )}

          <dl className="mt-md grid grid-cols-1 gap-sm sm:grid-cols-2">
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">Amount</dt>
              <dd className="font-title text-title-md text-on-surface">
                {formatNaira(verifyQuery.data.payment.amount)}
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                Receipt number
              </dt>
              <dd className="font-mono text-mono-md text-on-surface">
                {verifyQuery.data.payment.receiptNo ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">Term</dt>
              <dd className="font-body text-body-md text-on-surface">
                {verifyQuery.data.invoice.term.sessionName} — {verifyQuery.data.invoice.term.name}
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                Invoice balance
              </dt>
              <dd className="font-body text-body-md text-on-surface">
                {formatNaira(verifyQuery.data.invoice.balance)} ({verifyQuery.data.invoice.status})
              </dd>
            </div>
          </dl>
        </section>
      )}

      <div>
        <Link to="/student/fees" className={secondaryButtonClass}>
          Back to fees
        </Link>
      </div>
    </div>
  )
}
