import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ReceiptView } from '../../../components/fees/ReceiptView'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiDownload, apiFetch } from '../../../lib/api'
import { formatDateOnly } from '../../../lib/dates'
import { formatNaira } from '../../../lib/money'
import type { FeePaymentsListResponse, PaymentReceipt } from '../../../lib/types'
import { inputClass, secondaryButtonClass, smallButtonClass } from '../academics/styles'
import { useAcademicOptions } from './useAcademicOptions'

export function PaymentsPanel({ schoolId }: { schoolId: string }) {
  const { terms } = useAcademicOptions(schoolId)
  const [termId, setTermId] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const params = new URLSearchParams()
  params.set('page', String(page))
  params.set('pageSize', '20')
  if (termId) params.set('termId', termId)
  if (search.trim()) params.set('search', search.trim())

  const paymentsQuery = useQuery({
    queryKey: ['fee-payments-admin', schoolId, page, termId, search.trim()],
    queryFn: () =>
      apiFetch<FeePaymentsListResponse>(
        `/schools/${schoolId}/fees/payments?${params.toString()}`,
      ),
  })

  const receiptQuery = useQuery({
    queryKey: ['fee-payment-receipt-admin', schoolId, selectedPaymentId],
    queryFn: () =>
      apiFetch<PaymentReceipt>(
        `/schools/${schoolId}/fees/payments/${selectedPaymentId}/receipt`,
      ),
    enabled: Boolean(schoolId && selectedPaymentId),
  })

  async function handleExport() {
    setExportError(null)
    setExporting(true)
    try {
      await apiDownload(`/schools/${schoolId}/fees/payments/export`, 'fees-payments.xlsx')
    } catch (err) {
      setExportError(
        err instanceof ApiError ? err.message : 'Could not export payments. Please try again.',
      )
    } finally {
      setExporting(false)
    }
  }

  const payments = paymentsQuery.data?.payments ?? []
  const pagination = paymentsQuery.data?.pagination

  return (
    <div className="flex flex-col gap-md">
      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-start justify-between gap-sm">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Remita fee payments</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Confirmed payments settled against school-owned Remita RRRs, with printable receipts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting}
            className={secondaryButtonClass}
          >
            {exporting ? 'Exporting…' : 'Export Excel'}
          </button>
        </div>
        {exportError && (
          <div className="mt-md">
            <Alert>{exportError}</Alert>
          </div>
        )}
        <div className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-2">
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Filter by term</span>
            <select
              value={termId}
              onChange={(event) => {
                setTermId(event.target.value)
                setPage(1)
              }}
              className={inputClass}
            >
              <option value="">All terms</option>
              {terms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Search</span>
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              placeholder="Receipt, RRR, admission no. or student"
              className={inputClass}
            />
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        {paymentsQuery.isPending && (
          <p className="font-body text-body-sm text-on-surface-variant">Loading payments…</p>
        )}
        {paymentsQuery.isError && <Alert>We couldn&apos;t load payments.</Alert>}
        {!paymentsQuery.isPending && !paymentsQuery.isError && payments.length === 0 && (
          <p className="font-body text-body-sm text-on-surface-variant">
            No fee payments match these filters yet.
          </p>
        )}
        {payments.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/60 font-label text-label-sm uppercase text-on-surface-variant">
                  <th className="py-sm pr-sm">Receipt</th>
                  <th className="py-sm pr-sm">Student</th>
                  <th className="py-sm pr-sm">Term</th>
                  <th className="py-sm pr-sm">Class</th>
                  <th className="py-sm pr-sm">RRR</th>
                  <th className="py-sm pr-sm">Amount</th>
                  <th className="py-sm pr-sm">Paid</th>
                  <th className="py-sm text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id} className="border-b border-outline-variant/40 last:border-b-0">
                    <td className="py-sm pr-sm font-mono text-mono-sm text-on-surface">
                      {payment.receiptNo}
                    </td>
                    <td className="py-sm pr-sm">
                      <p className="font-label text-label-md text-on-surface">
                        {payment.student.fullName}
                      </p>
                      <p className="font-body text-body-sm text-on-surface-variant">
                        {payment.student.admissionNo}
                      </p>
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                      {payment.term.sessionName} — {payment.term.name}
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                      {payment.classLabel}
                    </td>
                    <td className="py-sm pr-sm font-mono text-mono-sm text-on-surface-variant">
                      {payment.rrr}
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface">
                      {formatNaira(payment.amount)}
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                      {formatDateOnly(payment.paidAt)}
                    </td>
                    <td className="py-sm text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedPaymentId(payment.id)}
                        className={smallButtonClass + ' bg-surface-container-high text-on-surface'}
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
        {pagination && pagination.total > 0 && (
          <div className="mt-md flex flex-wrap items-center justify-between gap-sm">
            <p className="font-body text-body-sm text-on-surface-variant">
              Page {pagination.page} of {pagination.totalPages} · {pagination.total} payment
              {pagination.total === 1 ? '' : 's'}
            </p>
            <div className="flex gap-sm">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className={secondaryButtonClass}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((current) => current + 1)}
                className={secondaryButtonClass}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {receiptQuery.isPending && selectedPaymentId && (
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
        <ReceiptView receipt={receiptQuery.data} onClose={() => setSelectedPaymentId(null)} />
      )}
    </div>
  )
}
