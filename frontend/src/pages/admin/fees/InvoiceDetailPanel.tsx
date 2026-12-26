import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ReceiptView } from '../../../components/fees/ReceiptView'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import { formatDateOnly } from '../../../lib/dates'
import { formatNaira } from '../../../lib/money'
import type {
  Invoice,
  ManualPaymentResult,
  PaymentReceipt,
} from '../../../lib/types'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from '../academics/styles'

const statusStyles: Record<Invoice['status'], string> = {
  UNPAID: 'bg-error/10 text-error',
  PARTIAL: 'bg-accent/15 text-on-surface',
  PAID: 'bg-success/10 text-success',
}

export function InvoiceDetailPanel({
  schoolId,
  invoiceId,
  onClose,
}: {
  schoolId: string
  invoiceId: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<'CASH' | 'TRANSFER'>('CASH')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [paidAt, setPaidAt] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null)

  const invoiceQuery = useQuery({
    queryKey: ['fees-invoice', schoolId, invoiceId],
    queryFn: () =>
      apiFetch<{ invoice: Invoice }>(`/schools/${schoolId}/fees/invoices/${invoiceId}`),
  })

  const receiptQuery = useQuery({
    queryKey: ['fees-receipt', schoolId, receiptPaymentId],
    queryFn: () =>
      apiFetch<PaymentReceipt>(
        `/schools/${schoolId}/fees/payments/${receiptPaymentId}/receipt`,
      ),
    enabled: Boolean(receiptPaymentId),
  })

  const paymentMutation = useMutation({
    mutationFn: (payload: {
      amount: number
      method: 'CASH' | 'TRANSFER'
      reference?: string
      note?: string
      paidAt?: string
    }) =>
      apiFetch<ManualPaymentResult>(
        `/schools/${schoolId}/fees/invoices/${invoiceId}/payments`,
        { method: 'POST', body: payload },
      ),
    onSuccess: (result) => {
      setError(null)
      setMessage(`Payment recorded. Receipt ${result.payment.receiptNo ?? ''}.`)
      setAmount('')
      setReference('')
      setNote('')
      setPaidAt('')
      void queryClient.invalidateQueries({ queryKey: ['fees-invoice', schoolId, invoiceId] })
      void queryClient.invalidateQueries({ queryKey: ['fees-invoices', schoolId] })
      void queryClient.invalidateQueries({ queryKey: ['fees-summary', schoolId] })
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not record the payment.')
    },
  })

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage(null)
    const parsedAmount = Number(amount)
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setError('Amount must be a whole number of Naira greater than 0.')
      return
    }
    setError(null)
    paymentMutation.mutate({
      amount: parsedAmount,
      method,
      reference: reference.trim() || undefined,
      note: note.trim() || undefined,
      paidAt: paidAt || undefined,
    })
  }

  if (invoiceQuery.isPending) {
    return (
      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
        <p className="font-body text-body-sm text-on-surface-variant">Loading invoice…</p>
      </section>
    )
  }

  if (invoiceQuery.isError) {
    return (
      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>
              {invoiceQuery.error instanceof ApiError
                ? invoiceQuery.error.message
                : 'We could not load this invoice.'}
            </span>
            <button type="button" onClick={onClose} className={smallButtonClass}>
              Close
            </button>
          </div>
        </Alert>
      </section>
    )
  }

  const invoice = invoiceQuery.data.invoice

  return (
    <div className="flex flex-col gap-md">
      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-start justify-between gap-sm">
          <div>
            <p className="font-label text-label-sm uppercase text-accent">Invoice</p>
            <h2 className="mt-xs font-title text-title-lg text-on-surface">
              {invoice.student.fullName}
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              {invoice.student.admissionNo}
              {invoice.student.classLabel ? ` · ${invoice.student.classLabel}` : ''} ·{' '}
              {invoice.term.sessionName} — {invoice.term.name}
            </p>
          </div>
          <div className="flex items-center gap-sm">
            <span
              className={`rounded-full px-sm py-[2px] font-label text-label-sm ${statusStyles[invoice.status]}`}
            >
              {invoice.status}
            </span>
            <button type="button" onClick={onClose} className={secondaryButtonClass}>
              Close invoice
            </button>
          </div>
        </div>

        <div className="mt-md grid grid-cols-1 gap-sm sm:grid-cols-4">
          <div>
            <p className="font-label text-label-sm text-on-surface-variant">Total</p>
            <p className="font-title text-title-md text-on-surface">{formatNaira(invoice.total)}</p>
          </div>
          <div>
            <p className="font-label text-label-sm text-on-surface-variant">Paid</p>
            <p className="font-title text-title-md text-on-surface">{formatNaira(invoice.paid)}</p>
          </div>
          <div>
            <p className="font-label text-label-sm text-on-surface-variant">Balance</p>
            <p className="font-title text-title-md text-on-surface">{formatNaira(invoice.balance)}</p>
          </div>
          <div>
            <p className="font-label text-label-sm text-on-surface-variant">Due date</p>
            <p className="font-title text-title-md text-on-surface">
              {formatDateOnly(invoice.dueDate)}
            </p>
          </div>
        </div>

        <div className="mt-lg">
          <h3 className="font-label text-label-md text-on-surface">Invoice lines</h3>
          <table className="mt-sm w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                <th className="py-sm pr-sm">Description</th>
                <th className="py-sm text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line) => (
                <tr key={line.id} className="border-b border-outline-variant/40">
                  <td className="py-sm pr-sm font-body text-body-md text-on-surface">
                    {line.description}
                  </td>
                  <td className="py-sm text-right font-body text-body-md text-on-surface">
                    {formatNaira(line.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h3 className="font-title text-title-md text-on-surface">Payments</h3>
        {invoice.payments.length === 0 ? (
          <p className="mt-sm font-body text-body-sm text-on-surface-variant">
            No payments recorded yet.
          </p>
        ) : (
          <div className="mt-sm overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                  <th className="py-sm pr-sm">Date</th>
                  <th className="py-sm pr-sm">Method</th>
                  <th className="py-sm pr-sm">Amount</th>
                  <th className="py-sm pr-sm">Status</th>
                  <th className="py-sm pr-sm">Receipt</th>
                  <th className="py-sm text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoice.payments.map((payment) => (
                  <tr key={payment.id} className="border-b border-outline-variant/40">
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                      {formatDateOnly(payment.paidAt ?? payment.createdAt)}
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
                    <td className="py-sm pr-sm font-mono text-mono-sm text-on-surface-variant">
                      {payment.receiptNo ?? '—'}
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

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h3 className="font-title text-title-md text-on-surface">Record manual payment</h3>
        {invoice.balance <= 0 ? (
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            This invoice is fully paid. No further payment can be recorded.
          </p>
        ) : (
          <>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Remaining balance: {formatNaira(invoice.balance)}. Record cash or bank transfer
              payments received outside Paystack.
            </p>
            {error && (
              <div className="mt-md">
                <Alert>{error}</Alert>
              </div>
            )}
            {message && !error && (
              <div className="mt-md">
                <Alert tone="success">{message}</Alert>
              </div>
            )}
            <form
              onSubmit={handleSubmit}
              className="mt-md grid grid-cols-1 items-end gap-md sm:grid-cols-2 lg:grid-cols-3"
              noValidate
            >
              <label className="flex flex-col gap-xs">
                <span className="font-label text-label-md text-on-surface">Amount (NGN)</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder={String(invoice.balance)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-xs">
                <span className="font-label text-label-md text-on-surface">Payment method</span>
                <select
                  value={method}
                  onChange={(event) => setMethod(event.target.value as 'CASH' | 'TRANSFER')}
                  className={inputClass}
                >
                  <option value="CASH">Cash</option>
                  <option value="TRANSFER">Bank transfer</option>
                </select>
              </label>
              <label className="flex flex-col gap-xs">
                <span className="font-label text-label-md text-on-surface">
                  Payment reference (optional)
                </span>
                <input
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder="Bank slip or receipt reference"
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-xs">
                <span className="font-label text-label-md text-on-surface">
                  Payment date (optional)
                </span>
                <input
                  type="date"
                  value={paidAt}
                  onChange={(event) => setPaidAt(event.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-xs sm:col-span-2">
                <span className="font-label text-label-md text-on-surface">Note (optional)</span>
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Any additional note"
                  className={inputClass}
                />
              </label>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={paymentMutation.isPending}
                  className={primaryButtonClass}
                >
                  {paymentMutation.isPending ? 'Recording…' : 'Record payment'}
                </button>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  )
}
