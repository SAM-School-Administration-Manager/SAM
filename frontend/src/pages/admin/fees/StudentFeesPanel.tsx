import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import { formatNaira } from '../../../lib/money'
import type {
  FeePaymentResult,
  FeeRrrRequestResponse,
  Student,
  StudentFeeListResponse,
} from '../../../lib/types'
import { inputClass, primaryButtonClass, smallButtonClass } from '../academics/styles'
import { useAcademicOptions } from './useAcademicOptions'

export function StudentFeesPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const { terms, isLoading } = useAcademicOptions(schoolId)
  const [studentId, setStudentId] = useState('')
  const [termId, setTermId] = useState('')
  const [filterTermId, setFilterTermId] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const studentsQuery = useQuery({
    queryKey: ['students', schoolId, 'fee-picker'],
    queryFn: () => apiFetch<{ students: Student[] }>(`/schools/${schoolId}/students`),
  })

  const params = new URLSearchParams()
  params.set('pageSize', '50')
  if (filterTermId) params.set('termId', filterTermId)
  if (filterStatus) params.set('status', filterStatus)
  if (search.trim()) params.set('search', search.trim())

  const feesQuery = useQuery({
    queryKey: ['student-fees-admin', schoolId, filterTermId, filterStatus, search.trim()],
    queryFn: () =>
      apiFetch<StudentFeeListResponse>(
        `/schools/${schoolId}/fees/student-fees?${params.toString()}`,
      ),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['student-fees-admin', schoolId] })
    void queryClient.invalidateQueries({ queryKey: ['fees-summary', schoolId] })
    void queryClient.invalidateQueries({ queryKey: ['fee-payments-admin', schoolId] })
  }

  const requestMutation = useMutation({
    mutationFn: () => {
      if (!studentId || !termId) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Select a student and a term.')
      }
      return apiFetch<FeeRrrRequestResponse>(
        `/schools/${schoolId}/fees/student-fees/${studentId}/terms/${termId}/rrr`,
        { method: 'POST' },
      )
    },
    onSuccess: (result) => {
      setError(null)
      setMessage(
        result.reused
          ? `Reused active RRR ${result.rrr.rrr} for ${result.termFee.student.fullName}.`
          : `Generated RRR ${result.rrr.rrr} for ${result.termFee.student.fullName} and queued email + SMS notifications.`,
      )
      invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not generate an RRR.')
    },
  })

  const actionMutation = useMutation({
    mutationFn: ({ action, rrrId }: { action: 'sync' | 'cancel' | 'replace' | 'mock-pay'; rrrId: string }) =>
      apiFetch<Record<string, unknown>>(`/schools/${schoolId}/fees/rrrs/${rrrId}/${action}`, {
        method: 'POST',
      }),
    onSuccess: (_data, variables) => {
      setError(null)
      setMessage(
        variables.action === 'mock-pay'
          ? 'Mock payment recorded and receipt generated.'
          : variables.action === 'cancel'
            ? 'RRR cancelled.'
            : variables.action === 'replace'
              ? 'RRR replaced with a new one.'
              : 'RRR status refreshed from Remita.',
      )
      invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not update the RRR.')
    },
  })

  const mockPayMutation = useMutation({
    mutationFn: (rrrId: string) =>
      apiFetch<FeePaymentResult>(`/schools/${schoolId}/fees/rrrs/${rrrId}/mock-pay`, {
        method: 'POST',
      }),
    onSuccess: (result) => {
      setError(null)
      setMessage(`Payment ${result.payment.receiptNo} recorded for ${formatNaira(result.payment.amount)}.`)
      invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not simulate the payment.')
    },
  })

  const students = studentsQuery.data?.students ?? []
  const studentFees = feesQuery.data?.studentFees ?? []
  const termOptions = useMemo(
    () => terms.filter((term) => term.feesEnabled),
    [terms],
  )

  return (
    <div className="flex flex-col gap-lg">
      {error && <Alert>{error}</Alert>}
      {message && !error && <Alert tone="success">{message}</Alert>}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Request a fee RRR</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          RRRs are generated lazily on request. One active RRR is reused per student and term until
          it is paid, cancelled or expired.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            setMessage(null)
            requestMutation.mutate()
          }}
          className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-3"
        >
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Student</span>
            <select
              value={studentId}
              onChange={(event) => setStudentId(event.target.value)}
              className={inputClass}
            >
              <option value="">Select student</option>
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.fullName} ({student.admissionNo})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Term</span>
            <select
              value={termId}
              onChange={(event) => setTermId(event.target.value)}
              className={inputClass}
              disabled={isLoading}
            >
              <option value="">Select term</option>
              {termOptions.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={requestMutation.isPending} className={primaryButtonClass}>
            {requestMutation.isPending ? 'Requesting…' : 'Generate RRR'}
          </button>
        </form>
        <p className="mt-sm font-body text-body-sm text-on-surface-variant">
          A published fee schedule must exist for the student&apos;s class arm in the selected
          session.
        </p>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Student term fees</h2>
        <div className="mt-md grid grid-cols-1 items-end gap-md sm:grid-cols-3">
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Term</span>
            <select
              value={filterTermId}
              onChange={(event) => setFilterTermId(event.target.value)}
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
            <span className="font-label text-label-sm text-on-surface-variant">Status</span>
            <select
              value={filterStatus}
              onChange={(event) => setFilterStatus(event.target.value)}
              className={inputClass}
            >
              <option value="">All statuses</option>
              <option value="UNPAID">Unpaid</option>
              <option value="PAID">Paid</option>
            </select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Search student</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name or admission no."
              className={inputClass}
            />
          </label>
        </div>

        {feesQuery.isPending && (
          <p className="mt-md font-body text-body-sm text-on-surface-variant">Loading student fees…</p>
        )}
        {feesQuery.isError && (
          <div className="mt-md">
            <Alert>We couldn&apos;t load student fees.</Alert>
          </div>
        )}
        {!feesQuery.isPending && !feesQuery.isError && studentFees.length === 0 && (
          <p className="mt-md font-body text-body-sm text-on-surface-variant">
            No student term fees match these filters. Request an RRR above to materialize one.
          </p>
        )}

        {studentFees.length > 0 && (
          <div className="mt-md overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/60 font-label text-label-sm uppercase text-on-surface-variant">
                  <th className="py-sm pr-sm">Student</th>
                  <th className="py-sm pr-sm">Term</th>
                  <th className="py-sm pr-sm">Class</th>
                  <th className="py-sm pr-sm">Amount</th>
                  <th className="py-sm pr-sm">Paid</th>
                  <th className="py-sm pr-sm">Outstanding</th>
                  <th className="py-sm pr-sm">RRR</th>
                  <th className="py-sm text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {studentFees.map((termFee) => {
                  const activeRrr = termFee.rrrs.find((rrr) => rrr.status === 'ACTIVE') ?? null
                  return (
                    <tr key={termFee.id} className="border-b border-outline-variant/40 align-top last:border-b-0">
                      <td className="py-sm pr-sm">
                        <p className="font-label text-label-md text-on-surface">
                          {termFee.student.fullName}
                        </p>
                        <p className="font-body text-body-sm text-on-surface-variant">
                          {termFee.student.admissionNo}
                        </p>
                      </td>
                      <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                        {termFee.term.sessionName} — {termFee.term.name}
                      </td>
                      <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                        {termFee.classLabel}
                      </td>
                      <td className="py-sm pr-sm font-body text-body-sm text-on-surface">
                        {formatNaira(termFee.amount)}
                      </td>
                      <td className="py-sm pr-sm font-body text-body-sm text-on-surface">
                        {formatNaira(termFee.paid)}
                      </td>
                      <td className="py-sm pr-sm font-body text-body-sm text-on-surface">
                        {formatNaira(termFee.outstanding)}
                      </td>
                      <td className="py-sm pr-sm">
                        {activeRrr ? (
                          <div className="flex flex-col gap-xs">
                            <span className="font-mono text-mono-sm text-on-surface">
                              {activeRrr.rrr}
                            </span>
                            <span className="font-body text-body-sm text-on-surface-variant">
                              {activeRrr.status} · {activeRrr.provider}
                            </span>
                            <a
                              href={activeRrr.slipPath}
                              target="_blank"
                              rel="noreferrer"
                              className="font-label text-label-sm text-primary underline underline-offset-2"
                            >
                              Open slip
                            </a>
                          </div>
                        ) : (
                          <span className="font-body text-body-sm text-on-surface-variant">No RRR yet</span>
                        )}
                      </td>
                      <td className="py-sm text-right">
                        <div className="flex flex-wrap justify-end gap-xs">
                          {termFee.status === 'UNPAID' && !activeRrr && (
                            <button
                              type="button"
                              disabled={requestMutation.isPending}
                              onClick={() => {
                                setStudentId(termFee.studentId)
                                setTermId(termFee.termId)
                                requestMutation.mutate()
                              }}
                              className={smallButtonClass + ' bg-primary text-on-primary'}
                            >
                              Generate RRR
                            </button>
                          )}
                          {activeRrr && termFee.status === 'UNPAID' && (
                            <>
                              <button
                                type="button"
                                disabled={actionMutation.isPending}
                                onClick={() =>
                                  actionMutation.mutate({ action: 'sync', rrrId: activeRrr.id })
                                }
                                className={smallButtonClass + ' border border-outline-variant text-on-surface'}
                              >
                                Sync
                              </button>
                              {activeRrr.provider === 'MOCK' && (
                                <button
                                  type="button"
                                  disabled={mockPayMutation.isPending}
                                  onClick={() => mockPayMutation.mutate(activeRrr.id)}
                                  className={smallButtonClass + ' bg-success/10 text-success'}
                                >
                                  Simulate payment
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={actionMutation.isPending}
                                onClick={() =>
                                  actionMutation.mutate({ action: 'replace', rrrId: activeRrr.id })
                                }
                                className={smallButtonClass + ' border border-outline-variant text-on-surface'}
                              >
                                Replace
                              </button>
                              <button
                                type="button"
                                disabled={actionMutation.isPending}
                                onClick={() => {
                                  if (window.confirm(`Cancel RRR ${activeRrr.rrr}?`)) {
                                    actionMutation.mutate({ action: 'cancel', rrrId: activeRrr.id })
                                  }
                                }}
                                className={smallButtonClass + ' border border-error/40 text-error'}
                              >
                                Cancel
                              </button>
                            </>
                          )}
                          {termFee.status === 'PAID' && termFee.payments[0] && (
                            <span className="font-mono text-mono-sm text-success">
                              {termFee.payments[0].receiptNo}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {feesQuery.data && feesQuery.data.pagination.total > studentFees.length && (
          <p className="mt-sm font-body text-body-sm text-on-surface-variant">
            Showing {studentFees.length} of {feesQuery.data.pagination.total} student term fees.
          </p>
        )}
      </section>
    </div>
  )
}
