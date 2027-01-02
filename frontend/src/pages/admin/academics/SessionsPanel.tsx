import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import { describeDateRange, toDateInputValue } from '../../../lib/dates'
import type { AcademicSession } from '../../../lib/types'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from './styles'

type SessionForm = {
  name: string
  type: 'MAIN' | 'LESSON'
  feesEnabled: boolean
  startsAt: string
  endsAt: string
}
type EditingSession = {
  id: string
  name: string
  type: 'MAIN' | 'LESSON'
  startsAt: string
  endsAt: string
}
type TermForm = { name: string; startsAt: string; endsAt: string; isCurrent: boolean }
type EditingTerm = TermForm & { id: string }

const emptySessionForm: SessionForm = {
  name: '',
  type: 'MAIN',
  feesEnabled: true,
  startsAt: '',
  endsAt: '',
}

export function SessionsPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const base = `/schools/${schoolId}/academic`
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const [sessionForm, setSessionForm] = useState<SessionForm>(emptySessionForm)
  const [editingSession, setEditingSession] = useState<EditingSession | null>(null)

  const [addingTermFor, setAddingTermFor] = useState<string | null>(null)
  const [termForm, setTermForm] = useState<TermForm>({
    name: '',
    startsAt: '',
    endsAt: '',
    isCurrent: false,
  })
  const [editingTerm, setEditingTerm] = useState<EditingTerm | null>(null)

  const sessionsQuery = useQuery({
    queryKey: ['academic', 'sessions', schoolId],
    queryFn: () => apiFetch<{ sessions: AcademicSession[] }>(`${base}/sessions`),
  })

  async function run(key: string, action: () => Promise<void>, onDone?: () => void) {
    setError(null)
    setBusy(key)
    try {
      await action()
      onDone?.()
      await queryClient.invalidateQueries({ queryKey: ['academic', 'sessions', schoolId] })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(null)
    }
  }

  function submitSession(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = sessionForm.name.trim()
    if (!name) {
      setError('Session name is required.')
      return
    }
    void run(
      'create-session',
      async () => {
        await apiFetch(`${base}/sessions`, {
          method: 'POST',
          body: {
            name,
            type: sessionForm.type,
            feesEnabled: sessionForm.feesEnabled,
            startsAt: sessionForm.startsAt || undefined,
            endsAt: sessionForm.endsAt || undefined,
          },
        })
      },
      () => setSessionForm(emptySessionForm),
    )
  }

  function submitSessionEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingSession) return
    const name = editingSession.name.trim()
    if (!name) {
      setError('Session name is required.')
      return
    }
    void run(
      `update-session-${editingSession.id}`,
      async () => {
        await apiFetch(`${base}/sessions/${editingSession.id}`, {
          method: 'PATCH',
          body: {
            name,
            type: editingSession.type,
            startsAt: editingSession.startsAt || undefined,
            endsAt: editingSession.endsAt || undefined,
          },
        })
      },
      () => setEditingSession(null),
    )
  }

  function submitTerm(event: React.FormEvent<HTMLFormElement>, sessionId: string) {
    event.preventDefault()
    const name = termForm.name.trim()
    if (!name) {
      setError('Term name is required.')
      return
    }
    void run(
      `create-term-${sessionId}`,
      async () => {
        await apiFetch(`${base}/terms`, {
          method: 'POST',
          body: {
            sessionId,
            name,
            startsAt: termForm.startsAt || undefined,
            endsAt: termForm.endsAt || undefined,
            isCurrent: termForm.isCurrent,
          },
        })
      },
      () => {
        setAddingTermFor(null)
        setTermForm({ name: '', startsAt: '', endsAt: '', isCurrent: false })
      },
    )
  }

  function submitTermEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingTerm) return
    const name = editingTerm.name.trim()
    if (!name) {
      setError('Term name is required.')
      return
    }
    void run(
      `update-term-${editingTerm.id}`,
      async () => {
        await apiFetch(`${base}/terms/${editingTerm.id}`, {
          method: 'PATCH',
          body: {
            name,
            startsAt: editingTerm.startsAt || undefined,
            endsAt: editingTerm.endsAt || undefined,
          },
        })
      },
      () => setEditingTerm(null),
    )
  }

  function setCurrentTerm(termId: string) {
    void run(`current-term-${termId}`, async () => {
      await apiFetch(`${base}/terms/${termId}`, {
        method: 'PATCH',
        body: { isCurrent: true },
      })
    })
  }

  function deleteTerm(termId: string, name: string) {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return
    void run(`delete-term-${termId}`, async () => {
      await apiFetch(`${base}/terms/${termId}`, { method: 'DELETE' })
    })
  }

  function deleteSession(sessionId: string, name: string) {
    if (!window.confirm(`Delete session "${name}" and all its terms? This cannot be undone.`)) return
    void run(`delete-session-${sessionId}`, async () => {
      await apiFetch(`${base}/sessions/${sessionId}`, { method: 'DELETE' })
    })
  }

  const sessions = sessionsQuery.data?.sessions ?? []

  return (
    <div className="flex flex-col gap-lg">
      {error && <Alert>{error}</Alert>}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Academic sessions</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Create a session (for example 2025/2026), then add its terms and mark the current term.
        </p>

        <form
          onSubmit={submitSession}
          className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Session name</span>
            <input
              placeholder="2025/2026"
              value={sessionForm.name}
              onChange={(event) =>
                setSessionForm((current) => ({ ...current, name: event.target.value }))
              }
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Session type</span>
            <select
              value={sessionForm.type}
              onChange={(event) =>
                setSessionForm((current) => ({
                  ...current,
                  type: event.target.value as 'MAIN' | 'LESSON',
                }))
              }
              className={inputClass}
            >
              <option value="MAIN">Main session</option>
              <option value="LESSON">Lesson session</option>
            </select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Starts</span>
            <input
              type="date"
              value={sessionForm.startsAt}
              onChange={(event) =>
                setSessionForm((current) => ({ ...current, startsAt: event.target.value }))
              }
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Ends</span>
            <input
              type="date"
              value={sessionForm.endsAt}
              onChange={(event) =>
                setSessionForm((current) => ({ ...current, endsAt: event.target.value }))
              }
              className={inputClass}
            />
          </label>
          <label className="flex items-center gap-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={sessionForm.feesEnabled}
              onChange={(event) =>
                setSessionForm((current) => ({ ...current, feesEnabled: event.target.checked }))
              }
              className="h-5 w-5 accent-primary"
            />
            <span className="font-body text-body-sm text-on-surface">
              Enable Sessions &amp; School Fees for this session (fixed after creation)
            </span>
          </label>
          <button
            type="submit"
            disabled={busy === 'create-session'}
            className={primaryButtonClass}
          >
            {busy === 'create-session' ? 'Adding…' : 'Add session'}
          </button>
        </form>
      </section>

      {sessionsQuery.isPending && (
        <div className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
          <div className="animate-pulse space-y-sm">
            <div className="h-5 w-40 rounded bg-surface-container-high" />
            <div className="h-11 w-full rounded-xl bg-surface-container-low" />
          </div>
        </div>
      )}

      {sessionsQuery.isError && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>We couldn&apos;t load academic sessions.</span>
            <button
              type="button"
              onClick={() => void sessionsQuery.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      )}

      {!sessionsQuery.isPending && !sessionsQuery.isError && sessions.length === 0 && (
        <div className="rounded-2xl border border-dashed border-outline-variant bg-surface-container-low/50 p-xl text-center">
          <p className="font-label text-label-md text-on-surface">No sessions yet</p>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Add your first academic session above to start setting up terms.
          </p>
        </div>
      )}

      {sessions.map((session) => (
        <section
          key={session.id}
          className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
        >
          {editingSession?.id === session.id ? (
            <form onSubmit={submitSessionEdit} className="flex flex-col gap-md">
              <div className="grid grid-cols-1 gap-md sm:grid-cols-3">
                <label className="flex flex-col gap-xs">
                  <span className="font-label text-label-sm text-on-surface-variant">Session name</span>
                  <input
                    value={editingSession.name}
                    onChange={(event) =>
                      setEditingSession({ ...editingSession, name: event.target.value })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="flex flex-col gap-xs">
                  <span className="font-label text-label-sm text-on-surface-variant">Session type</span>
                  <select
                    value={editingSession.type}
                    onChange={(event) =>
                      setEditingSession({
                        ...editingSession,
                        type: event.target.value as 'MAIN' | 'LESSON',
                      })
                    }
                    className={inputClass}
                  >
                    <option value="MAIN">Main session</option>
                    <option value="LESSON">Lesson session</option>
                  </select>
                </label>
                <label className="flex flex-col gap-xs">
                  <span className="font-label text-label-sm text-on-surface-variant">Starts</span>
                  <input
                    type="date"
                    value={editingSession.startsAt}
                    onChange={(event) =>
                      setEditingSession({ ...editingSession, startsAt: event.target.value })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="flex flex-col gap-xs">
                  <span className="font-label text-label-sm text-on-surface-variant">Ends</span>
                  <input
                    type="date"
                    value={editingSession.endsAt}
                    onChange={(event) =>
                      setEditingSession({ ...editingSession, endsAt: event.target.value })
                    }
                    className={inputClass}
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-sm">
                <button
                  type="submit"
                  disabled={busy === `update-session-${session.id}`}
                  className={primaryButtonClass}
                >
                  Save session
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSession(null)}
                  className={secondaryButtonClass}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-start justify-between gap-md">
              <div>
                <div className="flex flex-wrap items-center gap-sm">
                  <h3 className="font-title text-title-md text-on-surface">{session.name}</h3>
                  <span className="rounded-full bg-surface-container-high px-sm py-[2px] font-label text-label-sm text-on-surface-variant">
                    {session.type === 'LESSON' ? 'Lesson session' : 'Main session'}
                  </span>
                  <span
                    className={`rounded-full px-sm py-[2px] font-label text-label-sm ${
                      session.feesEnabled
                        ? 'bg-success/10 text-success'
                        : 'bg-surface-container-high text-on-surface-variant'
                    }`}
                  >
                    {session.feesEnabled ? 'Fees enabled' : 'Fees disabled'}
                  </span>
                </div>
                <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                  {describeDateRange(session.startsAt, session.endsAt)}
                  {session.feesEnabled
                    ? ' · Sessions & School Fees setting is fixed after creation.'
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-sm">
                <button
                  type="button"
                  onClick={() =>
                    setEditingSession({
                      id: session.id,
                      name: session.name,
                      type: session.type,
                      startsAt: toDateInputValue(session.startsAt),
                      endsAt: toDateInputValue(session.endsAt),
                    })
                  }
                  className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`}
                >
                  Edit session
                </button>
                <button
                  type="button"
                  disabled={busy === `delete-session-${session.id}`}
                  onClick={() => deleteSession(session.id, session.name)}
                  className={`${smallButtonClass} border border-error/40 text-error hover:bg-error/5`}
                >
                  Delete session
                </button>
              </div>
            </div>
          )}

          <div className="mt-lg border-t border-outline-variant/60 pt-lg">
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <h4 className="font-label text-label-md text-on-surface">Terms</h4>
              <button
                type="button"
                onClick={() => {
                  setAddingTermFor(addingTermFor === session.id ? null : session.id)
                  setTermForm({ name: '', startsAt: '', endsAt: '', isCurrent: false })
                }}
                className={`${smallButtonClass} border border-primary/60 text-primary hover:bg-primary hover:text-on-primary`}
              >
                {addingTermFor === session.id ? 'Close term form' : 'Add term'}
              </button>
            </div>

            {session.terms.length === 0 ? (
              <p className="mt-sm font-body text-body-sm text-on-surface-variant">
                No terms added for this session yet.
              </p>
            ) : (
              <ul className="mt-md flex flex-col gap-sm">
                {session.terms.map((term) =>
                  editingTerm?.id === term.id ? (
                    <li key={term.id}>
                      <form
                        onSubmit={submitTermEdit}
                        className="rounded-xl border border-primary/30 bg-surface-container-low p-md"
                      >
                        <div className="grid grid-cols-1 gap-md sm:grid-cols-3">
                          <label className="flex flex-col gap-xs">
                            <span className="font-label text-label-sm text-on-surface-variant">
                              Term name
                            </span>
                            <input
                              value={editingTerm.name}
                              onChange={(event) =>
                                setEditingTerm({ ...editingTerm, name: event.target.value })
                              }
                              className={inputClass}
                            />
                          </label>
                          <label className="flex flex-col gap-xs">
                            <span className="font-label text-label-sm text-on-surface-variant">
                              Starts
                            </span>
                            <input
                              type="date"
                              value={editingTerm.startsAt}
                              onChange={(event) =>
                                setEditingTerm({ ...editingTerm, startsAt: event.target.value })
                              }
                              className={inputClass}
                            />
                          </label>
                          <label className="flex flex-col gap-xs">
                            <span className="font-label text-label-sm text-on-surface-variant">
                              Ends
                            </span>
                            <input
                              type="date"
                              value={editingTerm.endsAt}
                              onChange={(event) =>
                                setEditingTerm({ ...editingTerm, endsAt: event.target.value })
                              }
                              className={inputClass}
                            />
                          </label>
                        </div>
                        <div className="mt-md flex flex-wrap gap-sm">
                          <button
                            type="submit"
                            disabled={busy === `update-term-${term.id}`}
                            className={primaryButtonClass}
                          >
                            Save term
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTerm(null)}
                            className={secondaryButtonClass}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    </li>
                  ) : (
                    <li
                      key={term.id}
                      className={`flex flex-wrap items-center justify-between gap-sm rounded-xl border p-md ${
                        term.isCurrent
                          ? 'border-success/40 bg-success/5'
                          : 'border-outline-variant/60 bg-surface-container-low/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-sm">
                          <p className="font-label text-label-md text-on-surface">{term.name}</p>
                          {term.isCurrent && (
                            <span className="inline-flex items-center gap-xs rounded-full bg-success/10 px-sm py-[2px] font-label text-label-sm text-success">
                              Current
                            </span>
                          )}
                        </div>
                        <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
                          {describeDateRange(term.startsAt, term.endsAt)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-xs">
                        {!term.isCurrent && (
                          <button
                            type="button"
                            disabled={busy === `current-term-${term.id}`}
                            onClick={() => setCurrentTerm(term.id)}
                            className={`${smallButtonClass} bg-primary text-on-primary hover:bg-primary-hover`}
                          >
                            Set current
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setEditingTerm({
                              id: term.id,
                              name: term.name,
                              startsAt: toDateInputValue(term.startsAt),
                              endsAt: toDateInputValue(term.endsAt),
                              isCurrent: term.isCurrent,
                            })
                          }
                          className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy === `delete-term-${term.id}`}
                          onClick={() => deleteTerm(term.id, term.name)}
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

            {addingTermFor === session.id && (
              <form
                onSubmit={(event) => submitTerm(event, session.id)}
                className="mt-md rounded-xl border border-primary/30 bg-surface-container-low p-md"
              >
                <div className="grid grid-cols-1 gap-md sm:grid-cols-3">
                  <label className="flex flex-col gap-xs">
                    <span className="font-label text-label-sm text-on-surface-variant">Term name</span>
                    <input
                      placeholder="First Term"
                      value={termForm.name}
                      onChange={(event) =>
                        setTermForm((current) => ({ ...current, name: event.target.value }))
                      }
                      className={inputClass}
                    />
                  </label>
                  <label className="flex flex-col gap-xs">
                    <span className="font-label text-label-sm text-on-surface-variant">Starts</span>
                    <input
                      type="date"
                      value={termForm.startsAt}
                      onChange={(event) =>
                        setTermForm((current) => ({ ...current, startsAt: event.target.value }))
                      }
                      className={inputClass}
                    />
                  </label>
                  <label className="flex flex-col gap-xs">
                    <span className="font-label text-label-sm text-on-surface-variant">Ends</span>
                    <input
                      type="date"
                      value={termForm.endsAt}
                      onChange={(event) =>
                        setTermForm((current) => ({ ...current, endsAt: event.target.value }))
                      }
                      className={inputClass}
                    />
                  </label>
                </div>
                <label className="mt-md inline-flex cursor-pointer items-center gap-sm">
                  <input
                    type="checkbox"
                    checked={termForm.isCurrent}
                    onChange={(event) =>
                      setTermForm((current) => ({ ...current, isCurrent: event.target.checked }))
                    }
                    className="h-5 w-5 accent-primary"
                  />
                  <span className="font-body text-body-sm text-on-surface">
                    Set as the current term
                  </span>
                </label>
                <div className="mt-md flex flex-wrap gap-sm">
                  <button
                    type="submit"
                    disabled={busy === `create-term-${session.id}`}
                    className={primaryButtonClass}
                  >
                    {busy === `create-term-${session.id}` ? 'Adding…' : 'Add term'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingTermFor(null)}
                    className={secondaryButtonClass}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      ))}
    </div>
  )
}
