import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { apiFetch } from '../../lib/api'
import type { TimetableView } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

export function StaffTimetablePage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''

  const query = useQuery<TimetableView>({
    queryKey: ['timetable-my', schoolId],
    queryFn: () => apiFetch(`/schools/${schoolId}/timetable/my`),
    enabled: Boolean(schoolId),
  })

  if (!activeSchool) return null

  const days = query.data?.days ?? []
  const slots = query.data?.slots ?? []

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Staff portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          My timetable
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Your teaching schedule across all assigned classes.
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
        <p className="font-body text-body-md text-on-surface-variant">Loading your schedule…</p>
      ) : slots.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-outline-variant bg-surface p-lg text-center">
          <p className="font-body text-body-md text-on-surface-variant">
            No lessons have been assigned to you yet. Your timetable will appear here once the
            school publishes it.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-md">
          {days
            .map((day) => ({
              day,
              slots: slots
                .filter((slot) => slot.dayOfWeek === day.value)
                .sort((a, b) => a.period.order - b.period.order),
            }))
            .filter((group) => group.slots.length > 0)
            .map(({ day, slots: daySlots }) => (
              <section
                key={day.value}
                className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
              >
                <h2 className="font-title text-title-md text-on-surface">{day.name}</h2>
                <ul className="mt-md flex flex-col gap-sm">
                  {daySlots.map((slot) => (
                    <li
                      key={slot.id}
                      className="flex flex-wrap items-center justify-between gap-sm rounded-xl border border-outline-variant/60 bg-surface-container-low/40 px-md py-sm"
                    >
                      <div className="flex flex-wrap items-center gap-md">
                        <span className="min-w-[110px] font-mono text-mono-sm text-on-surface-variant">
                          {slot.period.label} · {slot.period.startTime}–{slot.period.endTime}
                        </span>
                        <span className="font-label text-label-md text-on-surface">
                          {slot.subject.name}
                        </span>
                      </div>
                      <span className="rounded-full bg-primary/10 px-sm py-[2px] font-label text-label-sm text-primary">
                        {slot.classArm?.label ?? 'Class'}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>
      )}

      <div>
        <Link
          to="/staff"
          className="font-label text-label-md text-primary underline-offset-2 hover:underline"
        >
          Back to staff home
        </Link>
      </div>
    </div>
  )
}
