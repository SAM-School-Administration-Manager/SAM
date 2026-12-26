import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import type { PlatformAuditLogsResponse } from '../../lib/types'
import {
  PaginationControls,
  formatDateTime,
  metadataSummary,
  platformButtonClass,
  platformCardClass,
  platformInputClass,
  platformSecondaryButtonClass,
} from './shared'

const PAGE_SIZE = 20

export function PlatformAuditLogsPage() {
  const [searchParams] = useSearchParams()
  const initialSchoolId = searchParams.get('schoolId') ?? ''

  const [schoolIdInput, setSchoolIdInput] = useState(initialSchoolId)
  const [actionInput, setActionInput] = useState('')
  const [filters, setFilters] = useState({ schoolId: initialSchoolId, action: '' })
  const [page, setPage] = useState(1)

  const logsQuery = useQuery({
    queryKey: ['platform-audit-logs', filters.schoolId, filters.action, page],
    queryFn: () => {
      const params = new URLSearchParams()
      if (filters.schoolId) params.set('schoolId', filters.schoolId)
      if (filters.action) params.set('action', filters.action)
      params.set('page', String(page))
      params.set('pageSize', String(PAGE_SIZE))
      return apiFetch<PlatformAuditLogsResponse>(`/platform/audit-logs?${params.toString()}`)
    },
  })

  function handleApply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFilters({ schoolId: schoolIdInput.trim(), action: actionInput.trim() })
    setPage(1)
  }

  function handleClear() {
    setSchoolIdInput('')
    setActionInput('')
    setFilters({ schoolId: '', action: '' })
    setPage(1)
  }

  const logs = logsQuery.data?.logs ?? []

  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Platform console</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Audit log
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Review platform and school actions for support, billing and security follow-up.
        </p>
      </div>

      <section className={platformCardClass}>
        <form onSubmit={handleApply} className="grid grid-cols-1 items-end gap-md sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <div className="flex flex-col gap-xs">
            <label htmlFor="audit-school-filter" className="font-label text-label-md text-on-surface">
              School ID
            </label>
            <input
              id="audit-school-filter"
              value={schoolIdInput}
              onChange={(event) => setSchoolIdInput(event.target.value)}
              placeholder="Filter by school id"
              className={platformInputClass}
            />
          </div>
          <div className="flex flex-col gap-xs">
            <label htmlFor="audit-action-filter" className="font-label text-label-md text-on-surface">
              Action
            </label>
            <input
              id="audit-action-filter"
              value={actionInput}
              onChange={(event) => setActionInput(event.target.value)}
              placeholder="e.g. SCHOOL_SUSPENDED"
              className={platformInputClass}
            />
          </div>
          <div className="flex flex-wrap items-center gap-sm">
            <button type="submit" className={platformButtonClass}>
              Apply filters
            </button>
            <button type="button" onClick={handleClear} className={platformSecondaryButtonClass}>
              Clear
            </button>
          </div>
        </form>
      </section>

      <section className={platformCardClass}>
        {logsQuery.isError && (
          <div className="mb-md">
            <Alert>
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <span>
                  {logsQuery.error instanceof ApiError
                    ? logsQuery.error.message
                    : 'We could not load the audit log.'}
                </span>
                <button
                  type="button"
                  onClick={() => void logsQuery.refetch()}
                  className="font-label text-label-md underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            </Alert>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                <th className="py-sm pr-md">Time</th>
                <th className="py-sm pr-md">Actor</th>
                <th className="py-sm pr-md">School</th>
                <th className="py-sm pr-md">Action</th>
                <th className="py-sm pr-md">Target</th>
                <th className="py-sm">Metadata</th>
              </tr>
            </thead>
            <tbody>
              {logsQuery.isPending && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-lg text-center font-body text-body-sm text-on-surface-variant"
                  >
                    Loading audit logs…
                  </td>
                </tr>
              )}
              {!logsQuery.isPending && !logsQuery.isError && logs.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-lg text-center font-body text-body-sm text-on-surface-variant"
                  >
                    No audit log entries found.
                  </td>
                </tr>
              )}
              {logs.map((entry) => {
                const summary = metadataSummary(entry.metadata)
                const target =
                  entry.targetType || entry.targetId
                    ? [entry.targetType, entry.targetId].filter(Boolean).join(' · ')
                    : '—'
                return (
                  <tr key={entry.id} className="border-b border-outline-variant/40 align-top">
                    <td className="py-md pr-md whitespace-nowrap font-body text-body-sm text-on-surface-variant">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td className="py-md pr-md">
                      {entry.actor ? (
                        <>
                          <p className="font-label text-label-md text-on-surface">
                            {entry.actor.name}
                          </p>
                          <p className="font-body text-body-sm text-on-surface-variant">
                            {entry.actor.email ?? '—'}
                          </p>
                        </>
                      ) : (
                        <span className="font-body text-body-sm text-on-surface-variant">System</span>
                      )}
                    </td>
                    <td className="py-md pr-md">
                      {entry.school ? (
                        <>
                          <p className="font-label text-label-md text-on-surface">
                            {entry.school.name}
                          </p>
                          <p className="font-mono text-mono-sm text-on-surface-variant">
                            {entry.school.slug}
                          </p>
                        </>
                      ) : (
                        <span className="font-body text-body-sm text-on-surface-variant">—</span>
                      )}
                    </td>
                    <td className="py-md pr-md font-mono text-mono-sm text-on-surface">
                      {entry.action}
                    </td>
                    <td className="py-md pr-md font-body text-body-sm text-on-surface-variant">
                      {target}
                    </td>
                    <td className="py-md max-w-[18rem]">
                      <code
                        title={summary}
                        className="block truncate rounded bg-surface-container-low px-xs py-[2px] font-mono text-mono-sm text-on-surface-variant"
                      >
                        {summary}
                      </code>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {logsQuery.data && (
          <PaginationControls pagination={logsQuery.data.pagination} onPageChange={setPage} />
        )}
      </section>
    </div>
  )
}
