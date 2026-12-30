import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { apiFetch } from '../../../lib/api'
import { formatDateOnly } from '../../../lib/dates'
import { formatNaira } from '../../../lib/money'
import { redirectToExternal } from '../../../lib/navigation'
import type {
  BillingCycle,
  BillingInvoice,
  BillingPaymentInitializeResponse,
  BillingSummary,
} from '../../../lib/types'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from '../academics/styles'
import { apiErrorMessage, INVOICE_STATUS_TONES } from './utils'

type Notice = { tone: 'success' | 'error' | 'info'; text: string }

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  PAYSTACK: 'Paystack',
  BANK_TRANSFER: 'Bank transfer',
  COMP: 'Complimentary',
}

const INVOICE_STATUS_LABELS: Record<string, string> = {
  OPEN: 'Open',
  PAID: 'Paid',
  VOID: 'Void',
  UNCOLLECTIBLE: 'Uncollectible',
}

function ReceiptDialog({
  invoice,
  schoolName,
  onClose,
}: {
  invoice: BillingInvoice
  schoolName: string
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-md">
      <button
        type="button"
        aria-label="Close receipt"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-primary/40 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="billing-receipt-heading"
        className="relative z-10 w-full max-w-lg rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-2xl shadow-primary/20"
      >
        <div className="flex items-start justify-between gap-sm">
          <div>
            <p className="font-label text-label-sm uppercase text-accent">Payment receipt</p>
            <h2
              id="billing-receipt-heading"
              className="mt-xs font-headline text-headline-sm text-on-surface"
            >
              {schoolName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={smallButtonClass + ' border border-outline-variant text-on-surface'}
          >
            Close
          </button>
        </div>

        <dl className="mt-lg grid grid-cols-1 gap-sm sm:grid-cols-2">
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Invoice</dt>
            <dd className="font-mono text-mono-sm text-on-surface">{invoice.invoiceNo}</dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Amount</dt>
            <dd className="font-title text-title-md text-on-surface">
              {formatNaira(invoice.amount)}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Plan</dt>
            <dd className="font-body text-body-md text-on-surface">
              {invoice.plan?.name ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Period</dt>
            <dd className="font-body text-body-md text-on-surface">
              {formatDateOnly(invoice.periodStart)} – {formatDateOnly(invoice.periodEnd)}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Method</dt>
            <dd className="font-body text-body-md text-on-surface">
              {invoice.paymentMethod
                ? (PAYMENT_METHOD_LABELS[invoice.paymentMethod] ?? invoice.paymentMethod)
                : '—'}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">
              Reference
            </dt>
            <dd className="font-mono text-mono-sm text-on-surface">
              {invoice.paymentReference ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">
              Paid date
            </dt>
            <dd className="font-body text-body-md text-on-surface">
              {formatDateOnly(invoice.paidAt)}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">
              Billing cycle
            </dt>
            <dd className="font-body text-body-md text-on-surface">
              {invoice.billingCycle === 'ANNUAL' ? 'Annual' : 'Per term'}
            </dd>
          </div>
        </dl>

        <div className="mt-lg flex flex-wrap justify-end gap-sm">
          <button
            type="button"
            onClick={() => window.print()}
            className={primaryButtonClass}
          >
            Print receipt
          </button>
        </div>
      </div>
    </div>
  )
}

export function InvoicesPanel({
  schoolId,
  schoolName,
  summary,
}: {
  schoolId: string
  schoolName: string
  summary: BillingSummary
}) {
  const queryClient = useQueryClient()
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(
    summary.subscription.billingCycle,
  )
  const [notice, setNotice] = useState<Notice | null>(null)
  const [payError, setPayError] = useState<string | null>(null)
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null)
  const [receiptInvoice, setReceiptInvoice] = useState<BillingInvoice | null>(null)
  const isCore = summary.corePlan.id === summary.plan.id

  const createInvoiceMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ invoice: BillingInvoice }>(`/schools/${schoolId}/billing/invoices`, {
        method: 'POST',
        body: { billingCycle },
      }),
    onSuccess: (result) => {
      setNotice({
        tone: 'success',
        text: `Invoice ${result.invoice.invoiceNo} created for ${formatNaira(result.invoice.amount)}.`,
      })
      void queryClient.invalidateQueries({ queryKey: ['billing', schoolId] })
    },
    onError: (error) => {
      setNotice({
        tone: 'error',
        text: apiErrorMessage(error, 'Could not create an invoice. Please try again.'),
      })
    },
  })

  const payMutation = useMutation({
    mutationFn: (invoiceId: string) =>
      apiFetch<BillingPaymentInitializeResponse>('/payments/billing/initialize', {
        method: 'POST',
        body: { invoiceId },
      }),
    onSuccess: (result) => {
      setPayError(null)
      setNotice({
        tone: 'info',
        text: result.mock
          ? 'Mock payment initialized — redirecting to the development checkout…'
          : 'Redirecting you to Paystack to complete payment…',
      })
      redirectToExternal(result.authorizationUrl)
    },
    onError: (error) => {
      setPayingInvoiceId(null)
      setPayError(apiErrorMessage(error, 'Could not start payment. Please try again.'))
    },
  })

  function handlePay(invoiceId: string) {
    setPayError(null)
    setNotice(null)
    setPayingInvoiceId(invoiceId)
    payMutation.mutate(invoiceId)
  }

  const invoices = summary.invoices

  return (
    <section
      id="billing-invoices"
      aria-labelledby="billing-invoices-heading"
      className="flex flex-col gap-md rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
    >
      <div>
        <h2 id="billing-invoices-heading" className="font-title text-title-lg text-on-surface">
          Invoices &amp; receipts
        </h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          {isCore
            ? 'Your free core workspace does not require payment. Invoices and receipts for paid modules or legacy plans will appear here.'
            : 'Create an invoice for the next billing period and pay online with Paystack. Pay by bank transfer and SAM will mark your invoice paid once confirmed.'}
        </p>
      </div>

      {!isCore && (
        <div className="flex flex-wrap items-end gap-md rounded-xl border border-outline-variant/70 bg-surface-container-low/60 p-md">
          <label className="flex min-w-[180px] flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Billing cycle</span>
            <select
              aria-label="Billing cycle"
              value={billingCycle}
              onChange={(event) => setBillingCycle(event.target.value as BillingCycle)}
              className={inputClass}
            >
              <option value="TERM">Per term (TERM)</option>
              <option value="ANNUAL">Per year (ANNUAL)</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              setNotice(null)
              createInvoiceMutation.mutate()
            }}
            disabled={createInvoiceMutation.isPending}
            className={primaryButtonClass}
          >
            {createInvoiceMutation.isPending ? 'Creating invoice…' : 'Create invoice'}
          </button>
          <p className="font-body text-body-sm text-on-surface-variant">
            Renewal amount:{' '}
            <span className="font-label text-on-surface">
              {billingCycle === 'TERM'
                ? `${formatNaira(summary.renewalAmount.TERM)} per term`
                : `${formatNaira(summary.renewalAmount.ANNUAL)} per year`}
            </span>
          </p>
        </div>
      )}

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {payError && <Alert>{payError}</Alert>}

      {invoices.length === 0 ? (
        <p className="rounded-xl border border-dashed border-outline-variant bg-surface-container-low/50 px-md py-lg text-center font-body text-body-md text-on-surface-variant">
          {isCore
            ? 'No invoices yet. Your free core workspace does not require payment.'
            : 'No invoices yet. Create your invoice above to pay for the next term or year.'}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-outline-variant/70">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-b border-outline-variant/70 bg-surface-container-low/60">
                <th scope="col" className="px-md py-sm font-label text-label-sm uppercase text-on-surface-variant">
                  Invoice
                </th>
                <th scope="col" className="px-md py-sm font-label text-label-sm uppercase text-on-surface-variant">
                  Period
                </th>
                <th scope="col" className="px-md py-sm font-label text-label-sm uppercase text-on-surface-variant">
                  Plan
                </th>
                <th scope="col" className="px-md py-sm font-label text-label-sm uppercase text-on-surface-variant">
                  Amount
                </th>
                <th scope="col" className="px-md py-sm font-label text-label-sm uppercase text-on-surface-variant">
                  Status
                </th>
                <th scope="col" className="px-md py-sm font-label text-label-sm uppercase text-on-surface-variant">
                  Payment
                </th>
                <th scope="col" className="px-md py-sm font-label text-label-sm uppercase text-on-surface-variant">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((invoice) => (
                <tr key={invoice.id} className="border-b border-outline-variant/40 last:border-b-0">
                  <td className="px-md py-sm font-mono text-mono-sm text-on-surface">
                    {invoice.invoiceNo}
                  </td>
                  <td className="px-md py-sm font-body text-body-sm text-on-surface-variant">
                    {formatDateOnly(invoice.periodStart)} – {formatDateOnly(invoice.periodEnd)}
                    <span className="block font-label text-label-sm text-on-surface-variant">
                      {invoice.billingCycle === 'ANNUAL' ? 'Annual' : 'Per term'}
                    </span>
                  </td>
                  <td className="px-md py-sm font-body text-body-sm text-on-surface">
                    {invoice.plan?.name ?? '—'}
                  </td>
                  <td className="px-md py-sm font-label text-label-md text-on-surface">
                    {formatNaira(invoice.amount)}
                  </td>
                  <td className="px-md py-sm">
                    <span
                      className={`inline-flex rounded-full px-sm py-[2px] font-label text-label-sm ${
                        INVOICE_STATUS_TONES[invoice.status] ??
                        'bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      {INVOICE_STATUS_LABELS[invoice.status] ?? invoice.status}
                    </span>
                  </td>
                  <td className="px-md py-sm font-body text-body-sm text-on-surface-variant">
                    {invoice.paymentMethod ? (
                      <>
                        <span className="block text-on-surface">
                          {PAYMENT_METHOD_LABELS[invoice.paymentMethod] ?? invoice.paymentMethod}
                        </span>
                        {invoice.paymentReference && (
                          <span className="block font-mono text-mono-sm">
                            {invoice.paymentReference}
                          </span>
                        )}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-md py-sm">
                    {invoice.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => handlePay(invoice.id)}
                        disabled={payMutation.isPending}
                        className={primaryButtonClass}
                      >
                        {payingInvoiceId === invoice.id && payMutation.isPending
                          ? 'Starting payment…'
                          : 'Pay now'}
                      </button>
                    )}
                    {invoice.status === 'PAID' && (
                      <button
                        type="button"
                        onClick={() => setReceiptInvoice(invoice)}
                        className={secondaryButtonClass}
                      >
                        View receipt
                      </button>
                    )}
                    {(invoice.status === 'VOID' || invoice.status === 'UNCOLLECTIBLE') && (
                      <span className="font-body text-body-sm text-on-surface-variant">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {receiptInvoice && (
        <ReceiptDialog
          invoice={receiptInvoice}
          schoolName={schoolName}
          onClose={() => setReceiptInvoice(null)}
        />
      )}
    </section>
  )
}
