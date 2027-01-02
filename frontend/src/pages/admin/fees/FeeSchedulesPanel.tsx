import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import { formatNaira } from '../../../lib/money'
import type { FeeSchedule, FeeScheduleListResponse } from '../../../lib/types'
import { inputClass, primaryButtonClass, smallButtonClass } from '../academics/styles'
import { useAcademicOptions } from './useAcademicOptions'

type ScheduleForm = { termId: string; classArmId: string; amount: string }

export function FeeSchedulesPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const { sessions, terms, classes, isLoading } = useAcademicOptions(schoolId)
  const [filterTermId, setFilterTermId] = useState('')
  const [form, setForm] = useState<ScheduleForm>({ termId: '', classArmId: '', amount: '' })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editAmount, setEditAmount] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const schedulesQuery = useQuery({
    queryKey: ['fee-schedules', schoolId, filterTermId],
    queryFn: () =>
      apiFetch<FeeScheduleListResponse>(
        `/schools/${schoolId}/fees/schedules${filterTermId ? `?termId=${filterTermId}` : ''}`,
      ),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['fee-schedules', schoolId] })
    void queryClient.invalidateQueries({ queryKey: ['fees-summary', schoolId] })
  }

  const defaultTerm = useMemo(
    () => terms.find((term) => term.isCurrent && term.feesEnabled) ?? terms.find((term) => term.feesEnabled),
    [terms],
  )
  const effectiveTermId = form.termId || defaultTerm?.id || ''
  const selectedTerm = terms.find((term) => term.id === effectiveTermId)
  const classOptions = useMemo(
    () => classes.filter((item) => item.sessionId === selectedTerm?.sessionId),
    [classes, selectedTerm?.sessionId],
  )

  const saveMutation = useMutation({
    mutationFn: () => {
      const amount = Number(form.amount)
      if (!Number.isInteger(amount) || amount <= 0) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Amount must be a whole number of Naira greater than 0.')
      }
      if (!effectiveTermId || !form.classArmId) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a term and class arm.')
      }
      return apiFetch<{ schedule: FeeSchedule }>(`/schools/${schoolId}/fees/schedules`, {
        method: 'POST',
        body: { termId: effectiveTermId, classArmId: form.classArmId, amount },
      })
    },
    onSuccess: (result) => {
      setError(null)
      setMessage(`Fee schedule for ${result.schedule.classLabel} created as a draft.`)
      setForm({ termId: effectiveTermId, classArmId: '', amount: '' })
      invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not create the fee schedule.')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (scheduleId: string) => {
      const amount = Number(editAmount)
      if (!Number.isInteger(amount) || amount <= 0) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Amount must be a whole number of Naira greater than 0.')
      }
      return apiFetch<{ schedule: FeeSchedule }>(
        `/schools/${schoolId}/fees/schedules/${scheduleId}`,
        { method: 'PATCH', body: { amount } },
      )
    },
    onSuccess: () => {
      setEditingId(null)
      setEditAmount('')
      setError(null)
      setMessage('Draft fee schedule updated.')
      invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not update the fee schedule.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (scheduleId: string) =>
      apiFetch<void>(`/schools/${schoolId}/fees/schedules/${scheduleId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setError(null)
      setMessage('Draft fee schedule deleted.')
      invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not delete the fee schedule.')
    },
  })

  const publishMutation = useMutation({
    mutationFn: (termId: string) =>
      apiFetch<{ publishedCount: number }>(`/schools/${schoolId}/fees/terms/${termId}/publish`, {
        method: 'POST',
      }),
    onSuccess: (result) => {
      setError(null)
      setMessage(
        result.publishedCount > 0
          ? `Published ${result.publishedCount} fee schedule${result.publishedCount === 1 ? '' : 's'} for this term.`
          : 'This term is already published.',
      )
      invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not publish this term.')
    },
  })

  const schedules = schedulesQuery.data?.schedules ?? []
  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; items: FeeSchedule[] }>()
    for (const schedule of schedules) {
      const key = schedule.termId
      const existing = map.get(key)
      if (existing) existing.items.push(schedule)
      else {
        map.set(key, {
          label: `${schedule.term.sessionName} — ${schedule.term.name}`,
          items: [schedule],
        })
      }
    }
    return Array.from(map.entries())
  }, [schedules])

  return (
    <div className="flex flex-col gap-lg">
      {error && <Alert>{error}</Alert>}
      {message && !error && <Alert tone="success">{message}</Alert>}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Add fee schedule</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Set one total amount per class arm per term. Drafts stay editable until you publish the
          term; published fees are locked from school-side changes.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            setMessage(null)
            saveMutation.mutate()
          }}
          className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Term</span>
            <select
              value={effectiveTermId}
              onChange={(event) => setForm({ ...form, termId: event.target.value, classArmId: '' })}
              className={inputClass}
              disabled={isLoading}
            >
              <option value="">Select term</option>
              {terms.map((term) => (
                <option key={term.id} value={term.id} disabled={!term.feesEnabled}>
                  {term.label}{term.feesEnabled ? '' : ' (fees disabled)'}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Class arm</span>
            <select
              value={form.classArmId}
              onChange={(event) => setForm({ ...form, classArmId: event.target.value })}
              className={inputClass}
              disabled={isLoading || !selectedTerm}
            >
              <option value="">Select class arm</option>
              {classOptions.map((classArm) => (
                <option key={classArm.id} value={classArm.id}>
                  {classArm.level} {classArm.arm}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Total amount (NGN)</span>
            <input
              type="number"
              min="1"
              step="1"
              value={form.amount}
              onChange={(event) => setForm({ ...form, amount: event.target.value })}
              placeholder="35000"
              className={inputClass}
            />
          </label>
          <button type="submit" disabled={saveMutation.isPending} className={primaryButtonClass}>
            {saveMutation.isPending ? 'Saving…' : 'Add draft schedule'}
          </button>
        </form>
        {sessions.length === 0 && (
          <p className="mt-sm font-body text-body-sm text-on-surface-variant">
            Create an academic session, term and class arms in Academic setup first.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-end justify-between gap-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Fee schedules</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Publish each term separately once all class arms for that term are ready.
            </p>
          </div>
          <label className="flex min-w-[240px] flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Filter by term</span>
            <select
              value={filterTermId}
              onChange={(event) => setFilterTermId(event.target.value)}
              className={inputClass}
            >
              <option value="">All terms</option>
              {terms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {schedulesQuery.isPending && (
          <p className="mt-md font-body text-body-sm text-on-surface-variant">Loading fee schedules…</p>
        )}
        {schedulesQuery.isError && (
          <div className="mt-md">
            <Alert>We couldn&apos;t load fee schedules.</Alert>
          </div>
        )}
        {!schedulesQuery.isPending && !schedulesQuery.isError && schedules.length === 0 && (
          <p className="mt-md font-body text-body-sm text-on-surface-variant">
            No fee schedules match this filter yet.
          </p>
        )}

        <div className="mt-md flex flex-col gap-lg">
          {grouped.map(([termId, group]) => {
            const hasDraft = group.items.some((item) => item.status === 'DRAFT')
            return (
              <section key={termId} className="rounded-xl border border-outline-variant/70 p-md">
                <div className="flex flex-wrap items-center justify-between gap-sm">
                  <h3 className="font-label text-label-md text-on-surface">{group.label}</h3>
                  <div className="flex flex-wrap gap-sm">
                    <span className="rounded-full bg-surface-container-low px-sm py-[2px] font-label text-label-sm text-on-surface-variant">
                      {group.items.every((item) => item.status === 'PUBLISHED')
                        ? 'Published & locked'
                        : 'Draft'}
                    </span>
                    <button
                      type="button"
                      disabled={publishMutation.isPending || !hasDraft}
                      onClick={() => publishMutation.mutate(termId)}
                      className={smallButtonClass + ' bg-primary text-on-primary hover:bg-primary-hover'}
                    >
                      {publishMutation.isPending ? 'Publishing…' : 'Publish term fees'}
                    </button>
                  </div>
                </div>
                <div className="mt-sm overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-outline-variant/60 font-label text-label-sm uppercase text-on-surface-variant">
                        <th className="py-sm pr-sm">Class arm</th>
                        <th className="py-sm pr-sm">Amount</th>
                        <th className="py-sm pr-sm">Status</th>
                        <th className="py-sm text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map((schedule) => (
                        <tr key={schedule.id} className="border-b border-outline-variant/40 last:border-b-0">
                          <td className="py-sm pr-sm font-label text-label-md text-on-surface">
                            {schedule.classLabel}
                          </td>
                          <td className="py-sm pr-sm font-body text-body-sm text-on-surface">
                            {editingId === schedule.id ? (
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={editAmount}
                                onChange={(event) => setEditAmount(event.target.value)}
                                className={`${inputClass} h-9 max-w-[10rem]`}
                                aria-label={`Amount for ${schedule.classLabel}`}
                              />
                            ) : (
                              formatNaira(schedule.amount)
                            )}
                          </td>
                          <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                            {schedule.status}
                          </td>
                          <td className="py-sm text-right">
                            {schedule.status === 'DRAFT' ? (
                              <div className="inline-flex flex-wrap justify-end gap-xs">
                                {editingId === schedule.id ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={updateMutation.isPending}
                                      onClick={() => updateMutation.mutate(schedule.id)}
                                      className={smallButtonClass + ' bg-primary text-on-primary'}
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingId(null)}
                                      className={smallButtonClass + ' border border-outline-variant'}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingId(schedule.id)
                                        setEditAmount(String(schedule.amount))
                                      }}
                                      className={smallButtonClass + ' border border-outline-variant text-on-surface'}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      disabled={deleteMutation.isPending}
                                      onClick={() => {
                                        if (window.confirm(`Delete draft fee for ${schedule.classLabel}?`)) {
                                          deleteMutation.mutate(schedule.id)
                                        }
                                      }}
                                      className={smallButtonClass + ' border border-error/40 text-error'}
                                    >
                                      Delete
                                    </button>
                                  </>
                                )}
                              </div>
                            ) : (
                              <span className="font-body text-body-sm text-on-surface-variant">
                                Locked — contact platform support to correct
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )
          })}
        </div>
      </section>
    </div>
  )
}
