import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import type {
  ClassArm,
  StaffMember,
  Subject,
  TimetableConflict,
  TimetablePeriod,
  TimetablePeriodsResponse,
  TimetableSlotsResponse,
  TimetableView,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from './students/styles'

type PeriodDraft = {
  key: string
  id?: string
  label: string
  startTime: string
  endTime: string
}

let periodKeyCounter = 0
function nextPeriodKey(): string {
  periodKeyCounter += 1
  return `period-draft-${periodKeyCounter}`
}

function classLabelOf(classArm: ClassArm): string {
  return classArm.arm ? `${classArm.level} ${classArm.arm}` : classArm.level
}

function firstError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const details = fieldErrorsFrom(error)
    return Object.values(details)[0] || error.message || fallback
  }
  return fallback
}

function PeriodsEditor({
  schoolId,
  initialPeriods,
}: {
  schoolId: string
  initialPeriods: TimetablePeriod[]
}) {
  const queryClient = useQueryClient()
  const [drafts, setDrafts] = useState<PeriodDraft[]>(() =>
    initialPeriods.map((period) => ({
      key: nextPeriodKey(),
      id: period.id,
      label: period.label,
      startTime: period.startTime,
      endTime: period.endTime,
    })),
  )
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function updateDraft(key: string, field: keyof Omit<PeriodDraft, 'key'>, value: string) {
    setNotice(null)
    setDrafts((current) =>
      current.map((draft) => (draft.key === key ? { ...draft, [field]: value } : draft)),
    )
  }

  function addPeriod() {
    setNotice(null)
    setDrafts((current) => {
      const last = current.at(-1)
      return [
        ...current,
        {
          key: nextPeriodKey(),
          label: `Period ${current.length + 1}`,
          startTime: last?.endTime ?? '08:00',
          endTime: last?.endTime ?? '08:45',
        },
      ]
    })
  }

  function removePeriod(key: string) {
    setNotice(null)
    setDrafts((current) => current.filter((draft) => draft.key !== key))
  }

  function movePeriod(index: number, direction: -1 | 1) {
    setNotice(null)
    setDrafts((current) => {
      const target = index + direction
      if (target < 0 || target >= current.length) return current
      const next = [...current]
      const [item] = next.splice(index, 1)
      if (item) next.splice(target, 0, item)
      return next
    })
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)

    if (drafts.length === 0) {
      setError('Add at least one period before saving.')
      return
    }
    const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/
    const labels = new Set<string>()
    for (let index = 0; index < drafts.length; index += 1) {
      const draft = drafts[index]!
      const label = draft.label.trim()
      if (!label) {
        setError(`Period ${index + 1} needs a label.`)
        return
      }
      if (labels.has(label.toLowerCase())) {
        setError(`Period labels must be unique (duplicate: ${label}).`)
        return
      }
      labels.add(label.toLowerCase())
      if (!timePattern.test(draft.startTime) || !timePattern.test(draft.endTime)) {
        setError(`Use HH:MM (24-hour) times for ${label}.`)
        return
      }
      if (draft.startTime >= draft.endTime) {
        setError(`End time for ${label} must be after the start time.`)
        return
      }
    }

    setSaving(true)
    try {
      await apiFetch<TimetablePeriodsResponse>(`/schools/${schoolId}/timetable/periods`, {
        method: 'PUT',
        body: {
          periods: drafts.map((draft, index) => ({
            ...(draft.id ? { id: draft.id } : {}),
            label: draft.label.trim(),
            startTime: draft.startTime,
            endTime: draft.endTime,
            order: index,
          })),
        },
      })
      await queryClient.invalidateQueries({ queryKey: ['timetable-periods', schoolId] })
      await queryClient.invalidateQueries({ queryKey: ['timetable-class', schoolId] })
      setNotice('Period structure saved.')
    } catch (err) {
      setError(firstError(err, 'Could not save the period structure.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <div className="flex flex-wrap items-start justify-between gap-sm">
        <div>
          <h2 className="font-title text-title-lg text-on-surface">Period structure</h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Define the daily bells shared by every class timetable. Times use 24-hour HH:MM.
          </p>
        </div>
        <button type="button" onClick={addPeriod} className={secondaryButtonClass}>
          Add period
        </button>
      </div>

      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <form onSubmit={handleSave} className="mt-lg flex flex-col gap-sm" noValidate>
        {drafts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-outline-variant p-md font-body text-body-sm text-on-surface-variant">
            No periods yet. Choose “Add period” to start building the school day.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/60 font-label text-label-sm uppercase text-on-surface-variant">
                  <th className="px-sm py-sm">Order</th>
                  <th className="px-sm py-sm">Label</th>
                  <th className="px-sm py-sm">Start</th>
                  <th className="px-sm py-sm">End</th>
                  <th className="px-sm py-sm text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((draft, index) => (
                  <tr key={draft.key} className="border-b border-outline-variant/40 last:border-b-0">
                    <td className="px-sm py-sm font-mono text-mono-sm text-on-surface-variant">
                      {index + 1}
                    </td>
                    <td className="px-sm py-sm">
                      <input
                        aria-label={`Period ${index + 1} label`}
                        value={draft.label}
                        onChange={(event) => updateDraft(draft.key, 'label', event.target.value)}
                        className={inputClass}
                      />
                    </td>
                    <td className="px-sm py-sm">
                      <input
                        aria-label={`Period ${index + 1} start time`}
                        type="time"
                        value={draft.startTime}
                        onChange={(event) =>
                          updateDraft(draft.key, 'startTime', event.target.value)
                        }
                        className={inputClass}
                      />
                    </td>
                    <td className="px-sm py-sm">
                      <input
                        aria-label={`Period ${index + 1} end time`}
                        type="time"
                        value={draft.endTime}
                        onChange={(event) => updateDraft(draft.key, 'endTime', event.target.value)}
                        className={inputClass}
                      />
                    </td>
                    <td className="px-sm py-sm">
                      <div className="flex items-center justify-end gap-xs">
                        <button
                          type="button"
                          onClick={() => movePeriod(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move period ${index + 1} up`}
                          className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`}
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          onClick={() => movePeriod(index, 1)}
                          disabled={index === drafts.length - 1}
                          aria-label={`Move period ${index + 1} down`}
                          className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`}
                        >
                          Down
                        </button>
                        <button
                          type="button"
                          onClick={() => removePeriod(draft.key)}
                          aria-label={`Remove period ${index + 1}`}
                          className={`${smallButtonClass} text-error hover:bg-error/5`}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div>
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving ? 'Saving periods…' : 'Save period structure'}
          </button>
        </div>
      </form>
    </section>
  )
}

type CellValue = { subjectId: string; staffId: string }

function cellsFromView(view: TimetableView): Record<string, CellValue> {
  const cells: Record<string, CellValue> = {}
  for (const slot of view.slots) {
    cells[`${slot.dayOfWeek}:${slot.periodId}`] = {
      subjectId: slot.subjectId,
      staffId: slot.staffId ?? '',
    }
  }
  return cells
}

function ClassTimetableEditor({
  schoolId,
  view,
  subjects,
  staff,
  classes,
}: {
  schoolId: string
  view: TimetableView
  subjects: Subject[]
  staff: StaffMember[]
  classes: ClassArm[]
}) {
  const queryClient = useQueryClient()
  const [cells, setCells] = useState<Record<string, CellValue>>(() => cellsFromView(view))
  const [conflicts, setConflicts] = useState<TimetableConflict[]>(view.conflicts ?? [])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const classNameById = new Map(classes.map((classArm) => [classArm.id, classLabelOf(classArm)]))
  const periodById = new Map(view.periods.map((period) => [period.id, period]))
  const dayNameByValue = new Map(view.days.map((day) => [day.value, day.name]))

  function updateCell(key: string, patch: Partial<CellValue>) {
    setNotice(null)
    setCells((current) => {
      const existing = current[key] ?? { subjectId: '', staffId: '' }
      const next = { ...existing, ...patch }
      if (!next.subjectId) {
        const copy = { ...current }
        delete copy[key]
        return copy
      }
      return { ...current, [key]: next }
    })
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    setSaving(true)
    try {
      const slots = Object.entries(cells)
        .filter(([, value]) => value.subjectId)
        .map(([key, value]) => {
          const [dayPart, periodId] = key.split(':')
          return {
            dayOfWeek: Number(dayPart),
            periodId: periodId ?? '',
            subjectId: value.subjectId,
            staffId: value.staffId || null,
          }
        })
      const result = await apiFetch<TimetableSlotsResponse>(
        `/schools/${schoolId}/timetable/classes/${view.classArm?.id}/slots`,
        { method: 'PUT', body: { slots } },
      )
      setCells(
        cellsFromView({
          days: view.days,
          periods: view.periods,
          slots: result.slots,
        }),
      )
      setConflicts(result.conflicts)
      await queryClient.invalidateQueries({ queryKey: ['timetable-class', schoolId] })
      setNotice(
        `Timetable saved for ${view.classArm?.label ?? 'this class'} (${result.slots.length} ${
          result.slots.length === 1 ? 'slot' : 'slots'
        }).`,
      )
    } catch (err) {
      setError(firstError(err, 'Could not save the class timetable.'))
    } finally {
      setSaving(false)
    }
  }

  if (view.periods.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-outline-variant p-lg font-body text-body-sm text-on-surface-variant">
        Save a period structure first, then assign subjects and teachers to each cell.
      </div>
    )
  }

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-md" noValidate>
      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {conflicts.length > 0 && (
        <Alert>
          <p className="font-label text-label-md">
            Teacher double-booking warning{conflicts.length === 1 ? '' : 's'}
          </p>
          <ul className="mt-xs list-disc pl-lg font-body text-body-sm">
            {conflicts.map((conflict) => (
              <li key={`${conflict.dayOfWeek}:${conflict.periodId}:${conflict.staffId}`}>
                {conflict.staffName} is scheduled on {dayNameByValue.get(conflict.dayOfWeek) ?? `Day ${conflict.dayOfWeek}`} during{' '}
                {periodById.get(conflict.periodId)?.label ?? 'a period'} in{' '}
                {conflict.classArmIds
                  .map((id) => classNameById.get(id) ?? 'another class')
                  .join(', ')}
                .
              </li>
            ))}
          </ul>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            The timetable was saved; adjust one of the classes to resolve the clash.
          </p>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-2xl border border-outline-variant/70 bg-surface shadow-sm shadow-primary/5">
        <table className="w-full min-w-[900px] border-collapse text-left">
          <thead>
            <tr className="border-b border-outline-variant/60 bg-surface-container-low/70">
              <th className="w-32 px-md py-sm font-label text-label-sm uppercase text-on-surface-variant">
                Period
              </th>
              {view.days.map((day) => (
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
            {view.periods.map((period) => (
              <tr key={period.id} className="border-b border-outline-variant/40 last:border-b-0">
                <th scope="row" className="px-md py-md align-top">
                  <p className="font-label text-label-md text-on-surface">{period.label}</p>
                  <p className="font-mono text-[11px] text-on-surface-variant">
                    {period.startTime}–{period.endTime}
                  </p>
                </th>
                {view.days.map((day) => {
                  const key = `${day.value}:${period.id}`
                  const cell = cells[key]
                  return (
                    <td
                      key={key}
                      className="border-l border-outline-variant/40 px-sm py-sm align-top"
                    >
                      <div className="flex flex-col gap-xs">
                        <select
                          aria-label={`${period.label} ${day.name} subject`}
                          value={cell?.subjectId ?? ''}
                          onChange={(event) =>
                            updateCell(key, {
                              subjectId: event.target.value,
                              staffId: event.target.value ? (cell?.staffId ?? '') : '',
                            })
                          }
                          className="h-9 w-full rounded-lg border border-outline-variant bg-surface px-sm font-body text-body-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                        >
                          <option value="">— Free —</option>
                          {subjects.map((subject) => (
                            <option key={subject.id} value={subject.id}>
                              {subject.name}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`${period.label} ${day.name} teacher`}
                          value={cell?.staffId ?? ''}
                          disabled={!cell?.subjectId}
                          onChange={(event) => updateCell(key, { staffId: event.target.value })}
                          className="h-9 w-full rounded-lg border border-outline-variant bg-surface px-sm font-body text-body-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50"
                        >
                          <option value="">No teacher</option>
                          {staff.map((member) => (
                            <option key={member.userId} value={member.userId}>
                              {member.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <button type="submit" disabled={saving} className={primaryButtonClass}>
          {saving ? 'Saving timetable…' : 'Save class timetable'}
        </button>
      </div>
    </form>
  )
}

export function AdminTimetablePage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''
  const [selectedClassId, setSelectedClassId] = useState('')

  const periodsQuery = useQuery<TimetablePeriodsResponse>({
    queryKey: ['timetable-periods', schoolId],
    queryFn: () => apiFetch(`/schools/${schoolId}/timetable/periods`),
    enabled: Boolean(schoolId),
  })
  const classesQuery = useQuery<{ classes: ClassArm[] }>({
    queryKey: ['academic', 'classes', schoolId],
    queryFn: () => apiFetch(`/schools/${schoolId}/academic/classes`),
    enabled: Boolean(schoolId),
  })
  const subjectsQuery = useQuery<{ subjects: Subject[] }>({
    queryKey: ['academic', 'subjects', schoolId],
    queryFn: () => apiFetch(`/schools/${schoolId}/academic/subjects`),
    enabled: Boolean(schoolId),
  })
  const staffQuery = useQuery<{ staff: StaffMember[] }>({
    queryKey: ['staff', schoolId],
    queryFn: () => apiFetch(`/schools/${schoolId}/staff`),
    enabled: Boolean(schoolId),
  })

  const classes = classesQuery.data?.classes ?? []
  const subjects = subjectsQuery.data?.subjects ?? []
  const staff = staffQuery.data?.staff ?? []
  const periods = periodsQuery.data?.periods ?? []
  const effectiveClassId = selectedClassId || classes[0]?.id || ''
  const periodsSignature = periods.map((period) => period.id).join(',')

  const classQuery = useQuery<TimetableView>({
    queryKey: ['timetable-class', schoolId, effectiveClassId, periodsSignature],
    queryFn: () => apiFetch(`/schools/${schoolId}/timetable/classes/${effectiveClassId}`),
    enabled: Boolean(schoolId && effectiveClassId),
  })

  if (!activeSchool) return null

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Modules</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Timetable
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Set up daily periods, then assign subjects and teachers to each class. Double-booked
          teachers are flagged as warnings.
        </p>
      </div>

      {periodsQuery.isError && (
        <Alert>We couldn&apos;t load the period structure. Try refreshing the page.</Alert>
      )}

      {periodsQuery.isSuccess && (
        <PeriodsEditor
          key={schoolId}
          schoolId={schoolId}
          initialPeriods={periodsQuery.data.periods}
        />
      )}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-end justify-between gap-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Class timetable</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Select a class and choose a subject and optional teacher for each day and period.
            </p>
          </div>
          <label className="flex min-w-[220px] flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Class</span>
            <select
              aria-label="Class"
              value={effectiveClassId}
              onChange={(event) => setSelectedClassId(event.target.value)}
              className={inputClass}
            >
              {classes.length === 0 && <option value="">No classes yet</option>}
              {classes.map((classArm) => (
                <option key={classArm.id} value={classArm.id}>
                  {classLabelOf(classArm)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-lg">
          {classes.length === 0 ? (
            <p className="rounded-xl border border-dashed border-outline-variant p-md font-body text-body-sm text-on-surface-variant">
              Create classes and subjects in Academic setup to start building timetables.
            </p>
          ) : classQuery.isPending ? (
            <p className="font-body text-body-md text-on-surface-variant">Loading timetable…</p>
          ) : classQuery.isError ? (
            <Alert>We couldn&apos;t load this class timetable.</Alert>
          ) : classQuery.data ? (
            <ClassTimetableEditor
              key={`${classQuery.data.classArm?.id ?? effectiveClassId}:${periodsSignature}`}
              schoolId={schoolId}
              view={classQuery.data}
              subjects={subjects}
              staff={staff}
              classes={classes}
            />
          ) : null}
        </div>
      </section>
    </div>
  )
}
