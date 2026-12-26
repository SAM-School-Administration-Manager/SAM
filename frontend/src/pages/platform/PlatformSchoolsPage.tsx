import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { TextField } from '../../components/ui/TextField'
import { useToast } from '../../components/ui/Toast'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import { SUBSCRIPTION_STATUS_LABELS } from '../admin/billing/utils'
import type {
  PlatformCreateSchoolInput,
  PlatformCreateSchoolResponse,
  PlatformSchoolSummary,
  PlatformSchoolsResponse,
  PublicPlansResponse,
  SubscriptionStatus,
} from '../../lib/types'
import {
  PaginationControls,
  PlatformDialog,
  PlatformStatusBadge,
  platformButtonClass,
  platformCardClass,
  platformDangerButtonClass,
  platformInputClass,
  platformSecondaryButtonClass,
} from './shared'

type StatusFilter = 'ALL' | 'ACTIVE' | 'SUSPENDED'

const PAGE_SIZE = 10

function subscriptionLabel(school: PlatformSchoolSummary): string {
  const status = school.effectiveSubscriptionStatus ?? school.subscriptionStatus
  if (!status) return 'No subscription'
  return SUBSCRIPTION_STATUS_LABELS[status as SubscriptionStatus] ?? status
}

const initialForm = {
  name: '',
  slug: '',
  adminName: '',
  adminEmail: '',
  adminPassword: '',
  planCode: '',
}

export function PlatformSchoolsPage() {
  const queryClient = useQueryClient()
  const toast = useToast()

  const [searchInput, setSearchInput] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [page, setPage] = useState(1)
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState(initialForm)
  const [created, setCreated] = useState<PlatformCreateSchoolResponse | null>(null)
  const [suspendTarget, setSuspendTarget] = useState<PlatformSchoolSummary | null>(null)
  const [suspendReason, setSuspendReason] = useState('')
  const [suspendError, setSuspendError] = useState<string | null>(null)

  const search = searchInput.trim()

  const schoolsQuery = useQuery({
    queryKey: ['platform-schools', search, statusFilter, page],
    queryFn: () => {
      const params = new URLSearchParams()
      if (search) params.set('search', search)
      if (statusFilter !== 'ALL') params.set('status', statusFilter)
      params.set('page', String(page))
      params.set('pageSize', String(PAGE_SIZE))
      return apiFetch<PlatformSchoolsResponse>(`/platform/schools?${params.toString()}`)
    },
  })

  const plansQuery = useQuery({
    queryKey: ['public-plans'],
    queryFn: () => apiFetch<PublicPlansResponse>('/public/plans', { auth: false }),
    enabled: showCreate,
  })

  const createMutation = useMutation({
    mutationFn: (input: PlatformCreateSchoolInput) =>
      apiFetch<PlatformCreateSchoolResponse>('/platform/schools', {
        method: 'POST',
        body: input,
      }),
    onSuccess: (data) => {
      setCreated(data)
      setForm(initialForm)
      setShowCreate(false)
      setPage(1)
      toast.success(`School “${data.school.name}” created.`)
      void queryClient.invalidateQueries({ queryKey: ['platform-schools'] })
    },
  })

  const suspendMutation = useMutation({
    mutationFn: ({ schoolId, reason }: { schoolId: string; reason: string }) =>
      apiFetch<{ school: PlatformSchoolSummary }>(`/platform/schools/${schoolId}/suspend`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: () => {
      setSuspendTarget(null)
      setSuspendReason('')
      setSuspendError(null)
      toast.success('School suspended.')
      void queryClient.invalidateQueries({ queryKey: ['platform-schools'] })
      void queryClient.invalidateQueries({ queryKey: ['platform-school'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not suspend school.')
    },
  })

  const activateMutation = useMutation({
    mutationFn: (schoolId: string) =>
      apiFetch<{ school: PlatformSchoolSummary }>(`/platform/schools/${schoolId}/activate`, {
        method: 'POST',
        body: {},
      }),
    onSuccess: () => {
      toast.success('School activated.')
      void queryClient.invalidateQueries({ queryKey: ['platform-schools'] })
      void queryClient.invalidateQueries({ queryKey: ['platform-school'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not activate school.')
    },
  })

  const fieldErrors = fieldErrorsFrom(createMutation.error)
  const schools = schoolsQuery.data?.schools ?? []

  function openSuspend(school: PlatformSchoolSummary) {
    setSuspendError(null)
    setSuspendReason('')
    setSuspendTarget(school)
  }

  function handleConfirmSuspend() {
    if (!suspendTarget) return
    const reason = suspendReason.trim()
    if (!reason) {
      setSuspendError('A reason is required to suspend a school.')
      return
    }
    setSuspendError(null)
    suspendMutation.mutate({ schoolId: suspendTarget.id, reason })
  }

  async function copyPassword(password: string) {
    if (!navigator.clipboard?.writeText) {
      toast.error('Clipboard is not available in this browser.')
      return
    }
    try {
      await navigator.clipboard.writeText(password)
      toast.success('Temporary password copied.')
    } catch {
      toast.error('Could not copy the password. Copy it manually.')
    }
  }

  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-start justify-between gap-md">
        <div>
          <p className="font-label text-label-sm uppercase text-accent">Platform console</p>
          <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
            Schools
          </h1>
          <p className="mt-xs font-body text-body-md text-on-surface-variant">
            Browse tenant schools, manage access and manually onboard new schools.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowCreate((open) => !open)
            createMutation.reset()
          }}
          className={showCreate ? platformSecondaryButtonClass : platformButtonClass}
        >
          {showCreate ? 'Cancel' : 'Add school'}
        </button>
      </div>

      {created && (
        <section
          aria-labelledby="created-school-heading"
          className="rounded-2xl border border-success/30 bg-success/5 p-lg"
        >
          <div className="flex flex-wrap items-start justify-between gap-sm">
            <div>
              <p className="font-label text-label-sm uppercase text-success">School created</p>
              <h2
                id="created-school-heading"
                className="mt-xs font-title text-title-lg text-on-surface"
              >
                {created.school.name}
              </h2>
              <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                Slug: <span className="font-mono">{created.school.slug}</span> · Admin:{' '}
                {created.admin.name} ({created.admin.email})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreated(null)}
              className={platformSecondaryButtonClass}
            >
              Dismiss
            </button>
          </div>
          {created.initialPassword && (
            <div className="mt-md rounded-xl border border-outline-variant/70 bg-surface p-md">
              <p className="font-label text-label-sm uppercase text-on-surface-variant">
                Temporary password
              </p>
              <div className="mt-xs flex flex-wrap items-center gap-sm">
                <code className="rounded-lg bg-surface-container-low px-sm py-xs font-mono text-mono-sm text-on-surface">
                  {created.initialPassword}
                </code>
                <button
                  type="button"
                  onClick={() => void copyPassword(created.initialPassword!)}
                  className={platformSecondaryButtonClass}
                >
                  Copy password
                </button>
              </div>
              <p className="mt-sm font-body text-body-sm text-on-surface-variant">
                This password is shown only once. Copy it now and share it securely with the school
                admin — they will be asked to change it at first login.
              </p>
            </div>
          )}
        </section>
      )}

      {showCreate && (
        <section aria-labelledby="add-school-heading" className={platformCardClass}>
          <h2 id="add-school-heading" className="font-title text-title-lg text-on-surface">
            Add school
          </h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Create a school workspace and its first admin account. Leave the password blank to
            generate one.
          </p>
          <form
            noValidate
            className="mt-lg flex flex-col gap-md"
            onSubmit={(event) => {
              event.preventDefault()
              const input: PlatformCreateSchoolInput = {
                name: form.name.trim(),
                adminName: form.adminName.trim(),
                adminEmail: form.adminEmail.trim(),
              }
              if (form.slug.trim()) input.slug = form.slug.trim()
              if (form.adminPassword.trim()) input.adminPassword = form.adminPassword
              if (form.planCode) input.planCode = form.planCode
              createMutation.mutate(input)
            }}
          >
            {createMutation.isError && (
              <Alert>
                {createMutation.error instanceof ApiError
                  ? createMutation.error.message
                  : 'Could not create the school. Try again.'}
              </Alert>
            )}
            <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
              <TextField
                id="create-school-name"
                label="School name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                error={fieldErrors.name}
              />
              <TextField
                id="create-school-slug"
                label="School slug (optional)"
                value={form.slug}
                onChange={(event) => setForm({ ...form, slug: event.target.value })}
                hint="Generated from the school name when blank."
                error={fieldErrors.slug}
              />
              <TextField
                id="create-admin-name"
                label="Admin name"
                value={form.adminName}
                onChange={(event) => setForm({ ...form, adminName: event.target.value })}
                error={fieldErrors.adminName}
              />
              <TextField
                id="create-admin-email"
                label="Admin email"
                type="email"
                value={form.adminEmail}
                onChange={(event) => setForm({ ...form, adminEmail: event.target.value })}
                error={fieldErrors.adminEmail}
              />
              <div className="flex flex-col gap-xs">
                <label htmlFor="create-admin-password" className="font-label text-label-md text-on-surface">
                  Admin password (optional)
                </label>
                <input
                  id="create-admin-password"
                  type="password"
                  autoComplete="new-password"
                  value={form.adminPassword}
                  onChange={(event) => setForm({ ...form, adminPassword: event.target.value })}
                  placeholder="Leave blank to generate"
                  className={platformInputClass}
                />
                {fieldErrors.adminPassword && (
                  <p className="font-body text-body-sm text-error">{fieldErrors.adminPassword}</p>
                )}
              </div>
              <div className="flex flex-col gap-xs">
                <label htmlFor="create-plan" className="font-label text-label-md text-on-surface">
                  Plan
                </label>
                <select
                  id="create-plan"
                  value={form.planCode}
                  onChange={(event) => setForm({ ...form, planCode: event.target.value })}
                  className={platformInputClass}
                >
                  <option value="">Default trial (no plan)</option>
                  {(plansQuery.data?.plans ?? [])
                    .slice()
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map((plan) => (
                      <option key={plan.code} value={plan.code}>
                        {plan.name} ({plan.code})
                      </option>
                    ))}
                </select>
                {plansQuery.isError && (
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Could not load plans; the school will start on the default trial.
                  </p>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-sm">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className={platformSecondaryButtonClass}
              >
                Close
              </button>
              <button
                type="submit"
                disabled={createMutation.isPending}
                className={platformButtonClass}
              >
                {createMutation.isPending ? 'Creating…' : 'Create school'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className={platformCardClass}>
        <div className="flex flex-wrap items-end justify-between gap-md">
          <div className="grid w-full max-w-xl grid-cols-1 gap-sm sm:grid-cols-[minmax(0,1fr)_12rem]">
            <div className="flex flex-col gap-xs">
              <label htmlFor="school-search" className="font-label text-label-md text-on-surface">
                Search schools
              </label>
              <input
                id="school-search"
                type="search"
                value={searchInput}
                onChange={(event) => {
                  setSearchInput(event.target.value)
                  setPage(1)
                }}
                placeholder="Name, slug or admin email"
                className={platformInputClass}
              />
            </div>
            <div className="flex flex-col gap-xs">
              <label htmlFor="school-status-filter" className="font-label text-label-md text-on-surface">
                Status
              </label>
              <select
                id="school-status-filter"
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value as StatusFilter)
                  setPage(1)
                }}
                className={platformInputClass}
              >
                <option value="ALL">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </div>
          </div>
          <p className="font-body text-body-sm text-on-surface-variant">
            {schoolsQuery.data
              ? `${schoolsQuery.data.pagination.total} school${schoolsQuery.data.pagination.total === 1 ? '' : 's'}`
              : 'Loading schools…'}
          </p>
        </div>

        {schoolsQuery.isError && (
          <div className="mt-md">
            <Alert>
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <span>
                  {schoolsQuery.error instanceof ApiError
                    ? schoolsQuery.error.message
                    : 'We could not load schools.'}
                </span>
                <button
                  type="button"
                  onClick={() => void schoolsQuery.refetch()}
                  className="font-label text-label-md underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            </Alert>
          </div>
        )}

        <div className="mt-md overflow-x-auto">
          <table className="w-full min-w-[52rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                <th className="py-sm pr-md">School</th>
                <th className="py-sm pr-md">Status</th>
                <th className="py-sm pr-md">Plan &amp; billing</th>
                <th className="py-sm pr-md">Students</th>
                <th className="py-sm pr-md">Domains</th>
                <th className="py-sm pr-md">Created</th>
                <th className="py-sm text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {schoolsQuery.isPending && (
                <tr>
                  <td colSpan={7} className="py-lg text-center font-body text-body-sm text-on-surface-variant">
                    Loading schools…
                  </td>
                </tr>
              )}
              {!schoolsQuery.isPending && !schoolsQuery.isError && schools.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-lg text-center font-body text-body-sm text-on-surface-variant">
                    No schools found.
                  </td>
                </tr>
              )}
              {schools.map((school) => (
                <tr key={school.id} className="border-b border-outline-variant/40 align-top">
                  <td className="py-md pr-md">
                    <Link
                      to={`/platform/schools/${school.id}`}
                      className="font-label text-label-md text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {school.name}
                    </Link>
                    <p className="mt-[2px] font-mono text-mono-sm text-on-surface-variant">
                      {school.slug}
                    </p>
                    {school.adminEmails.length > 0 && (
                      <p className="mt-[2px] truncate font-body text-body-sm text-on-surface-variant">
                        {school.adminEmails.join(', ')}
                      </p>
                    )}
                  </td>
                  <td className="py-md pr-md">
                    <PlatformStatusBadge status={school.status} />
                  </td>
                  <td className="py-md pr-md">
                    <p className="font-label text-label-md text-on-surface">
                      {school.plan?.name ?? 'No plan'}
                    </p>
                    <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
                      {subscriptionLabel(school)}
                    </p>
                  </td>
                  <td className="py-md pr-md font-body text-body-md text-on-surface">
                    {school.activeStudents} /{' '}
                    {school.studentLimit === null ? 'Unlimited' : school.studentLimit}
                  </td>
                  <td className="py-md pr-md font-body text-body-md text-on-surface">
                    {school.domainCount}
                  </td>
                  <td className="py-md pr-md font-body text-body-sm text-on-surface-variant">
                    {formatDateOnly(school.createdAt)}
                  </td>
                  <td className="py-md">
                    <div className="flex flex-wrap items-center justify-end gap-xs">
                      <Link
                        to={`/platform/schools/${school.id}`}
                        className={platformSecondaryButtonClass}
                      >
                        View
                      </Link>
                      {school.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          onClick={() => openSuspend(school)}
                          className={platformDangerButtonClass}
                        >
                          Suspend
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => activateMutation.mutate(school.id)}
                          disabled={
                            activateMutation.isPending &&
                            activateMutation.variables === school.id
                          }
                          className={platformButtonClass}
                        >
                          {activateMutation.isPending &&
                          activateMutation.variables === school.id
                            ? 'Activating…'
                            : 'Activate'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {schoolsQuery.data && (
          <PaginationControls
            pagination={schoolsQuery.data.pagination}
            onPageChange={setPage}
          />
        )}
      </section>

      {suspendTarget && (
        <PlatformDialog title={`Suspend ${suspendTarget.name}`} onClose={() => setSuspendTarget(null)}>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              handleConfirmSuspend()
            }}
            className="flex flex-col gap-md"
          >
            <p className="font-body text-body-sm text-on-surface-variant">
              Suspending blocks access to the school workspace until it is reactivated. The action
              is recorded in the platform audit log.
            </p>
            {suspendError && <Alert>{suspendError}</Alert>}
            {suspendMutation.isError && (
              <Alert>
                {suspendMutation.error instanceof ApiError
                  ? suspendMutation.error.message
                  : 'Could not suspend school.'}
              </Alert>
            )}
            <div className="flex flex-col gap-xs">
              <label htmlFor="suspend-reason" className="font-label text-label-md text-on-surface">
                Reason for suspension
              </label>
              <textarea
                id="suspend-reason"
                rows={3}
                value={suspendReason}
                onChange={(event) => setSuspendReason(event.target.value)}
                placeholder="e.g. Repeated non-payment after grace period"
                className="w-full rounded-xl border border-outline-variant bg-surface px-md py-sm font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex justify-end gap-sm">
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className={platformSecondaryButtonClass}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={suspendMutation.isPending}
                className={platformDangerButtonClass}
              >
                {suspendMutation.isPending ? 'Suspending…' : 'Confirm suspend'}
              </button>
            </div>
          </form>
        </PlatformDialog>
      )}
    </div>
  )
}
