import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Alert } from '../ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import type {
  NotificationListResponse,
  NotificationMarkAllReadResult,
  NotificationMarkReadResult,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

export function NotificationsInbox({
  title = 'Notifications inbox',
}: {
  title?: string
}) {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id
  const queryClient = useQueryClient()

  const listQuery = useQuery({
    queryKey: ['notifications', schoolId, 'inbox'],
    queryFn: () =>
      apiFetch<NotificationListResponse>(`/schools/${schoolId}/notifications?pageSize=50`),
    enabled: Boolean(schoolId),
    retry: false,
  })

  const markReadMutation = useMutation({
    mutationFn: (notificationId: string) =>
      apiFetch<NotificationMarkReadResult>(
        `/schools/${schoolId}/notifications/${notificationId}/read`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications', schoolId] })
    },
  })

  const markAllMutation = useMutation({
    mutationFn: () =>
      apiFetch<NotificationMarkAllReadResult>(`/schools/${schoolId}/notifications/read-all`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications', schoolId] })
      void queryClient.invalidateQueries({ queryKey: ['announcements', schoolId] })
    },
  })

  if (!schoolId) return null

  const notifications = listQuery.data?.notifications ?? []
  const unreadCount = listQuery.data?.unreadCount ?? 0
  const errorMessage =
    markReadMutation.error instanceof ApiError
      ? markReadMutation.error.message
      : markAllMutation.error instanceof ApiError
        ? markAllMutation.error.message
        : listQuery.error instanceof ApiError
          ? listQuery.error.message
          : null

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <div>
          <h2 className="font-title text-title-lg text-on-surface">{title}</h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            {unreadCount > 0
              ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`
              : 'You are all caught up.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => markAllMutation.mutate()}
          disabled={unreadCount === 0 || markAllMutation.isPending}
          className="inline-flex h-9 items-center justify-center rounded-full border border-outline-variant bg-surface px-md font-label text-label-sm text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {markAllMutation.isPending ? 'Marking…' : 'Mark all read'}
        </button>
      </div>

      {errorMessage && (
        <div className="mt-md">
          <Alert>{errorMessage}</Alert>
        </div>
      )}

      {listQuery.isPending && (
        <div className="mt-md animate-pulse space-y-sm rounded-xl border border-outline-variant/60 bg-surface p-md">
          <div className="h-4 w-40 rounded bg-surface-container-high" />
          <div className="h-4 w-full rounded bg-surface-container-low" />
        </div>
      )}

      {listQuery.isError && (
        <div className="mt-md">
          <Alert>
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <span>We couldn&apos;t load your notifications.</span>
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

      {!listQuery.isPending && !listQuery.isError && notifications.length === 0 && (
        <p className="mt-md rounded-xl border border-dashed border-outline-variant bg-surface-container-low/50 p-md font-body text-body-sm text-on-surface-variant">
          You have no notifications yet.
        </p>
      )}

      {notifications.length > 0 && (
        <ul className="mt-md flex flex-col gap-sm">
          {notifications.map((notification) => (
            <li
              key={notification.id}
              className={`rounded-xl border p-md ${
                notification.read
                  ? 'border-outline-variant/60 bg-surface'
                  : 'border-primary/20 bg-primary/5'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-sm">
                    <p className="font-label text-label-md text-on-surface">{notification.title}</p>
                    {!notification.read && (
                      <span className="rounded-full bg-secondary/15 px-sm py-[2px] font-label text-[11px] text-secondary">
                        Unread
                      </span>
                    )}
                  </div>
                  <p className="mt-xs whitespace-pre-line font-body text-body-sm text-on-surface-variant">
                    {notification.body}
                  </p>
                  <div className="mt-sm flex flex-wrap items-center gap-md">
                    {notification.link && (
                      <Link
                        to={notification.link}
                        className="font-label text-label-sm text-primary underline-offset-2 hover:underline"
                      >
                        Open
                      </Link>
                    )}
                    {!notification.read && (
                      <button
                        type="button"
                        onClick={() => markReadMutation.mutate(notification.id)}
                        disabled={markReadMutation.isPending}
                        className="font-label text-label-sm text-primary underline-offset-2 hover:underline disabled:opacity-50"
                      >
                        Mark as read
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
