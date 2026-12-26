import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Alert } from '../../components/ui/Alert'
import { apiFetch } from '../../lib/api'
import {
  ADMISSION_STATUS_LABELS,
  type AdmissionClassArm,
  type AdmissionsListResponse,
  type AdmissionStatus,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { formatDateOnly, smallButtonClass } from './students/styles'
import { ApplicationDetail, statusBadgeClass } from './admissions/ApplicationDetail'

type StatusFilter = 'ALL' | AdmissionStatus

const FILTERS: StatusFilter[] = [
  'ALL',
  'NEW',
  'UNDER_REVIEW',
  'ACCEPTED',
  'REJECTED',
  'WAITLISTED',
]

export function AdmissionsPage() {
  const { activeSchool } = useAuth()
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const schoolId = activeSchool?.id ?? ''
  const base = `/schools/${schoolId}/admissions`

  const params = new URLSearchParams()
  if (statusFilter !== 'ALL') params.set('status', statusFilter)
  if (appliedSearch) params.set('search', appliedSearch)
  const queryString = params.toString()

  const listQuery = useQuery<AdmissionsListResponse>({
    queryKey: ['admissions', schoolId, statusFilter, appliedSearch],
    queryFn: () => apiFetch(`${base}${queryString ? `?${queryString}` : ''}`),
    enabled: Boolean(schoolId),
  })

  const classesQuery = useQuery<{ classes: AdmissionClassArm[] }>({
    queryKey: ['academic', 'classes', schoolId],
    queryFn: () => apiFetch(`/schools/${schoolId}/academic/classes`),
    enabled: Boolean(schoolId),
  })

  if (!activeSchool) return null

  const totals = listQuery.data?.totals
  const applications = listQuery.data?.applications ?? []
  const classes = (classesQuery.data?.classes ?? []).map((arm) => ({
    ...arm,
    label: arm.label || (arm.arm ? `${arm.level} ${arm.arm}` : arm.level),
  }))

  function countFor(filter: StatusFilter): number {
    if (!totals) return 0
    return filter === 'ALL' ? totals.all : totals[filter]
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAppliedSearch(searchInput.trim())
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Modules</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Admissions
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Review applications from your school website, move them through the pipeline and convert
          accepted applicants into students.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Filter applications by status"
        className="flex flex-wrap gap-xs rounded-2xl border border-outline-variant/70 bg-surface p-sm shadow-sm shadow-primary/5"
      >
        {FILTERS.map((filter) => {
          const selected = statusFilter === filter
          return (
            <button
              key={filter}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setStatusFilter(filter)}
              className={`inline-flex items-center gap-xs rounded-full px-md py-sm font-label text-label-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                selected
                  ? 'bg-primary text-on-primary shadow-md shadow-primary/15'
                  : 'text-on-surface hover:bg-surface-container-low'
              }`}
            >
              <span>{filter === 'ALL' ? 'All' : ADMISSION_STATUS_LABELS[filter]}</span>
              <span
                className={`rounded-full px-xs font-mono text-[11px] ${
                  selected ? 'bg-on-primary/15' : 'bg-surface-container'
                }`}
              >
                {countFor(filter)}
              </span>
            </button>
          )
        })}
      </div>

      <form
        onSubmit={handleSearch}
        className="flex flex-wrap items-end gap-sm rounded-2xl border border-outline-variant/70 bg-surface p-md shadow-sm shadow-primary/5"
      >
        <label className="flex min-w-[220px] flex-1 flex-col gap-xs">
          <span className="font-label text-label-sm text-on-surface-variant">
            Search applicants
          </span>
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Name, email, phone or guardian"
            className="h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </label>
        <button type="submit" className={smallButtonClass + ' border border-outline-variant bg-surface-container-low text-on-surface'}>
          Search
        </button>
        {appliedSearch && (
          <button
            type="button"
            onClick={() => {
              setSearchInput('')
              setAppliedSearch('')
            }}
            className={smallButtonClass + ' text-primary hover:underline'}
          >
            Clear search
          </button>
        )}
      </form>

      {listQuery.isError && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>We couldn&apos;t load admissions applications.</span>
            <button
              type="button"
              onClick={() => void listQuery.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      )}

      {selectedId && (
        <ApplicationDetail
          key={selectedId}
          schoolId={schoolId}
          applicationId={selectedId}
          classes={classes}
          onClose={() => setSelectedId(null)}
        />
      )}

      <section className="overflow-hidden rounded-2xl border border-outline-variant/70 bg-surface shadow-sm shadow-primary/5">
        <div className="flex items-center justify-between gap-sm border-b border-outline-variant/60 px-lg py-md">
          <h2 className="font-title text-title-md text-on-surface">
            {applications.length} {applications.length === 1 ? 'application' : 'applications'}
          </h2>
          {listQuery.data?.pagination && (
            <span className="font-body text-body-sm text-on-surface-variant">
              Page {listQuery.data.pagination.page} of {listQuery.data.pagination.totalPages}
            </span>
          )}
        </div>

        {listQuery.isPending ? (
          <p className="p-lg font-body text-body-md text-on-surface-variant">
            Loading applications…
          </p>
        ) : applications.length === 0 ? (
          <p className="p-lg font-body text-body-md text-on-surface-variant">
            No applications match this filter. Enable the admissions form on your school website to
            receive new applications.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/60 bg-surface-container-low/70 font-label text-label-sm uppercase text-on-surface-variant">
                  <th className="px-lg py-sm">Applicant</th>
                  <th className="px-lg py-sm">Guardian</th>
                  <th className="px-lg py-sm">Class</th>
                  <th className="px-lg py-sm">Status</th>
                  <th className="px-lg py-sm">Submitted</th>
                  <th className="px-lg py-sm text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {applications.map((application) => (
                  <tr
                    key={application.id}
                    className="border-b border-outline-variant/40 last:border-b-0 hover:bg-surface-container-low/40"
                  >
                    <td className="px-lg py-md">
                      <p className="font-label text-label-md text-on-surface">
                        {application.applicantName}
                      </p>
                      <p className="font-body text-body-sm text-on-surface-variant">
                        {application.applicantEmail || application.applicantPhone || '—'}
                      </p>
                    </td>
                    <td className="px-lg py-md font-body text-body-sm text-on-surface-variant">
                      {application.guardianName || '—'}
                      {application.guardianPhone && (
                        <span className="block">{application.guardianPhone}</span>
                      )}
                    </td>
                    <td className="px-lg py-md font-body text-body-sm text-on-surface-variant">
                      {application.classApplied?.label ?? '—'}
                    </td>
                    <td className="px-lg py-md">
                      <span
                        className={`inline-block rounded-full px-sm py-[2px] font-label text-label-sm ${statusBadgeClass(application.status)}`}
                      >
                        {ADMISSION_STATUS_LABELS[application.status]}
                      </span>
                    </td>
                    <td className="px-lg py-md font-body text-body-sm text-on-surface-variant">
                      {formatDateOnly(application.createdAt)}
                    </td>
                    <td className="px-lg py-md text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedId(application.id)}
                        className={`${smallButtonClass} border border-outline-variant text-primary hover:bg-surface-container-low`}
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
