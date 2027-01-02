import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ReceiptView } from '../../components/fees/ReceiptView'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import type {
  FeePaymentResult,
  FeeRrrRequestResponse,
  PaymentReceipt,
  StudentFeesResponse,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { primaryButtonClass, secondaryButtonClass, smallButtonClass } from '../admin/academics/styles'

const statusStyles: Record<'UNPAID' | 'PAID', string> = {
  UNPAID: 'bg-error/10 text-error',
  PAID: 'bg-success/10 text-success',
}

export function StudentFeesPage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null)

  const feesQuery = useQuery({
    queryKey: ['student-fees', schoolId],
    queryFn: () => apiFetch<StudentFeesResponse>(`/schools/${schoolId}/fees/me`),
    enabled: Boolean(schoolId),
  })

  const receiptQuery = useQuery({
    queryKey: ['student-fees-receipt', schoolId, receiptPaymentId],
    queryFn: () =>
      apiFetch<PaymentReceipt>(`/schools/${schoolId}/fees/payments/${receiptPaymentId}/receipt`),
    enabled: Boolean(schoolId && receiptPaymentId),
  })

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['student-fees', schoolId] })
  }

  const requestMutation = useMutation({
    mutationFn: (termId: string) =>
      apiFetch<FeeRrrRequestResponse>(`/schools/${schoolId}/fees/me/terms/${termId}/rrr`, {
        method: 'POST',
      }),
    onSuccess: (result) => {
      setError(null)
      setMessage(
        result.reused
          ? `Using your active RRR ${result.rrr.rrr}.`
          : `Your RRR ${result.rrr.rrr} was generated. Check your email and SMS for the slip link.`,
      )
      invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not generate an RRR. Please try again.')
    },
  })

  const syncMutation = useMutation({
    mutationFn: (rrrId: string) =>
      apiFetch<Record<string, unknown>>(`/schools/${schoolId}/fees/me/rrrs/${rrrId}/sync`, {
        method: 'POST',
      }),
    onSuccess: () => {
      setError(null)
      setMessage('RRR status refreshed.')
      invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not refresh the RRR status.')
    },
  })

  const mockPayMutation = useMutation({
    mutationFn: (rrrId: string) =>
      apiFetch<FeePaymentResult>(`/schools/${schoolId}/fees/me/rrrs/${rrrId}/mock-pay`, {
        method: 'POST',
      }),
    onSuccess: (result) => {
      setError(null)
      setMessage(`Mock payment confirmed. Receipt ${result.payment.receiptNo}.`)
      invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not complete the mock payment.')
    },
  })

  if (!activeSchool) return null

  const fees = feesQuery.data

  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Student portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          School fees
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          View your term fees, request Remita RRRs, check payment status and print receipts.
        </p>
      </div>

      {error && <Alert>{error}</Alert>}
      {message && !error && <Alert tone="success">{message}</Alert>}

      {feesQuery.isPending && (
        <p className="font-body text-body-sm text-on-surface-variant">Loading your fees…</p>
      )}

      {feesQuery.isError && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>
              {feesQuery.error instanceof ApiError
                ? feesQuery.error.message
                : 'We couldn\u2019t load your fees.'}
            </span>
            <button
              type="button"
              onClick={() => void feesQuery.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      )}

      {fees && (
        <>
          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <h2 className="font-title text-title-lg text-on-surface">Account summary</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              {fees.student.fullName} · {fees.student.admissionNo}
            </p>
            <div className="mt-md grid grid-cols-1 gap-md sm:grid-cols-3">
              <div className="rounded-xl border border-outline-variant/60 p-md">
                <p className="font-label text-label-sm uppercase text-on-surface-variant">
                  Outstanding balance
                </p>
                <p className="mt-xs font-title text-title-lg text-on-surface">
                  {formatNaira(fees.summary.totals.outstanding)}
                </p>
              </div>
              <div className="rounded-xl border border-outline-variant/60 p-md">
                <p className="font-label text-label-sm uppercase text-on-surface-variant">
                  Total billed
                </p>
                <p className="mt-xs font-title text-title-lg text-on-surface">
                  {formatNaira(fees.summary.totals.billed)}
                </p>
              </div>
              <div className="rounded-xl border border-outline-variant/60 p-md">
                <p className="font-label text-label-sm uppercase text-on-surface-variant">
                  Total paid
                </p>
                <p className="mt-xs font-title text-title-lg text-on-surface">
                  {formatNaira(fees.summary.totals.paid)}
                </p>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-md">
            <h2 className="font-title text-title-lg text-on-surface">Term fees</h2>
            {fees.termFees.length === 0 && (
              <div className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
                <p className="font-body text-body-md text-on-surface-variant">
                  No published school fees are available for your enrolled sessions yet.
                </p>
              </div>
            )}
            {fees.termFees.map((termFee) => {
              const activeRrr = termFee.rrrs.find((rrr) => rrr.status === 'ACTIVE') ?? null
              const latestRrr = activeRrr ?? termFee.rrr
              return (
                <article
                  key={`${termFee.termId}-${termFee.classArmId}`}
                  className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-sm">
                    <div>
                      <h3 className="font-title text-title-md text-on-surface">
                        {termFee.term.sessionName} — {termFee.term.name}
                      </h3>
                      <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
                        {termFee.classLabel}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-sm py-[2px] font-label text-label-sm ${statusStyles[termFee.status]}`}
                    >
                      {termFee.status}
                    </span>
                  </div>

                  <div className="mt-md grid grid-cols-1 gap-sm sm:grid-cols-3">
                    <p className="font-body text-body-sm text-on-surface-variant">
                      Total: <span className="text-on-surface">{formatNaira(termFee.amount)}</span>
                    </p>
                    <p className="font-body text-body-sm text-on-surface-variant">
                      Paid: <span className="text-on-surface">{formatNaira(termFee.paid)}</span>
                    </p>
                    <p className="font-body text-body-sm text-on-surface-variant">
                      Outstanding:{' '}
                      <span className="text-on-surface">{formatNaira(termFee.outstanding)}</span>
                    </p>
                  </div>

                  {latestRrr && (
                    <div className="mt-md rounded-xl border border-outline-variant/60 bg-surface-container-low/60 p-md">
                      <div className="flex flex-wrap items-start justify-between gap-sm">
                        <div>
                          <p className="font-label text-label-sm uppercase text-on-surface-variant">
                            Remita RRR
                          </p>
                          <p className="font-mono text-mono-md text-on-surface">{latestRrr.rrr}</p>
                          <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
                            {latestRrr.status} · {latestRrr.provider}
                            {latestRrr.expiresAt
                              ? ` · expires ${formatDateOnly(latestRrr.expiresAt)}`
                              : ''}
                          </p>
                        </div>
                        <a
                          href={latestRrr.slipPath}
                          target="_blank"
                          rel="noreferrer"
                          className={smallButtonClass + ' border border-outline-variant bg-surface text-on-surface'}
                        >
                          Open slip
                        </a>
                      </div>
                    </div>
                  )}

                  <div className="mt-md flex flex-wrap items-center justify-end gap-sm">
                    {termFee.status === 'UNPAID' && !activeRrr && (
                      <button
                        type="button"
                        disabled={requestMutation.isPending}
                        onClick={() => {
                          setBusyKey(`request-${termFee.termId}`)
                          requestMutation.mutate(termFee.termId, {
                            onSettled: () => setBusyKey(null),
                          })
                        }}
                        className={primaryButtonClass}
                      >
                        {busyKey === `request-${termFee.termId}` ? 'Generating…' : 'Get RRR'}
                      </button>
                    )}
                    {termFee.status === 'UNPAID' && activeRrr && (
                      <>
                        <button
                          type="button"
                          disabled={syncMutation.isPending}
                          onClick={() => syncMutation.mutate(activeRrr.id)}
                          className={secondaryButtonClass}
                        >
                          Refresh status
                        </button>
                        {activeRrr.provider === 'MOCK' && (
                          <button
                            type="button"
                            disabled={mockPayMutation.isPending}
                            onClick={() => mockPayMutation.mutate(activeRrr.id)}
                            className={primaryButtonClass}
                          >
                            {mockPayMutation.isPending ? 'Processing…' : 'Simulate payment'}
                          </button>
                        )}
                      </>
                    )}
                    {termFee.status === 'PAID' && <p className="font-label text-label-sm text-success">Paid in full</p>}
                  </div>
                </article>
              )
            })}
          </section>

          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <h2 className="font-title text-title-lg text-on-surface">Payment history</h2>
            {fees.payments.length === 0 ? (
              <p className="mt-sm font-body text-body-sm text-on-surface-variant">
                No payments yet.
              </p>
            ) : (
              <div className="mt-sm overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                      <th className="py-sm pr-sm">Receipt</th>
                      <th className="py-sm pr-sm">Term</th>
                      <th className="py-sm pr-sm">RRR</th>
                      <th className="py-sm pr-sm">Amount</th>
                      <th className="py-sm text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fees.payments.map((payment) => (
                      <tr key={payment.id} className="border-b border-outline-variant/40 last:border-b-0">
                        <td className="py-sm pr-sm font-mono text-mono-sm text-on-surface">
                          {payment.receiptNo}
                        </td>
                        <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                          {payment.sessionName} — {payment.termName}
                        </td>
                        <td className="py-sm pr-sm font-mono text-mono-sm text-on-surface-variant">
                          {payment.rrr}
                        </td>
                        <td className="py-sm pr-sm font-body text-body-md text-on-surface">
                          {formatNaira(payment.amount)}
                        </td>
                        <td className="py-sm text-right">
                          <button
                            type="button"
                            aria-label={`View receipt for ${payment.receiptNo}`}
                            onClick={() => setReceiptPaymentId(payment.id)}
                            className={`${smallButtonClass} bg-surface-container-high text-on-surface hover:bg-surface-container-high/80`}
                          >
                            View receipt
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {receiptQuery.isPending && receiptPaymentId && (
            <p className="font-body text-body-sm text-on-surface-variant">Loading receipt…</p>
          )}
          {receiptQuery.isError && (
            <Alert>
              {receiptQuery.error instanceof ApiError
                ? receiptQuery.error.message
                : 'We could not load this receipt.'}
            </Alert>
          )}
          {receiptQuery.data && (
            <ReceiptView receipt={receiptQuery.data} onClose={() => setReceiptPaymentId(null)} />
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void feesQuery.refetch()}
              className={secondaryButtonClass}
            >
              Refresh fees
            </button>
          </div>
        </>
      )}
    </div>
  )
}
