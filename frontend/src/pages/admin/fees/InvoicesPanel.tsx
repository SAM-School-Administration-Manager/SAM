import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch, apiFetchBlob, saveBlob } from '../../../lib/api'
import { formatDateOnly } from '../../../lib/dates'
import { formatNaira } from '../../../lib/money'
import type { Invoice, InvoiceListResponse } from '../../../lib/types'
import {
  inputClass,
  secondaryButtonClass,
  smallButtonClass,
} from '../academics/styles'
import { InvoiceDetailPanel } from './InvoiceDetailPanel'
import { useAcademicOptions } from './useAcademicOptions'

const statusStyles: Record<Invoice['status'], string> = {
  UNPAID: 'bg-error/10 text-error',
  PARTIAL: 'bg-accent/15 text-on-surface',
  PAID: 'bg-success/10 text-success',
}

export function InvoicesPanel({ schoolId }: { schoolId: string }) {
  const { terms, classes } = useAcademicOptions(schoolId)
  const [termId, setTermId] = useState('')
  const [classArmId, setClassArmId] = useState('')
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  function filterParams(includePaging: boolean): URLSearchParams {
    const params = new URLSearchParams()
    if (includePaging) {
      params.set('page', String(page))
      params.set('pageSize', '10')
    }
    if (termId) params.set('termId', termId)
    if (classArmId) params.set('classArmId', classArmId)
    if (status) params.set('status', status)
    if (search.trim()) params.set('search', search.trim())
    return params
  }

  const invoicesQuery = useQuery({
    queryKey: ['fees-invoices', schoolId, page, termId, classArmId, status, search.trim()],
    queryFn: () =>
      apiFetch<InvoiceListResponse>(
        `/schools/${schoolId}/fees/invoices?${filterParams(true).toString()}`,
      ),
  })

  async function handleExport() {
    setExportError(null)
    setExporting(true)
    try {
      const query = filterParams(false).toString()
      const download = await apiFetchBlob(
        `/schools/${schoolId}/fees/invoices/export${query ? `?${query}` : ''}`,
      )
      saveBlob(download, 'fees-invoices.xlsx')
    } catch (err) {
      setExportError(
        err instanceof ApiError ? err.message : 'Could not export invoices. Please try again.',
      )
    } finally {
      setExporting(false)
    }
  }

  const invoices = invoicesQuery.data?.invoices ?? []
  const pagination = invoicesQuery.data?.pagination

  return (
    <div className="flex flex-col gap-md">
      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-start justify-between gap-sm">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Invoices</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Filter invoices, inspect fee lines, record offline payments and print receipts.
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

        <div className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-2 lg:grid-cols-4">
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
            <span className="font-label text-label-md text-on-surface">Filter by class</span>
            <select
              value={classArmId}
              onChange={(event) => {
                setClassArmId(event.target.value)
                setPage(1)
              }}
              className={inputClass}
            >
              <option value="">All classes</option>
              {classes.map((classArm) => (
                <option key={classArm.id} value={classArm.id}>
                  {classArm.level} {classArm.arm}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Filter by status</span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value)
                setPage(1)
              }}
              className={inputClass}
            >
              <option value="">All statuses</option>
              <option value="UNPAID">Unpaid</option>
              <option value="PARTIAL">Partial</option>
              <option value="PAID">Paid</option>
            </select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Search students</span>
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              placeholder="Name or admission no."
              className={inputClass}
            />
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        {invoicesQuery.isPending && (
          <p className="font-body text-body-sm text-on-surface-variant">Loading invoices…</p>
        )}
        {invoicesQuery.isError && (
          <Alert>
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <span>We couldn&apos;t load invoices.</span>
              <button
                type="button"
                onClick={() => void invoicesQuery.refetch()}
                className="font-label text-label-md underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </Alert>
        )}
        {!invoicesQuery.isPending && !invoicesQuery.isError && invoices.length === 0 && (
          <p className="font-body text-body-sm text-on-surface-variant">
            No invoices match these filters yet.
          </p>
        )}
        {invoices.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                  <th className="py-sm pr-sm">Student</th>
                  <th className="py-sm pr-sm">Term</th>
                  <th className="py-sm pr-sm">Total</th>
                  <th className="py-sm pr-sm">Paid</th>
                  <th className="py-sm pr-sm">Balance</th>
                  <th className="py-sm pr-sm">Status</th>
                  <th className="py-sm pr-sm">Due</th>
                  <th className="py-sm text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id} className="border-b border-outline-variant/40">
                    <td className="py-sm pr-sm">
                      <p className="font-label text-label-md text-on-surface">
                        {invoice.student.fullName}
                      </p>
                      <p className="font-body text-body-sm text-on-surface-variant">
                        {invoice.student.admissionNo}
                        {invoice.student.classLabel ? ` · ${invoice.student.classLabel}` : ''}
                      </p>
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                      {invoice.term.sessionName} — {invoice.term.name}
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface">
                      {formatNaira(invoice.total)}
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface">
                      {formatNaira(invoice.paid)}
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface">
                      {formatNaira(invoice.balance)}
                    </td>
                    <td className="py-sm pr-sm">
                      <span
                        className={`rounded-full px-sm py-[2px] font-label text-label-sm ${statusStyles[invoice.status]}`}
                      >
                        {invoice.status}
                      </span>
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                      {formatDateOnly(invoice.dueDate)}
                    </td>
                    <td className="py-sm text-right">
                      <button
                        type="button"
                        aria-label={`View invoice for ${invoice.student.fullName}`}
                        onClick={() => setSelectedInvoiceId(invoice.id)}
                        className={`${smallButtonClass} bg-surface-container-high text-on-surface hover:bg-surface-container-high/80`}
                      >
                        View details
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
              Page {pagination.page} of {pagination.totalPages} · {pagination.total} invoice
              {pagination.total === 1 ? '' : 's'}
            </p>
            <div className="flex gap-sm">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className={smallButtonClass}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((current) => current + 1)}
                className={smallButtonClass}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {selectedInvoiceId && (
        <InvoiceDetailPanel
          schoolId={schoolId}
          invoiceId={selectedInvoiceId}
          onClose={() => setSelectedInvoiceId(null)}
        />
      )}
    </div>
  )
}
