import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import type { AcademicSession, ClassArm } from '../../../lib/types'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from './styles'

type ClassForm = { level: string; arm: string }
type EditingClass = ClassForm & { id: string }

const emptyForm: ClassForm = { level: '', arm: '' }

export function ClassesPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const base = `/schools/${schoolId}/academic`
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [form, setForm] = useState<ClassForm>(emptyForm)
  const [editing, setEditing] = useState<EditingClass | null>(null)
  const [selectedSessionId, setSelectedSessionId] = useState('')

  const sessionsQuery = useQuery({
    queryKey: ['academic', 'sessions', schoolId],
    queryFn: () => apiFetch<{ sessions: AcademicSession[] }>(`${base}/sessions`),
  })
  const sessions = sessionsQuery.data?.sessions ?? []
  const effectiveSessionId = selectedSessionId || sessions[0]?.id || ''
  const selectedSession = useMemo(
    () => sessions.find((session) => session.id === effectiveSessionId) ?? null,
    [sessions, effectiveSessionId],
  )

  const classesQuery = useQuery({
    queryKey: ['academic', 'classes', schoolId, effectiveSessionId],
    queryFn: () =>
      apiFetch<{ classes: ClassArm[] }>(
        `${base}/classes?sessionId=${encodeURIComponent(effectiveSessionId)}`,
      ),
    enabled: Boolean(effectiveSessionId),
  })

  async function run(key: string, action: () => Promise<void>, onDone?: () => void) {
    setError(null)
    setBusy(key)
    try {
      await action()
      onDone?.()
      await queryClient.invalidateQueries({ queryKey: ['academic', 'classes', schoolId] })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(null)
    }
  }

  function submitCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const level = form.level.trim()
    if (!effectiveSessionId) {
      setError('Create an academic session before adding classes.')
      return
    }
    if (!level) {
      setError('Class level is required.')
      return
    }
    void run(
      'create',
      async () => {
        await apiFetch(`${base}/classes`, {
          method: 'POST',
          body: { sessionId: effectiveSessionId, level, arm: form.arm.trim() || undefined },
        })
      },
      () => setForm(emptyForm),
    )
  }

  function submitEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing) return
    const level = editing.level.trim()
    if (!level) {
      setError('Class level is required.')
      return
    }
    void run(
      `update-${editing.id}`,
      async () => {
        await apiFetch(`${base}/classes/${editing.id}`, {
          method: 'PATCH',
          body: { level, arm: editing.arm.trim() },
        })
      },
      () => setEditing(null),
    )
  }

  function deleteClass(item: ClassArm) {
    const label = item.arm ? `${item.level} ${item.arm}` : item.level
    if (!window.confirm(`Delete class "${label}"? This cannot be undone.`)) return
    void run(`delete-${item.id}`, async () => {
      await apiFetch(`${base}/classes/${item.id}`, { method: 'DELETE' })
    })
  }

  const classes = classesQuery.data?.classes ?? []

  return (
    <div className="flex flex-col gap-lg">
      {error && <Alert>{error}</Alert>}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Classes &amp; arms</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Class arms belong to a specific session. Select the session first, then manage its classes.
        </p>

        <label className="mt-lg flex max-w-sm flex-col gap-xs">
          <span className="font-label text-label-sm text-on-surface-variant">Session</span>
          <select
            value={effectiveSessionId}
            onChange={(event) => setSelectedSessionId(event.target.value)}
            className={inputClass}
            disabled={sessionsQuery.isPending}
          >
            {sessions.length === 0 && <option value="">No sessions yet</option>}
            {sessions.map((session) => (
              <option key={session.id} value={session.id}>
                {session.name} ({session.type === 'LESSON' ? 'Lesson' : 'Main'})
              </option>
            ))}
          </select>
        </label>

        {selectedSession && (
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Adding classes to <span className="text-on-surface">{selectedSession.name}</span>.
          </p>
        )}

        {sessions.length === 0 && !sessionsQuery.isPending && (
          <div className="mt-md">
            <Alert tone="info">Create an academic session in the Sessions &amp; terms tab first.</Alert>
          </div>
        )}

        <form
          onSubmit={submitCreate}
          className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Level</span>
            <input
              placeholder="JSS 1"
              value={form.level}
              onChange={(event) => setForm((current) => ({ ...current, level: event.target.value }))}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Arm (optional)</span>
            <input
              placeholder="A"
              value={form.arm}
              onChange={(event) => setForm((current) => ({ ...current, arm: event.target.value }))}
              className={inputClass}
            />
          </label>
          <button
            type="submit"
            disabled={busy === 'create' || !effectiveSessionId}
            className={primaryButtonClass}
          >
            {busy === 'create' ? 'Adding…' : 'Add class'}
          </button>
        </form>
      </section>

      {classesQuery.isPending && effectiveSessionId && (
        <div className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
          <div className="animate-pulse space-y-sm">
            <div className="h-5 w-40 rounded bg-surface-container-high" />
            <div className="h-11 w-full rounded-xl bg-surface-container-low" />
          </div>
        </div>
      )}

      {classesQuery.isError && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>We couldn&apos;t load classes.</span>
            <button
              type="button"
              onClick={() => void classesQuery.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      )}

      {!classesQuery.isPending && !classesQuery.isError && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h3 className="font-label text-label-md text-on-surface">
            {classes.length} {classes.length === 1 ? 'class' : 'classes'}
            {selectedSession ? ` in ${selectedSession.name}` : ''}
          </h3>

          {classes.length === 0 ? (
            <p className="mt-sm font-body text-body-sm text-on-surface-variant">
              No classes in this session yet. Add your first class above.
            </p>
          ) : (
            <ul className="mt-md flex flex-col gap-sm">
              {classes.map((item) =>
                editing?.id === item.id ? (
                  <li key={item.id}>
                    <form
                      onSubmit={submitEdit}
                      className="rounded-xl border border-primary/30 bg-surface-container-low p-md"
                    >
                      <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
                        <label className="flex flex-col gap-xs">
                          <span className="font-label text-label-sm text-on-surface-variant">Level</span>
                          <input
                            value={editing.level}
                            onChange={(event) =>
                              setEditing({ ...editing, level: event.target.value })
                            }
                            className={inputClass}
                          />
                        </label>
                        <label className="flex flex-col gap-xs">
                          <span className="font-label text-label-sm text-on-surface-variant">Arm</span>
                          <input
                            value={editing.arm}
                            onChange={(event) => setEditing({ ...editing, arm: event.target.value })}
                            className={inputClass}
                          />
                        </label>
                      </div>
                      <div className="mt-md flex flex-wrap gap-sm">
                        <button
                          type="submit"
                          disabled={busy === `update-${item.id}`}
                          className={primaryButtonClass}
                        >
                          Save class
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className={secondaryButtonClass}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  </li>
                ) : (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-sm rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                  >
                    <div className="flex items-center gap-sm">
                      <p className="font-label text-label-md text-on-surface">{item.level}</p>
                      {item.arm && (
                        <span className="rounded-full bg-surface-container px-sm py-[2px] font-label text-label-sm text-on-surface-variant">
                          Arm {item.arm}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({ id: item.id, level: item.level, arm: item.arm })
                        }
                        className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy === `delete-${item.id}`}
                        onClick={() => deleteClass(item)}
                        className={`${smallButtonClass} border border-error/40 text-error hover:bg-error/5`}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ),
              )}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
