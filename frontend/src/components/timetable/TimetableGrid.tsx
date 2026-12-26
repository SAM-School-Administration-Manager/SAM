import type { TimetableDay, TimetablePeriod, TimetableSlot } from '../../lib/types'

function slotFor(
  slots: TimetableSlot[],
  dayOfWeek: number,
  periodId: string,
): TimetableSlot | undefined {
  return slots.find((slot) => slot.dayOfWeek === dayOfWeek && slot.periodId === periodId)
}

export function TimetableGrid({
  days,
  periods,
  slots,
  showClass = false,
}: {
  days: TimetableDay[]
  periods: TimetablePeriod[]
  slots: TimetableSlot[]
  showClass?: boolean
}) {
  if (periods.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-outline-variant bg-surface p-lg text-center">
        <p className="font-body text-body-md text-on-surface-variant">
          No timetable periods have been set up yet.
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-outline-variant/70 bg-surface shadow-sm shadow-primary/5">
      <table className="w-full min-w-[820px] border-collapse text-left">
        <thead>
          <tr className="border-b border-outline-variant/60 bg-surface-container-low/70">
            <th className="w-36 px-md py-sm font-label text-label-sm uppercase text-on-surface-variant">
              Period
            </th>
            {days.map((day) => (
              <th
                key={day.value}
                className="px-md py-sm font-label text-label-sm uppercase text-on-surface-variant"
              >
                {day.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {periods.map((period) => (
            <tr key={period.id} className="border-b border-outline-variant/40 last:border-b-0">
              <th scope="row" className="px-md py-md align-top">
                <p className="font-label text-label-md text-on-surface">{period.label}</p>
                <p className="font-mono text-[11px] text-on-surface-variant">
                  {period.startTime}–{period.endTime}
                </p>
              </th>
              {days.map((day) => {
                const slot = slotFor(slots, day.value, period.id)
                return (
                  <td
                    key={`${day.value}:${period.id}`}
                    className="border-l border-outline-variant/40 px-md py-md align-top"
                  >
                    {slot ? (
                      <div>
                        <p className="font-label text-label-md text-on-surface">
                          {slot.subject.name}
                        </p>
                        {slot.staff && (
                          <p className="font-body text-body-sm text-on-surface-variant">
                            {slot.staff.name}
                          </p>
                        )}
                        {showClass && slot.classArm && (
                          <p className="font-body text-body-sm text-on-surface-variant">
                            {slot.classArm.label}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="font-body text-body-sm text-outline">—</span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
