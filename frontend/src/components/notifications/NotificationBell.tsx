import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { IconBell } from '../icons'
import { ApiError, apiFetch } from '../../lib/api'
import type {
  NotificationListResponse,
  NotificationMarkAllReadResult,
  NotificationMarkReadResult,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

export function NotificationBell() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)

  const unreadQuery = useQuery({
    queryKey: ['notifications', schoolId, 'unread-count'],
    queryFn: () =>
      apiFetch<{ unreadCount: number }>(`/schools/${schoolId}/notifications/unread-count`),
    enabled: Boolean(schoolId),
    retry: false,
    refetchInterval: 60_000,
  })

  const listQuery = useQuery({
    queryKey: ['notifications', schoolId, 'bell'],
    queryFn: () =>
      apiFetch<NotificationListResponse>(`/schools/${schoolId}/notifications?pageSize=20`),
    enabled: Boolean(schoolId) && open,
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
    },
  })

  if (!activeSchool || !schoolId) return null

  const unreadCount = unreadQuery.data?.unreadCount ?? 0
  const notifications = listQuery.data?.notifications ?? []
  const errorMessage =
    markAllMutation.error instanceof ApiError
      ? markAllMutation.error.message
      : markReadMutation.error instanceof ApiError
        ? markReadMutation.error.message
        : null

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : 'Notifications'
        }
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <IconBell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-secondary px-1 font-label text-[11px] leading-5 text-on-secondary">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-40 mt-sm w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-outline-variant/80 bg-surface shadow-xl shadow-primary/10"
        >
          <div className="flex items-center justify-between gap-sm border-b border-outline-variant/70 px-md py-sm">
            <p className="font-label text-label-md text-on-surface">Notifications</p>
            <div className="flex items-center gap-sm">
              <button
                type="button"
                onClick={() => markAllMutation.mutate()}
                disabled={unreadCount === 0 || markAllMutation.isPending}
                className="font-label text-label-sm text-primary underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              >
                {markAllMutation.isPending ? 'Marking…' : 'Mark all read'}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="font-label text-label-sm text-on-surface-variant hover:text-on-surface"
              >
                Close
              </button>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto p-sm">
            {errorMessage && (
              <p className="px-sm py-xs font-body text-body-sm text-error">{errorMessage}</p>
            )}
            {listQuery.isPending && (
              <p className="px-sm py-md font-body text-body-sm text-on-surface-variant">
                Loading notifications…
              </p>
            )}
            {listQuery.isError && (
              <p className="px-sm py-md font-body text-body-sm text-on-surface-variant">
                Could not load notifications.
              </p>
            )}
            {!listQuery.isPending && !listQuery.isError && notifications.length === 0 && (
              <p className="px-sm py-md font-body text-body-sm text-on-surface-variant">
                You have no notifications yet.
              </p>
            )}
            {notifications.length > 0 && (
              <ul className="flex flex-col gap-xs">
                {notifications.map((notification) => (
                  <li
                    key={notification.id}
                    className={`rounded-xl border p-sm ${
                      notification.read
                        ? 'border-transparent'
                        : 'border-primary/20 bg-primary/5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-sm">
                      <div className="min-w-0">
                        <p className="font-label text-label-md text-on-surface">
                          {notification.title}
                        </p>
                        <p className="mt-[2px] line-clamp-2 font-body text-body-sm text-on-surface-variant">
                          {notification.body}
                        </p>
                        <div className="mt-xs flex flex-wrap items-center gap-sm">
                          {notification.link && (
                            <Link
                              to={notification.link}
                              onClick={() => setOpen(false)}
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
                      {!notification.read && (
                        <span
                          className="mt-1 h-2 w-2 shrink-0 rounded-full bg-secondary"
                          aria-label="Unread"
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
