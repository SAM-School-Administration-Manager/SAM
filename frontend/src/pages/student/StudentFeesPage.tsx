import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ReceiptView } from '../../components/fees/ReceiptView'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import * as navigation from '../../lib/navigation'
import type {
  Invoice,
  PaymentReceipt,
  PaystackInitializeResponse,
  StudentFeesResponse,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { primaryButtonClass, secondaryButtonClass, smallButtonClass } from '../admin/academics/styles'

const statusStyles: Record<Invoice['status'], string> = {
  UNPAID: 'bg-error/10 text-error',
  PARTIAL: 'bg-accent/15 text-on-surface',
  PAID: 'bg-success/10 text-success',
}

export function StudentFeesPage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''
  const queryClient = useQueryClient()
  const [payError, setPayError] = useState<string | null>(null)
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null)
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

  const payMutation = useMutation({
    mutationFn: (invoiceId: string) =>
      apiFetch<PaystackInitializeResponse>('/payments/paystack/initialize', {
        method: 'POST',
        body: { invoiceId },
      }),
    onSuccess: (data) => {
      setPayError(null)
      navigation.redirectToExternal(data.authorizationUrl)
    },
    onError: (err) => {
      setPayingInvoiceId(null)
      setPayError(
        err instanceof ApiError
          ? err.message
          : 'We could not start the Paystack payment. Please try again.',
      )
    },
  })

  function payInvoice(invoiceId: string) {
    setPayError(null)
    setPayingInvoiceId(invoiceId)
    payMutation.mutate(invoiceId)
  }

  if (!activeSchool) return null

  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Student portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Fees
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          View your term invoices, pay outstanding balances online and download receipts.
        </p>
      </div>

      {payError && <Alert>{payError}</Alert>}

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

      {feesQuery.data && (
        <>
          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <h2 className="font-title text-title-lg text-on-surface">Account summary</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              {feesQuery.data.student.fullName} · {feesQuery.data.student.admissionNo}
            </p>
            <div className="mt-md grid grid-cols-1 gap-md sm:grid-cols-3">
              <div className="rounded-xl border border-outline-variant/60 p-md">
                <p className="font-label text-label-sm uppercase text-on-surface-variant">
                  Outstanding balance
                </p>
                <p className="mt-xs font-title text-title-lg text-on-surface">
                  {formatNaira(feesQuery.data.summary.totals.outstanding)}
                </p>
              </div>
              <div className="rounded-xl border border-outline-variant/60 p-md">
                <p className="font-label text-label-sm uppercase text-on-surface-variant">
                  Total billed
                </p>
                <p className="mt-xs font-title text-title-lg text-on-surface">
                  {formatNaira(feesQuery.data.summary.totals.billed)}
                </p>
              </div>
              <div className="rounded-xl border border-outline-variant/60 p-md">
                <p className="font-label text-label-sm uppercase text-on-surface-variant">
                  Total paid
                </p>
                <p className="mt-xs font-title text-title-lg text-on-surface">
                  {formatNaira(feesQuery.data.summary.totals.paid)}
                </p>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-md">
            <h2 className="font-title text-title-lg text-on-surface">Invoices</h2>
            {feesQuery.data.invoices.length === 0 && (
              <div className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
                <p className="font-body text-body-md text-on-surface-variant">
                  No fee invoices have been issued for you yet.
                </p>
              </div>
            )}
            {feesQuery.data.invoices.map((invoice) => (
              <article
                key={invoice.id}
                className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
              >
                <div className="flex flex-wrap items-start justify-between gap-sm">
                  <div>
                    <h3 className="font-title text-title-md text-on-surface">
                      {invoice.term.sessionName} — {invoice.term.name}
                    </h3>
                    <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
                      Due {formatDateOnly(invoice.dueDate)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-sm py-[2px] font-label text-label-sm ${statusStyles[invoice.status]}`}
                  >
                    {invoice.status}
                  </span>
                </div>

                <div className="mt-md grid grid-cols-1 gap-sm sm:grid-cols-3">
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Total: <span className="text-on-surface">{formatNaira(invoice.total)}</span>
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Paid: <span className="text-on-surface">{formatNaira(invoice.paid)}</span>
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Balance: <span className="text-on-surface">{formatNaira(invoice.balance)}</span>
                  </p>
                </div>

                {invoice.lines.length > 0 && (
                  <ul className="mt-md flex flex-col gap-xs border-t border-outline-variant/50 pt-md">
                    {invoice.lines.map((line) => (
                      <li
                        key={line.id}
                        className="flex flex-wrap justify-between gap-sm font-body text-body-sm text-on-surface-variant"
                      >
                        <span>{line.description}</span>
                        <span className="text-on-surface">{formatNaira(line.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-md flex flex-wrap items-center justify-end gap-sm">
                  {invoice.balance > 0 ? (
                    <button
                      type="button"
                      disabled={payingInvoiceId === invoice.id}
                      onClick={() => payInvoice(invoice.id)}
                      className={primaryButtonClass}
                    >
                      {payingInvoiceId === invoice.id ? 'Starting payment…' : 'Pay now'}
                    </button>
                  ) : (
                    <p className="font-label text-label-sm text-success">Paid in full</p>
                  )}
                </div>
              </article>
            ))}
          </section>

          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <h2 className="font-title text-title-lg text-on-surface">Payment history</h2>
            {feesQuery.data.payments.length === 0 ? (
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
                      <th className="py-sm pr-sm">Method</th>
                      <th className="py-sm pr-sm">Amount</th>
                      <th className="py-sm pr-sm">Status</th>
                      <th className="py-sm text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feesQuery.data.payments.map((payment) => (
                      <tr key={payment.id} className="border-b border-outline-variant/40">
                        <td className="py-sm pr-sm font-mono text-mono-sm text-on-surface">
                          {payment.receiptNo ?? '—'}
                        </td>
                        <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                          {payment.sessionName} — {payment.termName}
                        </td>
                        <td className="py-sm pr-sm font-body text-body-sm text-on-surface">
                          {payment.method}
                        </td>
                        <td className="py-sm pr-sm font-body text-body-md text-on-surface">
                          {formatNaira(payment.amount)}
                        </td>
                        <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                          {payment.status}
                        </td>
                        <td className="py-sm text-right">
                          {payment.status === 'SUCCESS' && payment.receiptNo && (
                            <button
                              type="button"
                              aria-label={`View receipt for ${payment.receiptNo}`}
                              onClick={() => setReceiptPaymentId(payment.id)}
                              className={`${smallButtonClass} bg-surface-container-high text-on-surface hover:bg-surface-container-high/80`}
                            >
                              View receipt
                            </button>
                          )}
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
              onClick={() => void queryClient.invalidateQueries({ queryKey: ['student-fees', schoolId] })}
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
