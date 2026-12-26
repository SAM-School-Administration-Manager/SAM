import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import type { Announcement } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { scopeLabel } from './AnnouncementFeed'

export function MyAnnouncementsPanel() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id
  const queryClient = useQueryClient()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const mineQuery = useQuery({
    queryKey: ['announcements', schoolId, 'mine'],
    queryFn: () =>
      apiFetch<{ announcements: Announcement[] }>(`/schools/${schoolId}/announcements/mine`),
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
    onSuccess: () => {
      setErrorMessage(null)
      void queryClient.invalidateQueries({ queryKey: ['announcements', schoolId] })
      void queryClient.invalidateQueries({ queryKey: ['notifications', schoolId] })
    },
    onError: (error) => {
      setErrorMessage(
        error instanceof ApiError ? error.message : 'Could not update the announcement.',
      )
    },
  })

  if (!schoolId) return null

  const announcements = mineQuery.data?.announcements ?? []

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <h2 className="font-title text-title-lg text-on-surface">My announcements</h2>
      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
        Publish drafts, unpublish notices or remove an announcement you wrote.
      </p>

      {errorMessage && (
        <div className="mt-md">
          <Alert>{errorMessage}</Alert>
        </div>
      )}

      {mineQuery.isPending && (
        <div className="mt-md animate-pulse space-y-sm rounded-xl border border-outline-variant/60 bg-surface p-md">
          <div className="h-4 w-40 rounded bg-surface-container-high" />
          <div className="h-4 w-full rounded bg-surface-container-low" />
        </div>
      )}

      {mineQuery.isError && (
        <div className="mt-md">
          <Alert>We couldn&apos;t load your announcements.</Alert>
        </div>
      )}

      {!mineQuery.isPending && !mineQuery.isError && announcements.length === 0 && (
        <p className="mt-md rounded-xl border border-dashed border-outline-variant bg-surface-container-low/50 p-md font-body text-body-sm text-on-surface-variant">
          You haven&apos;t posted any announcements yet.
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
                  <p className="mt-xs line-clamp-2 font-body text-body-sm text-on-surface-variant">
                    {announcement.body}
                  </p>
                  <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                    {formatDateOnly(announcement.publishedAt ?? announcement.createdAt)}
                  </p>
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
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
