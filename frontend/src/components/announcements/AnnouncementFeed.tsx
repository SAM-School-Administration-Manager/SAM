import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import type {
  AnnouncementFeedItem,
  AnnouncementFeedResponse,
  AnnouncementScope,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

export function scopeLabel(scope: AnnouncementScope, classLabel?: string | null): string {
  if (scope === 'SCHOOL') return 'School-wide'
  if (scope === 'STAFF') return 'Staff'
  return classLabel ? `Class · ${classLabel}` : 'Class'
}

export function AnnouncementFeed({
  title = 'Announcements feed',
}: {
  title?: string
}) {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id
  const queryClient = useQueryClient()

  const feedQuery = useQuery({
    queryKey: ['announcements', schoolId, 'feed'],
    queryFn: () =>
      apiFetch<AnnouncementFeedResponse>(`/schools/${schoolId}/announcements/feed?pageSize=50`),
    enabled: Boolean(schoolId),
    retry: false,
  })

  const markReadMutation = useMutation({
    mutationFn: (announcementId: string) =>
      apiFetch<{ read: boolean; readAt: string | null }>(
        `/schools/${schoolId}/announcements/${announcementId}/read`,
        { method: 'POST' },
      ),
    onSuccess: (_result, announcementId) => {
      queryClient.setQueryData<AnnouncementFeedResponse>(
        ['announcements', schoolId, 'feed'],
        (current) =>
          current
            ? {
                ...current,
                announcements: current.announcements.map((announcement) =>
                  announcement.id === announcementId
                    ? { ...announcement, read: true, readAt: _result.readAt }
                    : announcement,
                ),
              }
            : current,
      )
      void queryClient.invalidateQueries({ queryKey: ['notifications', schoolId] })
    },
  })

  if (!schoolId) return null

  const announcements = feedQuery.data?.announcements ?? []
  const errorMessage =
    markReadMutation.error instanceof ApiError
      ? markReadMutation.error.message
      : feedQuery.error instanceof ApiError
        ? feedQuery.error.message
        : null

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <div>
          <h2 className="font-title text-title-lg text-on-surface">{title}</h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Published notices for your school, classes and staff.
          </p>
        </div>
      </div>

      {errorMessage && (
        <div className="mt-md">
          <Alert>{errorMessage}</Alert>
        </div>
      )}

      {feedQuery.isPending && (
        <div className="mt-md animate-pulse space-y-sm rounded-xl border border-outline-variant/60 bg-surface p-md">
          <div className="h-4 w-48 rounded bg-surface-container-high" />
          <div className="h-4 w-full rounded bg-surface-container-low" />
          <div className="h-4 w-2/3 rounded bg-surface-container-low" />
        </div>
      )}

      {feedQuery.isError && (
        <div className="mt-md">
          <Alert>
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <span>We couldn&apos;t load announcements.</span>
              <button
                type="button"
                onClick={() => void feedQuery.refetch()}
                className="font-label text-label-md underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </Alert>
        </div>
      )}

      {!feedQuery.isPending && !feedQuery.isError && announcements.length === 0 && (
        <p className="mt-md rounded-xl border border-dashed border-outline-variant bg-surface-container-low/50 p-md font-body text-body-sm text-on-surface-variant">
          No announcements yet.
        </p>
      )}

      {announcements.length > 0 && (
        <div className="mt-md flex flex-col gap-md">
          {announcements.map((announcement) => (
            <FeedCard
              key={announcement.id}
              announcement={announcement}
              onMarkRead={() => markReadMutation.mutate(announcement.id)}
              marking={markReadMutation.isPending}
            />
          ))}
        </div>
      )}
    </section>
  )
}

function FeedCard({
  announcement,
  onMarkRead,
  marking,
}: {
  announcement: AnnouncementFeedItem
  onMarkRead: () => void
  marking: boolean
}) {
  return (
    <article
      className={`rounded-xl border p-md ${
        announcement.read
          ? 'border-outline-variant/60 bg-surface'
          : 'border-primary/20 bg-primary/5'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-sm">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-sm">
            <span className="rounded-full bg-surface-container-high px-sm py-[2px] font-label text-[11px] text-on-surface-variant">
              {scopeLabel(announcement.scope, announcement.classLabel)}
            </span>
            {!announcement.read && (
              <span className="rounded-full bg-secondary/15 px-sm py-[2px] font-label text-[11px] text-secondary">
                New
              </span>
            )}
          </div>
          <h3 className="mt-sm font-title text-title-md text-on-surface">{announcement.title}</h3>
          {announcement.subject && (
            <p className="mt-xs font-label text-label-sm text-accent">{announcement.subject}</p>
          )}
        </div>
        <p className="shrink-0 font-body text-body-sm text-on-surface-variant">
          {formatDateOnly(announcement.publishedAt ?? announcement.createdAt)}
        </p>
      </div>

      <p className="mt-sm whitespace-pre-line font-body text-body-md text-on-surface">
        {announcement.body}
      </p>

      <div className="mt-sm flex flex-wrap items-center justify-between gap-sm">
        <p className="font-body text-body-sm text-on-surface-variant">
          By {announcement.authorName}
        </p>
        {!announcement.read && (
          <button
            type="button"
            onClick={onMarkRead}
            disabled={marking}
            aria-label={`Mark as read: ${announcement.title}`}
            className="inline-flex h-9 items-center justify-center rounded-full border border-outline-variant bg-surface px-md font-label text-label-sm text-primary transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            Mark as read
          </button>
        )}
      </div>
    </article>
  )
}
