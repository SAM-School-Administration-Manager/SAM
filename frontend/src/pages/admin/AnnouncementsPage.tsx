import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnnouncementComposer } from '../../components/announcements/AnnouncementComposer'
import { scopeLabel } from '../../components/announcements/AnnouncementFeed'
import { Alert } from '../../components/ui/Alert'
import { TextField } from '../../components/ui/TextField'
import { ApiError, apiFetch } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import type {
  Announcement,
  AnnouncementDeliveryReport,
  AnnouncementListResponse,
  AnnouncementScope,
  AnnouncementStatus,
  NotificationSettings,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

const inputClass =
  'h-10 w-full rounded-xl border border-outline-variant bg-surface px-sm font-body text-body-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary'

export function AdminAnnouncementsPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Notices</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Announcements
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Compose school, class and staff announcements, monitor delivery and manage MGT copies.
        </p>
      </div>

      <AnnouncementComposer mode="admin" />
      <OversightPanel />
      <MgtSettingsPanel />
    </div>
  )
}

function OversightPanel() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id
  const queryClient = useQueryClient()
  const [scopeFilter, setScopeFilter] = useState<'' | AnnouncementScope>('')
  const [statusFilter, setStatusFilter] = useState<'' | AnnouncementStatus>('')
  const [search, setSearch] = useState('')
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const params = new URLSearchParams()
  params.set('pageSize', '50')
  if (scopeFilter) params.set('scope', scopeFilter)
  if (statusFilter) params.set('status', statusFilter)
  if (search.trim()) params.set('search', search.trim())
  const queryString = params.toString()

  const listQuery = useQuery({
    queryKey: ['announcements', schoolId, 'oversight', queryString],
    queryFn: () =>
      apiFetch<AnnouncementListResponse>(
        `/schools/${schoolId}/announcements?${queryString}`,
      ),
    enabled: Boolean(schoolId),
    retry: false,
  })

  const actionMutation = useMutation({
    mutationFn: async ({
      announcementId,
      action,
    }: {
      announcementId: string
      action: 'publish' | 'unpublish' | 'delete'
    }): Promise<void> => {
      if (action === 'delete') {
        await apiFetch<void>(`/schools/${schoolId}/announcements/${announcementId}`, {
          method: 'DELETE',
        })
        return
      }
      await apiFetch<Announcement>(
        `/schools/${schoolId}/announcements/${announcementId}/${action}`,
        { method: 'POST' },
      )
    },
    onSuccess: (_data, variables) => {
      setErrorMessage(null)
      setSuccessMessage(
        variables.action === 'delete'
          ? 'Announcement deleted.'
          : variables.action === 'publish'
            ? 'Announcement published.'
            : 'Announcement unpublished.',
      )
      if (variables.action === 'delete' && selectedDeliveryId === variables.announcementId) {
        setSelectedDeliveryId(null)
      }
      void queryClient.invalidateQueries({ queryKey: ['announcements', schoolId] })
      void queryClient.invalidateQueries({ queryKey: ['notifications', schoolId] })
    },
    onError: (error) => {
      setSuccessMessage(null)
      setErrorMessage(
        error instanceof ApiError ? error.message : 'Could not update the announcement.',
      )
    },
  })

  const deliveryQuery = useQuery({
    queryKey: ['announcements', schoolId, 'delivery', selectedDeliveryId],
    queryFn: () =>
      apiFetch<AnnouncementDeliveryReport>(
        `/schools/${schoolId}/announcements/${selectedDeliveryId}/delivery`,
      ),
    enabled: Boolean(schoolId && selectedDeliveryId),
    retry: false,
  })

  if (!schoolId) return null

  const announcements = listQuery.data?.announcements ?? []

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <div>
        <h2 className="font-title text-title-lg text-on-surface">All announcements</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Oversight of every school, class and staff announcement across the school.
        </p>
      </div>

      {successMessage && (
        <div className="mt-md">
          <Alert tone="success">{successMessage}</Alert>
        </div>
      )}
      {errorMessage && (
        <div className="mt-md">
          <Alert>{errorMessage}</Alert>
        </div>
      )}

      <div className="mt-md grid grid-cols-1 gap-sm sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-sm text-on-surface-variant">Scope filter</span>
          <select
            value={scopeFilter}
            onChange={(event) => setScopeFilter(event.target.value as '' | AnnouncementScope)}
            className={inputClass}
          >
            <option value="">All scopes</option>
            <option value="SCHOOL">School</option>
            <option value="CLASS">Class</option>
            <option value="STAFF">Staff</option>
          </select>
        </label>
        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-sm text-on-surface-variant">Status filter</span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as '' | AnnouncementStatus)}
            className={inputClass}
          >
            <option value="">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
          </select>
        </label>
        <div className="sm:col-span-2">
          <TextField
            id="announcement-search"
            label="Search announcements"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search title, subject or message"
            className="[&_input]:h-10 [&_input]:text-body-sm"
          />
        </div>
      </div>

      {listQuery.isPending && (
        <div className="mt-md animate-pulse space-y-sm rounded-xl border border-outline-variant/60 bg-surface p-md">
          <div className="h-4 w-48 rounded bg-surface-container-high" />
          <div className="h-4 w-full rounded bg-surface-container-low" />
        </div>
      )}

      {listQuery.isError && (
        <div className="mt-md">
          <Alert>
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <span>We couldn&apos;t load announcements.</span>
              <button
                type="button"
                onClick={() => void listQuery.refetch()}
                className="font-label text-label-md underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </Alert>
        </div>
      )}

      {!listQuery.isPending && !listQuery.isError && announcements.length === 0 && (
        <p className="mt-md rounded-xl border border-dashed border-outline-variant bg-surface-container-low/50 p-md font-body text-body-sm text-on-surface-variant">
          No announcements match these filters.
        </p>
      )}

      {announcements.length > 0 && (
        <ul className="mt-md flex flex-col gap-sm">
          {announcements.map((announcement) => (
            <li
              key={announcement.id}
              className="rounded-xl border border-outline-variant/70 bg-surface-container-low/40 p-md"
            >
              <div className="flex flex-wrap items-start justify-between gap-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-sm">
                    <span
                      className={`rounded-full px-sm py-[2px] font-label text-[11px] ${
                        announcement.status === 'PUBLISHED'
                          ? 'bg-success/10 text-success'
                          : 'bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      {announcement.status === 'PUBLISHED' ? 'Published' : 'Draft'}
                    </span>
                    <span className="rounded-full bg-surface-container-high px-sm py-[2px] font-label text-[11px] text-on-surface-variant">
                      {scopeLabel(announcement.scope, announcement.classLabel)}
                    </span>
                  </div>
                  <p className="mt-sm font-title text-title-md text-on-surface">
                    {announcement.title}
                  </p>
                  {announcement.subject && (
                    <p className="mt-xs font-label text-label-sm text-accent">
                      {announcement.subject}
                    </p>
                  )}
                  <p className="mt-xs line-clamp-2 font-body text-body-sm text-on-surface-variant">
                    {announcement.body}
                  </p>
                  <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                    By {announcement.authorName} ·{' '}
                    {formatDateOnly(announcement.publishedAt ?? announcement.createdAt)}
                  </p>
                  {announcement.delivery && (
                    <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                      Delivery: {announcement.delivery.sent} sent ·{' '}
                      {announcement.delivery.queued} queued · {announcement.delivery.failed} failed
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-xs">
                  {announcement.status === 'DRAFT' ? (
                    <button
                      type="button"
                      onClick={() =>
                        actionMutation.mutate({
                          announcementId: announcement.id,
                          action: 'publish',
                        })
                      }
                      disabled={actionMutation.isPending}
                      aria-label={`Publish ${announcement.title}`}
                      className="inline-flex h-9 items-center rounded-full bg-primary px-md font-label text-label-sm text-on-primary transition-colors duration-150 hover:bg-primary-hover disabled:opacity-50"
                    >
                      Publish
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        actionMutation.mutate({
                          announcementId: announcement.id,
                          action: 'unpublish',
                        })
                      }
                      disabled={actionMutation.isPending}
                      aria-label={`Unpublish ${announcement.title}`}
                      className="inline-flex h-9 items-center rounded-full border border-outline-variant bg-surface px-md font-label text-label-sm text-on-surface transition-colors duration-150 hover:bg-surface-container-low disabled:opacity-50"
                    >
                      Unpublish
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDeliveryId((current) =>
                        current === announcement.id ? null : announcement.id,
                      )
                    }
                    aria-label={`View delivery ${announcement.title}`}
                    className="inline-flex h-9 items-center rounded-full border border-outline-variant bg-surface px-md font-label text-label-sm text-on-surface transition-colors duration-150 hover:bg-surface-container-low"
                  >
                    View delivery
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      actionMutation.mutate({
                        announcementId: announcement.id,
                        action: 'delete',
                      })
                    }
                    disabled={actionMutation.isPending}
                    aria-label={`Delete ${announcement.title}`}
                    className="inline-flex h-9 items-center rounded-full border border-error/40 bg-surface px-md font-label text-label-sm text-error transition-colors duration-150 hover:bg-error/5 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {selectedDeliveryId === announcement.id && (
                <div className="mt-md rounded-xl border border-outline-variant/70 bg-surface p-md">
                  <h3 className="font-title text-title-md text-on-surface">
                    Delivery for {announcement.title}
                  </h3>
                  {deliveryQuery.isPending && (
                    <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                      Loading delivery details…
                    </p>
                  )}
                  {deliveryQuery.isError && (
                    <p className="mt-xs font-body text-body-sm text-error">
                      {deliveryQuery.error instanceof ApiError
                        ? deliveryQuery.error.message
                        : 'Could not load delivery details.'}
                    </p>
                  )}
                  {deliveryQuery.data && (
                    <div className="mt-sm flex flex-col gap-sm">
                      <dl className="grid grid-cols-2 gap-sm sm:grid-cols-4">
                        <Stat label="Total" value={deliveryQuery.data.counts.total} />
                        <Stat label="Sent" value={deliveryQuery.data.counts.sent} />
                        <Stat label="Queued" value={deliveryQuery.data.counts.queued} />
                        <Stat label="Failed" value={deliveryQuery.data.counts.failed} />
                      </dl>
                      <p className="font-body text-body-sm text-on-surface-variant">
                        In-app notifications delivered: {deliveryQuery.data.notificationCount}
                      </p>
                      {deliveryQuery.data.failures.length > 0 && (
                        <div>
                          <p className="font-label text-label-sm uppercase text-error">
                            Failures &amp; retries
                          </p>
                          <ul className="mt-xs flex flex-col gap-xs">
                            {deliveryQuery.data.failures.map((failure) => (
                              <li
                                key={failure.id}
                                className="rounded-lg border border-error/20 bg-error/5 px-sm py-xs font-body text-body-sm text-on-surface"
                              >
                                {failure.provider} → {failure.recipient} · {failure.status} ·{' '}
                                {failure.attempts}/{failure.maxAttempts} attempts
                                {failure.lastError ? ` · ${failure.lastError}` : ''}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-surface-container-low px-sm py-xs">
      <dt className="font-label text-label-sm uppercase text-on-surface-variant">{label}</dt>
      <dd className="font-title text-title-md text-on-surface">{value}</dd>
    </div>
  )
}

function MgtSettingsPanel() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const settingsQuery = useQuery({
    queryKey: ['notification-settings', schoolId],
    queryFn: () => apiFetch<NotificationSettings>(`/schools/${schoolId}/notification-settings`),
    enabled: Boolean(schoolId),
    retry: false,
  })

  const emails = draft ?? settingsQuery.data?.mgtEmails.join(', ') ?? ''

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ mgtEmails: string[] }>(`/schools/${schoolId}/notification-settings`, {
        method: 'PUT',
        body: {
          mgtEmails: emails
            .split(/[\s,;]+/)
            .map((email) => email.trim())
            .filter(Boolean),
        },
      }),
    onSuccess: (data) => {
      setSaved(true)
      setDraft(data.mgtEmails.join(', '))
      void queryClient.invalidateQueries({ queryKey: ['notification-settings', schoolId] })
      void queryClient.invalidateQueries({ queryKey: ['school', schoolId] })
    },
  })

  if (!schoolId) return null

  const settings = settingsQuery.data

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <h2 className="font-title text-title-lg text-on-surface">MGT copies</h2>
      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
        Every published announcement sends an email copy to management. Separate multiple addresses
        with commas or new lines.
      </p>

      {settingsQuery.isError && (
        <div className="mt-md">
          <Alert>
            {settingsQuery.error instanceof ApiError
              ? settingsQuery.error.message
              : 'Could not load MGT email settings.'}
          </Alert>
        </div>
      )}

      {settings && settings.source === 'school' && settings.fallbackMgtEmails.length > 0 && (
        <p className="mt-sm rounded-lg border border-outline-variant/70 bg-surface-container-low px-sm py-xs font-body text-body-sm text-on-surface-variant">
          Currently using the MGT emails saved in school settings.
        </p>
      )}

      {saveMutation.isError && (
        <div className="mt-md">
          <Alert>
            {saveMutation.error instanceof ApiError
              ? saveMutation.error.message
              : 'Could not save MGT email settings.'}
          </Alert>
        </div>
      )}
      {saved && !saveMutation.isPending && (
        <div className="mt-md">
          <Alert tone="success">MGT email settings saved.</Alert>
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault()
          setSaved(false)
          saveMutation.mutate()
        }}
        className="mt-md flex flex-col gap-md"
      >
        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">MGT emails</span>
          <textarea
            rows={2}
            value={emails}
            onChange={(event) => {
              setSaved(false)
              setDraft(event.target.value)
            }}
            placeholder="owner@example.com, principal@example.com"
            className="w-full rounded-xl border border-outline-variant bg-surface px-md py-sm font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <span className="font-body text-body-sm text-on-surface-variant">
            Only these recipients receive the management email copy; students and staff receive
            in-app notifications plus their verified channels.
          </span>
        </label>
        <div>
          <button
            type="submit"
            disabled={saveMutation.isPending || settingsQuery.isPending}
            className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-lg font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saveMutation.isPending ? 'Saving…' : 'Save MGT emails'}
          </button>
        </div>
      </form>
    </section>
  )
}
