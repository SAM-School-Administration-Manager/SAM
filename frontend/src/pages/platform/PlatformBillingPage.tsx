import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { useToast } from '../../components/ui/Toast'
import { ApiError, apiFetch } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import {
  INVOICE_STATUS_TONES,
  SUBSCRIPTION_STATUS_LABELS,
  SUBSCRIPTION_STATUS_TONES,
} from '../admin/billing/utils'
import type {
  BillingInvoiceStatus,
  PlatformBillingInvoice,
  PlatformBillingInvoicesResponse,
  PlatformBillingOverviewResponse,
  PlatformBillingOverviewSchool,
  SubscriptionStatus,
} from '../../lib/types'
import {
  PaginationControls,
  PlatformDialog,
  platformButtonClass,
  platformCardClass,
  platformInputClass,
  platformSecondaryButtonClass,
  platformSmallButtonClass,
} from './shared'

const PAGE_SIZE = 10

type InvoiceStatusFilter = 'ALL' | BillingInvoiceStatus
type AdjustKind = 'extend' | 'comp' | 'pricing'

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

const ADJUST_TITLES: Record<AdjustKind, string> = {
  extend: 'Extend trial',
  comp: 'Comp subscription',
  pricing: 'Pricing override',
}

const ADJUST_SUBMIT_LABELS: Record<AdjustKind, string> = {
  extend: 'Apply extension',
  comp: 'Apply comp',
  pricing: 'Save pricing',
}

const ADJUST_SUCCESS_MESSAGES: Record<AdjustKind, string> = {
  extend: 'Trial extended.',
  comp: 'Complimentary subscription applied.',
  pricing: 'Pricing override saved.',
}

function subscriptionSummary(school: PlatformBillingOverviewSchool): string {
  const status = school.subscription?.effectiveStatus ?? school.subscription?.status
  if (!status) return 'No subscription'
  return SUBSCRIPTION_STATUS_LABELS[status as SubscriptionStatus] ?? status
}

export function PlatformBillingPage() {
  const queryClient = useQueryClient()
  const toast = useToast()

  const [invoiceStatus, setInvoiceStatus] = useState<InvoiceStatusFilter>('ALL')
  const [invoicePage, setInvoicePage] = useState(1)

  const [adjust, setAdjust] = useState<{
    school: PlatformBillingOverviewSchool
    kind: AdjustKind
  } | null>(null)
  const [adjustDays, setAdjustDays] = useState('14')
  const [adjustMonths, setAdjustMonths] = useState('1')
  const [adjustDiscount, setAdjustDiscount] = useState('')
  const [adjustCustomPrice, setAdjustCustomPrice] = useState('')
  const [adjustNotes, setAdjustNotes] = useState('')

  const [paidInvoice, setPaidInvoice] = useState<PlatformBillingInvoice | null>(null)
  const [paidAmount, setPaidAmount] = useState('')
  const [paidReference, setPaidReference] = useState('')
  const [paidNote, setPaidNote] = useState('')

  const overviewQuery = useQuery({
    queryKey: ['platform-billing-overview'],
    queryFn: () => apiFetch<PlatformBillingOverviewResponse>('/platform/billing/overview'),
  })

  const invoicesQuery = useQuery({
    queryKey: ['platform-billing-invoices', invoiceStatus, invoicePage],
    queryFn: () => {
      const params = new URLSearchParams()
      if (invoiceStatus !== 'ALL') params.set('status', invoiceStatus)
      params.set('page', String(invoicePage))
      params.set('pageSize', String(PAGE_SIZE))
      return apiFetch<PlatformBillingInvoicesResponse>(
        `/platform/billing/invoices?${params.toString()}`,
      )
    },
  })

  const adjustMutation = useMutation({
    mutationFn: ({
      schoolId,
      kind,
      body,
    }: {
      schoolId: string
      kind: AdjustKind
      body: Record<string, unknown>
    }) => {
      if (kind === 'extend') {
        return apiFetch(`/platform/schools/${schoolId}/billing/extend-trial`, {
          method: 'POST',
          body,
        })
      }
      if (kind === 'comp') {
        return apiFetch(`/platform/schools/${schoolId}/billing/comp`, {
          method: 'POST',
          body,
        })
      }
      return apiFetch(`/platform/schools/${schoolId}/billing/pricing`, {
        method: 'PATCH',
        body,
      })
    },
    onSuccess: (_data, variables) => {
      toast.success(ADJUST_SUCCESS_MESSAGES[variables.kind])
      setAdjust(null)
      void queryClient.invalidateQueries({ queryKey: ['platform-billing-overview'] })
      void queryClient.invalidateQueries({ queryKey: ['platform-school', variables.schoolId] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not update billing.')
    },
  })

  const markPaidMutation = useMutation({
    mutationFn: ({ invoiceId, body }: { invoiceId: string; body: Record<string, unknown> }) =>
      apiFetch(`/platform/billing/invoices/${invoiceId}/mark-paid`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => {
      toast.success('Invoice marked as paid.')
      setPaidInvoice(null)
      void queryClient.invalidateQueries({ queryKey: ['platform-billing-invoices'] })
      void queryClient.invalidateQueries({ queryKey: ['platform-billing-overview'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not mark invoice as paid.')
    },
  })

  function openAdjust(school: PlatformBillingOverviewSchool, kind: AdjustKind) {
    setAdjust({ school, kind })
    adjustMutation.reset()
    const subscription = school.subscription
    setAdjustDays('14')
    setAdjustMonths('1')
    setAdjustDiscount(
      subscription && subscription.discountPercent > 0 ? String(subscription.discountPercent) : '',
    )
    setAdjustCustomPrice(
      subscription && subscription.customPricePerTerm !== null
        ? String(subscription.customPricePerTerm)
        : '',
    )
    setAdjustNotes(subscription?.notes ?? '')
  }

  function openMarkPaid(invoice: PlatformBillingInvoice) {
    setPaidInvoice(invoice)
    markPaidMutation.reset()
    setPaidAmount(String(invoice.amount))
    setPaidReference('')
    setPaidNote('')
  }

  function handleAdjustSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!adjust) return
    const { school, kind } = adjust
    if (kind === 'extend') {
      const days = Number(adjustDays)
      if (!Number.isFinite(days) || days <= 0) {
        toast.error('Enter a positive number of days.')
        return
      }
      adjustMutation.mutate({ schoolId: school.schoolId, kind, body: { days: Math.round(days) } })
      return
    }
    if (kind === 'comp') {
      const months = Number(adjustMonths)
      if (!Number.isFinite(months) || months <= 0) {
        toast.error('Enter a positive number of months.')
        return
      }
      adjustMutation.mutate({
        schoolId: school.schoolId,
        kind,
        body: { months: Math.round(months) },
      })
      return
    }
    const body: Record<string, unknown> = {}
    if (adjustDiscount.trim() !== '') {
      const value = Number(adjustDiscount)
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        toast.error('Discount percent must be between 0 and 100.')
        return
      }
      body.discountPercent = value
    }
    if (adjustCustomPrice.trim() !== '') {
      const value = Number(adjustCustomPrice)
      if (!Number.isFinite(value) || value < 0) {
        toast.error('Custom price must be a non-negative number.')
        return
      }
      body.customPricePerTerm = value
    }
    if (adjustNotes.trim() !== '') body.notes = adjustNotes.trim()
    adjustMutation.mutate({ schoolId: school.schoolId, kind, body })
  }

  function handleMarkPaidSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!paidInvoice) return
    const body: Record<string, unknown> = {}
    if (paidAmount.trim() !== '') {
      const value = Number(paidAmount)
      if (!Number.isFinite(value) || value <= 0) {
        toast.error('Amount must be a positive number.')
        return
      }
      body.amount = value
    }
    if (paidReference.trim() !== '') body.reference = paidReference.trim()
    if (paidNote.trim() !== '') body.note = paidNote.trim()
    markPaidMutation.mutate({ invoiceId: paidInvoice.id, body })
  }

  const overviewSchools = overviewQuery.data?.schools ?? []
  const invoices = invoicesQuery.data?.invoices ?? []

  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Platform console</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Billing
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Review school subscriptions, reconcile bank transfers and apply manual billing
          adjustments.
        </p>
      </div>

      <div className="flex items-start gap-sm rounded-xl border border-outline-variant/70 bg-surface-container-low px-md py-sm font-body text-body-sm text-on-surface-variant">
        <span
          className="mt-[6px] inline-block h-2 w-2 shrink-0 rounded-full bg-accent"
          aria-hidden="true"
        />
        <span>
          Pricing is placeholder and awaiting final plan configuration. Confirm bank transfers
          before marking invoices as paid.
        </span>
      </div>

      <section className={platformCardClass} aria-labelledby="billing-overview-heading">
        <h2 id="billing-overview-heading" className="font-title text-title-lg text-on-surface">
          Schools overview
        </h2>
        {overviewQuery.isPending && (
          <p className="mt-md font-body text-body-sm text-on-surface-variant">
            Loading billing overview…
          </p>
        )}
        {overviewQuery.isError && (
          <div className="mt-md">
            <Alert>
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <span>
                  {overviewQuery.error instanceof ApiError
                    ? overviewQuery.error.message
                    : 'We could not load the billing overview.'}
                </span>
                <button
                  type="button"
                  onClick={() => void overviewQuery.refetch()}
                  className="font-label text-label-md underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            </Alert>
          </div>
        )}
        {overviewQuery.data && (
          <div className="mt-md overflow-x-auto">
            <table className="w-full min-w-[48rem] border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                  <th className="py-sm pr-md">School</th>
                  <th className="py-sm pr-md">Plan</th>
                  <th className="py-sm pr-md">Subscription</th>
                  <th className="py-sm pr-md">Active students</th>
                  <th className="py-sm text-right">Quick actions</th>
                </tr>
              </thead>
              <tbody>
                {overviewSchools.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-lg text-center font-body text-body-sm text-on-surface-variant"
                    >
                      No schools yet.
                    </td>
                  </tr>
                )}
                {overviewSchools.map((school) => {
                  const status = (school.subscription?.effectiveStatus ??
                    school.subscription?.status ??
                    null) as SubscriptionStatus | null
                  return (
                    <tr key={school.schoolId} className="border-b border-outline-variant/40 align-top">
                      <td className="py-md pr-md">
                        <Link
                          to={`/platform/schools/${school.schoolId}`}
                          className="font-label text-label-md text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          {school.schoolName}
                        </Link>
                        <p className="mt-[2px] font-mono text-mono-sm text-on-surface-variant">
                          {school.slug}
                        </p>
                      </td>
                      <td className="py-md pr-md font-label text-label-md text-on-surface">
                        {school.plan?.name ?? 'No plan'}
                      </td>
                      <td className="py-md pr-md">
                        {status ? (
                          <span
                            className={`inline-flex items-center rounded-full px-sm py-[2px] font-label text-label-sm ${SUBSCRIPTION_STATUS_TONES[status] ?? 'bg-surface-container-high text-on-surface-variant'}`}
                          >
                            {SUBSCRIPTION_STATUS_LABELS[status] ?? status}
                          </span>
                        ) : (
                          <span className="font-body text-body-sm text-on-surface-variant">
                            {subscriptionSummary(school)}
                          </span>
                        )}
                      </td>
                      <td className="py-md pr-md font-body text-body-md text-on-surface">
                        {school.activeStudents} /{' '}
                        {school.studentLimit === null ? 'Unlimited' : school.studentLimit}
                      </td>
                      <td className="py-md">
                        <div className="flex flex-wrap items-center justify-end gap-xs">
                          <button
                            type="button"
                            onClick={() => openAdjust(school, 'extend')}
                            className={platformSmallButtonClass}
                          >
                            Extend trial
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdjust(school, 'comp')}
                            className={platformSmallButtonClass}
                          >
                            Comp
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdjust(school, 'pricing')}
                            className={platformSmallButtonClass}
                          >
                            Pricing
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={platformCardClass} aria-labelledby="platform-invoices-heading">
        <div className="flex flex-wrap items-end justify-between gap-md">
          <div>
            <h2 id="platform-invoices-heading" className="font-title text-title-lg text-on-surface">
              Invoices
            </h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Platform subscription invoices across all schools.
            </p>
          </div>
          <div className="flex flex-col gap-xs">
            <label htmlFor="invoice-status-filter" className="font-label text-label-md text-on-surface">
              Invoice status
            </label>
            <select
              id="invoice-status-filter"
              value={invoiceStatus}
              onChange={(event) => {
                setInvoiceStatus(event.target.value as InvoiceStatusFilter)
                setInvoicePage(1)
              }}
              className={platformInputClass}
            >
              <option value="ALL">All statuses</option>
              <option value="OPEN">Open</option>
              <option value="PAID">Paid</option>
              <option value="VOID">Void</option>
              <option value="UNCOLLECTIBLE">Uncollectible</option>
            </select>
          </div>
        </div>

        {invoicesQuery.isError && (
          <div className="mt-md">
            <Alert>
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <span>
                  {invoicesQuery.error instanceof ApiError
                    ? invoicesQuery.error.message
                    : 'We could not load invoices.'}
                </span>
                <button
                  type="button"
                  onClick={() => void invoicesQuery.refetch()}
                  className="font-label text-label-md underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            </Alert>
          </div>
        )}

        <div className="mt-md overflow-x-auto">
          <table className="w-full min-w-[58rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                <th className="py-sm pr-md">Invoice</th>
                <th className="py-sm pr-md">School</th>
                <th className="py-sm pr-md">Plan</th>
                <th className="py-sm pr-md">Amount</th>
                <th className="py-sm pr-md">Period</th>
                <th className="py-sm pr-md">Status</th>
                <th className="py-sm pr-md">Method</th>
                <th className="py-sm text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoicesQuery.isPending && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-lg text-center font-body text-body-sm text-on-surface-variant"
                  >
                    Loading invoices…
                  </td>
                </tr>
              )}
              {!invoicesQuery.isPending && !invoicesQuery.isError && invoices.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-lg text-center font-body text-body-sm text-on-surface-variant"
                  >
                    No invoices found.
                  </td>
                </tr>
              )}
              {invoices.map((invoice) => (
                <tr key={invoice.id} className="border-b border-outline-variant/40 align-top">
                  <td className="py-md pr-md font-mono text-mono-sm text-on-surface">
                    {invoice.invoiceNo}
                  </td>
                  <td className="py-md pr-md font-body text-body-md text-on-surface">
                    {invoice.school?.name ?? '—'}
                  </td>
                  <td className="py-md pr-md font-body text-body-md text-on-surface">
                    {invoice.plan?.name ?? '—'}
                  </td>
                  <td className="py-md pr-md font-label text-label-md text-on-surface">
                    {formatNaira(invoice.amount)}
                  </td>
                  <td className="py-md pr-md font-body text-body-sm text-on-surface-variant">
                    {formatDateOnly(invoice.periodStart)} – {formatDateOnly(invoice.periodEnd)}
                  </td>
                  <td className="py-md pr-md">
                    <span
                      className={`inline-flex items-center rounded-full px-sm py-[2px] font-label text-label-sm ${INVOICE_STATUS_TONES[invoice.status] ?? 'bg-surface-container-high text-on-surface-variant'}`}
                    >
                      {INVOICE_STATUS_LABELS[invoice.status] ?? invoice.status}
                    </span>
                  </td>
                  <td className="py-md pr-md font-body text-body-sm text-on-surface-variant">
                    {invoice.paymentMethod
                      ? (PAYMENT_METHOD_LABELS[invoice.paymentMethod] ?? invoice.paymentMethod)
                      : '—'}
                  </td>
                  <td className="py-md">
                    <div className="flex justify-end">
                      {invoice.status === 'OPEN' ? (
                        <button
                          type="button"
                          onClick={() => openMarkPaid(invoice)}
                          className={platformButtonClass}
                        >
                          Mark paid (bank transfer)
                        </button>
                      ) : (
                        <span className="font-body text-body-sm text-on-surface-variant">—</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {invoicesQuery.data && (
          <PaginationControls
            pagination={invoicesQuery.data.pagination}
            onPageChange={setInvoicePage}
          />
        )}
      </section>

      {adjust && (
        <PlatformDialog
          title={`${ADJUST_TITLES[adjust.kind]} — ${adjust.school.schoolName}`}
          onClose={() => setAdjust(null)}
        >
          <form onSubmit={handleAdjustSubmit} noValidate className="flex flex-col gap-md">
            {adjustMutation.isError && (
              <Alert>
                {adjustMutation.error instanceof ApiError
                  ? adjustMutation.error.message
                  : 'Could not update billing.'}
              </Alert>
            )}
            {adjust.kind === 'extend' && (
              <div className="flex flex-col gap-xs">
                <label htmlFor="billing-adjust-days" className="font-label text-label-md text-on-surface">
                  Extend trial (days)
                </label>
                <input
                  id="billing-adjust-days"
                  type="number"
                  min={1}
                  value={adjustDays}
                  onChange={(event) => setAdjustDays(event.target.value)}
                  className={platformInputClass}
                />
              </div>
            )}
            {adjust.kind === 'comp' && (
              <div className="flex flex-col gap-xs">
                <label htmlFor="billing-adjust-months" className="font-label text-label-md text-on-surface">
                  Complimentary months
                </label>
                <input
                  id="billing-adjust-months"
                  type="number"
                  min={1}
                  value={adjustMonths}
                  onChange={(event) => setAdjustMonths(event.target.value)}
                  className={platformInputClass}
                />
              </div>
            )}
            {adjust.kind === 'pricing' && (
              <>
                <div className="flex flex-col gap-xs">
                  <label htmlFor="billing-adjust-discount" className="font-label text-label-md text-on-surface">
                    Discount percent
                  </label>
                  <input
                    id="billing-adjust-discount"
                    type="number"
                    min={0}
                    max={100}
                    value={adjustDiscount}
                    onChange={(event) => setAdjustDiscount(event.target.value)}
                    className={platformInputClass}
                  />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor="billing-adjust-custom" className="font-label text-label-md text-on-surface">
                    Custom price per term (NGN)
                  </label>
                  <input
                    id="billing-adjust-custom"
                    type="number"
                    min={0}
                    value={adjustCustomPrice}
                    onChange={(event) => setAdjustCustomPrice(event.target.value)}
                    className={platformInputClass}
                  />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor="billing-adjust-notes" className="font-label text-label-md text-on-surface">
                    Pricing notes
                  </label>
                  <input
                    id="billing-adjust-notes"
                    value={adjustNotes}
                    onChange={(event) => setAdjustNotes(event.target.value)}
                    className={platformInputClass}
                  />
                </div>
              </>
            )}
            <div className="flex justify-end gap-sm">
              <button
                type="button"
                onClick={() => setAdjust(null)}
                className={platformSecondaryButtonClass}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adjustMutation.isPending}
                className={platformButtonClass}
              >
                {adjustMutation.isPending ? 'Saving…' : ADJUST_SUBMIT_LABELS[adjust.kind]}
              </button>
            </div>
          </form>
        </PlatformDialog>
      )}

      {paidInvoice && (
        <PlatformDialog
          title={`Mark invoice ${paidInvoice.invoiceNo} as paid`}
          onClose={() => setPaidInvoice(null)}
        >
          <form onSubmit={handleMarkPaidSubmit} noValidate className="flex flex-col gap-md">
            <p className="font-body text-body-sm text-on-surface-variant">
              Record a manual bank transfer for {paidInvoice.school?.name ?? 'this school'}. The
              invoice will be marked paid and the subscription updated.
            </p>
            {markPaidMutation.isError && (
              <Alert>
                {markPaidMutation.error instanceof ApiError
                  ? markPaidMutation.error.message
                  : 'Could not mark invoice as paid.'}
              </Alert>
            )}
            <div className="flex flex-col gap-xs">
              <label htmlFor="mark-paid-amount" className="font-label text-label-md text-on-surface">
                Amount (NGN)
              </label>
              <input
                id="mark-paid-amount"
                type="number"
                min={1}
                value={paidAmount}
                onChange={(event) => setPaidAmount(event.target.value)}
                className={platformInputClass}
              />
            </div>
            <div className="flex flex-col gap-xs">
              <label htmlFor="mark-paid-reference" className="font-label text-label-md text-on-surface">
                Payment reference
              </label>
              <input
                id="mark-paid-reference"
                value={paidReference}
                onChange={(event) => setPaidReference(event.target.value)}
                placeholder="Bank transfer reference"
                className={platformInputClass}
              />
            </div>
            <div className="flex flex-col gap-xs">
              <label htmlFor="mark-paid-note" className="font-label text-label-md text-on-surface">
                Note
              </label>
              <textarea
                id="mark-paid-note"
                rows={2}
                value={paidNote}
                onChange={(event) => setPaidNote(event.target.value)}
                placeholder="Optional reconciliation note"
                className="w-full rounded-xl border border-outline-variant bg-surface px-md py-sm font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex justify-end gap-sm">
              <button
                type="button"
                onClick={() => setPaidInvoice(null)}
                className={platformSecondaryButtonClass}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={markPaidMutation.isPending}
                className={platformButtonClass}
              >
                {markPaidMutation.isPending ? 'Marking paid…' : 'Mark as paid'}
              </button>
            </div>
          </form>
        </PlatformDialog>
      )}
    </div>
  )
}
