import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { useToast } from '../../components/ui/Toast'
import { ApiError, apiFetch } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import {
  SUBSCRIPTION_STATUS_LABELS,
  SUBSCRIPTION_STATUS_TONES,
} from '../admin/billing/utils'
import type {
  BillingSubscription,
  PlatformSchoolDetailResponse,
  PlatformSubscriptionResponse,
  SchoolModules,
  SubscriptionStatus,
} from '../../lib/types'
import {
  DEFAULT_MODULES,
  ModuleCheckboxes,
  PlatformDialog,
  PlatformStatusBadge,
  formatDateTime,
  metadataSummary,
  platformButtonClass,
  platformCardClass,
  platformDangerButtonClass,
  platformInputClass,
  platformSecondaryButtonClass,
} from './shared'

function replaceSubscription(
  current: PlatformSchoolDetailResponse | undefined,
  subscription: BillingSubscription | null,
): PlatformSchoolDetailResponse | undefined {
  if (!current) return current
  return { ...current, subscription }
}

export function PlatformSchoolDetailPage() {
  const { schoolId = '' } = useParams()
  const queryClient = useQueryClient()
  const toast = useToast()

  const [modules, setModules] = useState<SchoolModules>(DEFAULT_MODULES)
  const [showSuspend, setShowSuspend] = useState(false)
  const [suspendReason, setSuspendReason] = useState('')
  const [suspendError, setSuspendError] = useState<string | null>(null)
  const [extendDays, setExtendDays] = useState('14')
  const [compMonths, setCompMonths] = useState('1')
  const [discountPercent, setDiscountPercent] = useState('')
  const [customPricePerTerm, setCustomPricePerTerm] = useState('')
  const [pricingNotes, setPricingNotes] = useState('')

  const detailQuery = useQuery({
    queryKey: ['platform-school', schoolId],
    queryFn: () => apiFetch<PlatformSchoolDetailResponse>(`/platform/schools/${schoolId}`),
    enabled: Boolean(schoolId),
  })

  const detail = detailQuery.data

  useEffect(() => {
    if (!detail) return
    setModules(detail.school.modules)
    const subscription = detail.subscription
    setDiscountPercent(
      subscription && subscription.discountPercent > 0 ? String(subscription.discountPercent) : '',
    )
    setCustomPricePerTerm(
      subscription && subscription.customPricePerTerm !== null
        ? String(subscription.customPricePerTerm)
        : '',
    )
    setPricingNotes(subscription?.notes ?? '')
  }, [detail])

  function applyUpdatedSubscription(response: PlatformSubscriptionResponse) {
    queryClient.setQueryData<PlatformSchoolDetailResponse>(
      ['platform-school', schoolId],
      (current) => replaceSubscription(current, response.subscription),
    )
  }

  const modulesMutation = useMutation({
    mutationFn: (nextModules: SchoolModules) =>
      apiFetch<{ modules: SchoolModules }>(`/platform/schools/${schoolId}/modules`, {
        method: 'PATCH',
        body: { modules: nextModules },
      }),
    onSuccess: (response) => {
      setModules(response.modules)
      queryClient.setQueryData<PlatformSchoolDetailResponse>(
        ['platform-school', schoolId],
        (current) =>
          current
            ? { ...current, school: { ...current.school, modules: response.modules } }
            : current,
      )
      toast.success('School modules updated.')
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not update modules.')
    },
  })

  const suspendMutation = useMutation({
    mutationFn: (reason: string) =>
      apiFetch<{ school: { status: 'SUSPENDED' } }>(
        `/platform/schools/${schoolId}/suspend`,
        { method: 'POST', body: { reason } },
      ),
    onSuccess: () => {
      queryClient.setQueryData<PlatformSchoolDetailResponse>(
        ['platform-school', schoolId],
        (current) =>
          current ? { ...current, school: { ...current.school, status: 'SUSPENDED' } } : current,
      )
      setShowSuspend(false)
      setSuspendReason('')
      setSuspendError(null)
      toast.success('School suspended.')
      void queryClient.invalidateQueries({ queryKey: ['platform-schools'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not suspend school.')
    },
  })

  const activateMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ school: { status: 'ACTIVE' } }>(`/platform/schools/${schoolId}/activate`, {
        method: 'POST',
        body: {},
      }),
    onSuccess: () => {
      queryClient.setQueryData<PlatformSchoolDetailResponse>(
        ['platform-school', schoolId],
        (current) =>
          current ? { ...current, school: { ...current.school, status: 'ACTIVE' } } : current,
      )
      toast.success('School activated.')
      void queryClient.invalidateQueries({ queryKey: ['platform-schools'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not activate school.')
    },
  })

  const extendTrialMutation = useMutation({
    mutationFn: (days: number) =>
      apiFetch<PlatformSubscriptionResponse>(
        `/platform/schools/${schoolId}/billing/extend-trial`,
        { method: 'POST', body: { days } },
      ),
    onSuccess: (response) => {
      applyUpdatedSubscription(response)
      toast.success('Trial extended.')
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not extend trial.')
    },
  })

  const compMutation = useMutation({
    mutationFn: (months: number) =>
      apiFetch<PlatformSubscriptionResponse>(`/platform/schools/${schoolId}/billing/comp`, {
        method: 'POST',
        body: { months },
      }),
    onSuccess: (response) => {
      applyUpdatedSubscription(response)
      toast.success('Complimentary subscription applied.')
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not comp subscription.')
    },
  })

  const pricingMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch<PlatformSubscriptionResponse>(
        `/platform/schools/${schoolId}/billing/pricing`,
        { method: 'PATCH', body },
      ),
    onSuccess: (response) => {
      applyUpdatedSubscription(response)
      toast.success('Pricing override saved.')
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not save pricing override.')
    },
  })

  if (!schoolId) {
    return (
      <Alert>
        <Link to="/platform/schools" className="underline underline-offset-2">
          Back to schools
        </Link>
      </Alert>
    )
  }

  const backLink = (
    <Link
      to="/platform/schools"
      className="inline-flex w-fit items-center gap-xs font-label text-label-md text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      ← Back to schools
    </Link>
  )

  if (detailQuery.isPending) {
    return (
      <div className="flex flex-col gap-lg">
        {backLink}
        <section className={platformCardClass}>
          <p className="font-body text-body-md text-on-surface-variant">Loading school…</p>
        </section>
      </div>
    )
  }

  if (detailQuery.isError || !detail) {
    return (
      <div className="flex flex-col gap-lg">
        {backLink}
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>
              {detailQuery.error instanceof ApiError
                ? detailQuery.error.message
                : 'We could not load this school.'}
            </span>
            <button
              type="button"
              onClick={() => void detailQuery.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      </div>
    )
  }

  const { school, subscription, plan, pendingPlan, usage, domains, stats, recentAuditLogs } =
    detail
  const status = (subscription?.effectiveStatus ??
    subscription?.status ??
    null) as SubscriptionStatus | null

  function handleExtendTrial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const days = Number(extendDays)
    if (!Number.isFinite(days) || days <= 0) {
      toast.error('Enter a positive number of days.')
      return
    }
    extendTrialMutation.mutate(Math.round(days))
  }

  function handleComp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const months = Number(compMonths)
    if (!Number.isFinite(months) || months <= 0) {
      toast.error('Enter a positive number of months.')
      return
    }
    compMutation.mutate(Math.round(months))
  }

  function handlePricing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body: Record<string, unknown> = {}
    if (discountPercent.trim() !== '') {
      const value = Number(discountPercent)
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        toast.error('Discount percent must be between 0 and 100.')
        return
      }
      body.discountPercent = value
    }
    if (customPricePerTerm.trim() !== '') {
      const value = Number(customPricePerTerm)
      if (!Number.isFinite(value) || value < 0) {
        toast.error('Custom price must be a non-negative number.')
        return
      }
      body.customPricePerTerm = value
    }
    if (pricingNotes.trim() !== '') body.notes = pricingNotes.trim()
    pricingMutation.mutate(body)
  }

  function handleConfirmSuspend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const reason = suspendReason.trim()
    if (!reason) {
      setSuspendError('A reason is required to suspend a school.')
      return
    }
    setSuspendError(null)
    suspendMutation.mutate(reason)
  }

  return (
    <div className="flex flex-col gap-lg">
      {backLink}

      <div className="flex flex-wrap items-start justify-between gap-md">
        <div>
          <p className="font-label text-label-sm uppercase text-accent">School detail</p>
          <div className="mt-xs flex flex-wrap items-center gap-sm">
            <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
              {school.name}
            </h1>
            <PlatformStatusBadge status={school.status} />
          </div>
          <p className="mt-xs font-mono text-mono-sm text-on-surface-variant">{school.slug}</p>
        </div>
        <div className="flex flex-wrap items-center gap-sm">
          {school.status === 'ACTIVE' ? (
            <button
              type="button"
              onClick={() => {
                setSuspendError(null)
                setSuspendReason('')
                setShowSuspend(true)
              }}
              className={platformDangerButtonClass}
            >
              Suspend school
            </button>
          ) : (
            <button
              type="button"
              onClick={() => activateMutation.mutate()}
              disabled={activateMutation.isPending}
              className={platformButtonClass}
            >
              {activateMutation.isPending ? 'Activating…' : 'Activate school'}
            </button>
          )}
        </div>
      </div>

      <section className="grid grid-cols-1 gap-md sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Students', value: stats.students },
          { label: 'Staff', value: stats.staff },
          { label: 'Invoices', value: stats.invoices },
          { label: 'Announcements', value: stats.announcements },
        ].map((item) => (
          <div key={item.label} className={platformCardClass}>
            <p className="font-label text-label-sm uppercase text-on-surface-variant">
              {item.label}
            </p>
            <p className="mt-xs font-headline text-headline-md text-on-surface">{item.value}</p>
          </div>
        ))}
      </section>

      <section className={platformCardClass}>
        <h2 className="font-title text-title-lg text-on-surface">School profile</h2>
        <dl className="mt-md grid grid-cols-1 gap-md sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Slug</dt>
            <dd className="mt-[2px] font-mono text-mono-sm text-on-surface">{school.slug}</dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Status</dt>
            <dd className="mt-[2px]">
              <PlatformStatusBadge status={school.status} />
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Created</dt>
            <dd className="mt-[2px] font-body text-body-md text-on-surface">
              {formatDateOnly(school.createdAt)}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">
              Last updated
            </dt>
            <dd className="mt-[2px] font-body text-body-md text-on-surface">
              {formatDateOnly(school.updatedAt)}
            </dd>
          </div>
        </dl>
      </section>

      <section className={platformCardClass} aria-labelledby="school-modules-heading">
        <h2 id="school-modules-heading" className="font-title text-title-lg text-on-surface">
          Modules
        </h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Control which modules are available for this school.
        </p>
        <form
          className="mt-md flex flex-col gap-md"
          onSubmit={(event) => {
            event.preventDefault()
            modulesMutation.mutate(modules)
          }}
        >
          <ModuleCheckboxes modules={modules} onChange={setModules} />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={modulesMutation.isPending}
              className={platformButtonClass}
            >
              {modulesMutation.isPending ? 'Saving…' : 'Save modules'}
            </button>
          </div>
        </form>
      </section>

      <section className={platformCardClass} aria-labelledby="school-subscription-heading">
        <div className="flex flex-wrap items-start justify-between gap-md">
          <div>
            <h2
              id="school-subscription-heading"
              className="font-title text-title-lg text-on-surface"
            >
              Subscription &amp; plan
            </h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Manual billing controls for pilot schools and bank-transfer reconciliation.
            </p>
          </div>
          {status && (
            <span
              className={`inline-flex items-center rounded-full px-md py-xs font-label text-label-sm uppercase ${SUBSCRIPTION_STATUS_TONES[status] ?? 'bg-surface-container-high text-on-surface-variant'}`}
            >
              {SUBSCRIPTION_STATUS_LABELS[status] ?? status}
            </span>
          )}
        </div>

        <dl className="mt-md grid grid-cols-1 gap-md sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Plan</dt>
            <dd className="mt-[2px] font-label text-label-md text-on-surface">
              {plan?.name ?? 'No plan'}
            </dd>
            {pendingPlan && (
              <dd className="font-body text-body-sm text-on-surface-variant">
                Pending: {pendingPlan.name}
              </dd>
            )}
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">
              Current period ends
            </dt>
            <dd className="mt-[2px] font-body text-body-md text-on-surface">
              {formatDateOnly(subscription?.currentPeriodEnd)}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">
              Trial ends
            </dt>
            <dd className="mt-[2px] font-body text-body-md text-on-surface">
              {formatDateOnly(subscription?.trialEndsAt)}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">
              Student usage
            </dt>
            <dd className="mt-[2px] font-body text-body-md text-on-surface">
              {usage.activeStudents} /{' '}
              {usage.studentLimit === null ? 'Unlimited' : usage.studentLimit}
            </dd>
          </div>
        </dl>

        {subscription && (
          <div className="mt-md flex flex-wrap gap-sm">
            {subscription.comped && (
              <span className="rounded-full bg-secondary/20 px-md py-xs font-label text-label-sm text-on-surface">
                Complimentary
              </span>
            )}
            {subscription.discountPercent > 0 && (
              <span className="rounded-full bg-secondary/20 px-md py-xs font-label text-label-sm text-on-surface">
                {subscription.discountPercent}% discount
              </span>
            )}
            {subscription.customPricePerTerm !== null && (
              <span className="rounded-full bg-secondary/20 px-md py-xs font-label text-label-sm text-on-surface">
                Custom price: {formatNaira(subscription.customPricePerTerm)} per term
              </span>
            )}
            {subscription.notes && (
              <span className="rounded-full bg-surface-container-high px-md py-xs font-body text-body-sm text-on-surface-variant">
                {subscription.notes}
              </span>
            )}
          </div>
        )}

        <div className="mt-lg grid grid-cols-1 gap-lg lg:grid-cols-2">
          <form
            onSubmit={handleExtendTrial}
            className="rounded-xl border border-outline-variant/70 bg-surface-container-low/60 p-md"
          >
            <h3 className="font-title text-title-md text-on-surface">Extend trial</h3>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Add more trial days before the subscription needs a paid plan.
            </p>
            <div className="mt-md flex flex-wrap items-end gap-sm">
              <div className="flex min-w-[10rem] flex-1 flex-col gap-xs">
                <label
                  htmlFor="extend-trial-days"
                  className="font-label text-label-md text-on-surface"
                >
                  Extend trial (days)
                </label>
                <input
                  id="extend-trial-days"
                  type="number"
                  min={1}
                  value={extendDays}
                  onChange={(event) => setExtendDays(event.target.value)}
                  className={platformInputClass}
                />
              </div>
              <button
                type="submit"
                disabled={extendTrialMutation.isPending}
                className={platformSecondaryButtonClass}
              >
                {extendTrialMutation.isPending ? 'Extending…' : 'Extend trial'}
              </button>
            </div>
          </form>

          <form
            onSubmit={handleComp}
            className="rounded-xl border border-outline-variant/70 bg-surface-container-low/60 p-md"
          >
            <h3 className="font-title text-title-md text-on-surface">Comp subscription</h3>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Grant complimentary access for a number of months.
            </p>
            <div className="mt-md flex flex-wrap items-end gap-sm">
              <div className="flex min-w-[10rem] flex-1 flex-col gap-xs">
                <label
                  htmlFor="comp-months"
                  className="font-label text-label-md text-on-surface"
                >
                  Complimentary months
                </label>
                <input
                  id="comp-months"
                  type="number"
                  min={1}
                  value={compMonths}
                  onChange={(event) => setCompMonths(event.target.value)}
                  className={platformInputClass}
                />
              </div>
              <button
                type="submit"
                disabled={compMutation.isPending}
                className={platformSecondaryButtonClass}
              >
                {compMutation.isPending ? 'Applying…' : 'Comp subscription'}
              </button>
            </div>
          </form>
        </div>

        <form
          onSubmit={handlePricing}
          className="mt-lg rounded-xl border border-outline-variant/70 bg-surface-container-low/60 p-md"
        >
          <h3 className="font-title text-title-md text-on-surface">Pricing override</h3>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Apply a founding-school discount or custom per-term price to this school only.
          </p>
          <div className="mt-md grid grid-cols-1 gap-md sm:grid-cols-3">
            <div className="flex flex-col gap-xs">
              <label htmlFor="pricing-discount" className="font-label text-label-md text-on-surface">
                Discount percent
              </label>
              <input
                id="pricing-discount"
                type="number"
                min={0}
                max={100}
                value={discountPercent}
                onChange={(event) => setDiscountPercent(event.target.value)}
                className={platformInputClass}
              />
            </div>
            <div className="flex flex-col gap-xs">
              <label htmlFor="pricing-custom" className="font-label text-label-md text-on-surface">
                Custom price per term (NGN)
              </label>
              <input
                id="pricing-custom"
                type="number"
                min={0}
                value={customPricePerTerm}
                onChange={(event) => setCustomPricePerTerm(event.target.value)}
                className={platformInputClass}
              />
            </div>
            <div className="flex flex-col gap-xs">
              <label htmlFor="pricing-notes" className="font-label text-label-md text-on-surface">
                Pricing notes
              </label>
              <input
                id="pricing-notes"
                value={pricingNotes}
                onChange={(event) => setPricingNotes(event.target.value)}
                className={platformInputClass}
              />
            </div>
          </div>
          <div className="mt-md flex justify-end">
            <button
              type="submit"
              disabled={pricingMutation.isPending}
              className={platformSecondaryButtonClass}
            >
              {pricingMutation.isPending ? 'Saving…' : 'Save pricing'}
            </button>
          </div>
        </form>
      </section>

      <section className={platformCardClass} aria-labelledby="school-domains-heading">
        <h2 id="school-domains-heading" className="font-title text-title-lg text-on-surface">
          Domains
        </h2>
        {domains.length === 0 ? (
          <p className="mt-md font-body text-body-sm text-on-surface-variant">
            No domains configured for this school yet.
          </p>
        ) : (
          <div className="mt-md overflow-x-auto">
            <table className="w-full min-w-[32rem] border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                  <th className="py-sm pr-md">Hostname</th>
                  <th className="py-sm pr-md">Type</th>
                  <th className="py-sm">Status</th>
                </tr>
              </thead>
              <tbody>
                {domains.map((domain) => (
                  <tr key={domain.id} className="border-b border-outline-variant/40">
                    <td className="py-sm pr-md font-mono text-mono-sm text-on-surface">
                      {domain.hostname}
                    </td>
                    <td className="py-sm pr-md font-body text-body-sm text-on-surface-variant">
                      {domain.type}
                    </td>
                    <td className="py-sm font-body text-body-sm text-on-surface-variant">
                      {domain.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={platformCardClass} aria-labelledby="school-audit-heading">
        <div className="flex flex-wrap items-start justify-between gap-sm">
          <div>
            <h2 id="school-audit-heading" className="font-title text-title-lg text-on-surface">
              Recent audit activity
            </h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Latest platform and school actions.
            </p>
          </div>
          <Link
            to={`/platform/audit-logs?schoolId=${encodeURIComponent(school.id)}`}
            className={platformSecondaryButtonClass}
          >
            View all audit logs
          </Link>
        </div>
        {recentAuditLogs.length === 0 ? (
          <p className="mt-md font-body text-body-sm text-on-surface-variant">
            No recent audit activity.
          </p>
        ) : (
          <ul className="mt-md flex flex-col gap-sm">
            {recentAuditLogs.map((entry) => (
              <li
                key={entry.id}
                className="rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
              >
                <div className="flex flex-wrap items-start justify-between gap-sm">
                  <div className="min-w-0">
                    <p className="font-label text-label-md text-on-surface">{entry.action}</p>
                    <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
                      {entry.actor ? `${entry.actor.name} (${entry.actor.email ?? '—'})` : 'System'}
                      {entry.targetType || entry.targetId
                        ? ` · ${entry.targetType ?? 'target'} ${entry.targetId ?? ''}`.trim()
                        : ''}
                    </p>
                  </div>
                  <time
                    dateTime={entry.createdAt}
                    className="shrink-0 font-body text-body-sm text-on-surface-variant"
                  >
                    {formatDateTime(entry.createdAt)}
                  </time>
                </div>
                {metadataSummary(entry.metadata) !== '—' && (
                  <p className="mt-sm break-all font-mono text-mono-sm text-on-surface-variant">
                    {metadataSummary(entry.metadata)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {showSuspend && (
        <PlatformDialog title={`Suspend ${school.name}`} onClose={() => setShowSuspend(false)}>
          <form onSubmit={handleConfirmSuspend} noValidate className="flex flex-col gap-md">
            <p className="font-body text-body-sm text-on-surface-variant">
              Suspending blocks access to the school workspace until it is reactivated. This action
              is recorded in the audit log.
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
              <label htmlFor="detail-suspend-reason" className="font-label text-label-md text-on-surface">
                Reason for suspension
              </label>
              <textarea
                id="detail-suspend-reason"
                rows={3}
                value={suspendReason}
                onChange={(event) => setSuspendReason(event.target.value)}
                className="w-full rounded-xl border border-outline-variant bg-surface px-md py-sm font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex justify-end gap-sm">
              <button
                type="button"
                onClick={() => setShowSuspend(false)}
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
