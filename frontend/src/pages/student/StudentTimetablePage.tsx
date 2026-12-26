import { useQuery } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { TimetableGrid } from '../../components/timetable/TimetableGrid'
import { apiFetch } from '../../lib/api'
import type { TimetableView } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

export function StudentTimetablePage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''

  const query = useQuery<TimetableView>({
    queryKey: ['timetable-my', schoolId],
    queryFn: () => apiFetch(`/schools/${schoolId}/timetable/my`),
    enabled: Boolean(schoolId),
  })

  if (!activeSchool) return null

  const view = query.data

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Student portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Timetable
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          {view?.classArm
            ? `Weekly lesson schedule for ${view.classArm.label}.`
            : 'Your weekly class lesson schedule.'}
        </p>
      </div>

      {query.isError && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>We couldn&apos;t load your timetable.</span>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      )}

      {query.isPending ? (
        <p className="font-body text-body-md text-on-surface-variant">Loading timetable…</p>
      ) : view ? (
        view.slots.length === 0 && view.periods.length > 0 ? (
          <div className="rounded-2xl border border-dashed border-outline-variant bg-surface p-lg text-center">
            <p className="font-body text-body-md text-on-surface-variant">
              Your class timetable has not been published yet. Check back soon.
            </p>
          </div>
        ) : (
          <TimetableGrid days={view.days} periods={view.periods} slots={view.slots} />
        )
      ) : null}
    </div>
  )
}
