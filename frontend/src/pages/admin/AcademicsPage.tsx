import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import type { AcademicSession, ClassArm, Subject, Term } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

function dateInput(value: string | null): string {
  return value ? value.slice(0, 10) : ''
}

function formatDate(value: string | null): string {
  if (!value) return 'Not set'
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
  } catch {
    return value
  }
}

export function AcademicsPage() {
  const { activeSchool } = useAuth()
  const queryClient = useQueryClient()
  const schoolId = activeSchool?.id ?? ''

  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const sessionsQuery = useQuery({
    queryKey: ['sessions', schoolId],
    queryFn: () => apiFetch<AcademicSession[]>(`/schools/${schoolId}/academics/sessions`),
    enabled: Boolean(schoolId),
  })
  const termsQuery = useQuery({
    queryKey: ['terms', schoolId],
    queryFn: () => apiFetch<Term[]>(`/schools/${schoolId}/academics/terms`),
    enabled: Boolean(schoolId),
  })
  const classArmsQuery = useQuery({
    queryKey: ['class-arms', schoolId],
    queryFn: () => apiFetch<ClassArm[]>(`/schools/${schoolId}/academics/class-arms`),
    enabled: Boolean(schoolId),
  })
  const subjectsQuery = useQuery({
    queryKey: ['subjects', schoolId],
    queryFn: () => apiFetch<Subject[]>(`/schools/${schoolId}/academics/subjects`),
    enabled: Boolean(schoolId),
  })

  const [sessionName, setSessionName] = useState('')
  const [sessionStart, setSessionStart] = useState('')
  const [sessionEnd, setSessionEnd] = useState('')
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null)
  const [editSessionName, setEditSessionName] = useState('')
  const [editSessionStart, setEditSessionStart] = useState('')
  const [editSessionEnd, setEditSessionEnd] = useState('')

  const [termSessionId, setTermSessionId] = useState('')
  const [termName, setTermName] = useState('')
  const [termStart, setTermStart] = useState('')
  const [termEnd, setTermEnd] = useState('')
  const [termCurrent, setTermCurrent] = useState(false)
  const [editingTermId, setEditingTermId] = useState<string | null>(null)
  const [editTermSessionId, setEditTermSessionId] = useState('')
  const [editTermName, setEditTermName] = useState('')
  const [editTermStart, setEditTermStart] = useState('')
  const [editTermEnd, setEditTermEnd] = useState('')

  const [classLevel, setClassLevel] = useState('')
  const [classArm, setClassArm] = useState('')
  const [editingClassId, setEditingClassId] = useState<string | null>(null)
  const [editClassLevel, setEditClassLevel] = useState('')
  const [editClassArm, setEditClassArm] = useState('')
  const [attachSelection, setAttachSelection] = useState<Record<string, string>>({})

  const [subjectName, setSubjectName] = useState('')
  const [subjectCode, setSubjectCode] = useState('')
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null)
  const [editSubjectName, setEditSubjectName] = useState('')
  const [editSubjectCode, setEditSubjectCode] = useState('')

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  if (!activeSchool) return null

  async function runAction(
    action: () => Promise<unknown>,
    successMessage: string,
    invalidate: string[],
  ) {
    setError(null)
    setNotice(null)
    setFieldErrors({})
    setBusy(true)
    try {
      await action()
      await Promise.all(
        invalidate.map((key) => queryClient.invalidateQueries({ queryKey: [key, schoolId] })),
      )
      setNotice(successMessage)
      return true
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = fieldErrorsFrom(caught)
        if (Object.keys(details).length > 0) setFieldErrors(details)
        setError(caught.message)
      } else {
        setError('Something went wrong. Check your connection and try again.')
      }
      return false
    } finally {
      setBusy(false)
    }
  }

  async function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!sessionName.trim()) {
      setFieldErrors({ name: 'Session name is required' })
      return
    }
    const ok = await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/sessions`, {
          method: 'POST',
          body: {
            name: sessionName.trim(),
            ...(sessionStart ? { startDate: sessionStart } : {}),
            ...(sessionEnd ? { endDate: sessionEnd } : {}),
          },
        }),
      'Session created.',
      ['sessions', 'terms'],
    )
    if (ok) {
      setSessionName('')
      setSessionStart('')
      setSessionEnd('')
    }
  }

  async function saveSession(sessionId: string) {
    if (!editSessionName.trim()) return
    const ok = await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/sessions/${sessionId}`, {
          method: 'PATCH',
          body: {
            name: editSessionName.trim(),
            ...(editSessionStart ? { startDate: editSessionStart } : {}),
            ...(editSessionEnd ? { endDate: editSessionEnd } : {}),
          },
        }),
      'Session updated.',
      ['sessions', 'terms'],
    )
    if (ok) setEditingSessionId(null)
  }

  async function deleteSession(sessionId: string, name: string) {
    if (!window.confirm(`Delete session "${name}" and its terms?`)) return
    await runAction(
      () => apiFetch(`/schools/${schoolId}/academics/sessions/${sessionId}`, { method: 'DELETE' }),
      'Session deleted.',
      ['sessions', 'terms'],
    )
  }

  async function createTerm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!termSessionId || !termName.trim()) {
      setFieldErrors({
        ...(termSessionId ? {} : { sessionId: 'Choose a session' }),
        ...(termName.trim() ? {} : { name: 'Term name is required' }),
      })
      return
    }
    const ok = await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/terms`, {
          method: 'POST',
          body: {
            sessionId: termSessionId,
            name: termName.trim(),
            isCurrent: termCurrent,
            ...(termStart ? { startDate: termStart } : {}),
            ...(termEnd ? { endDate: termEnd } : {}),
          },
        }),
      'Term added.',
      ['terms', 'sessions'],
    )
    if (ok) {
      setTermName('')
      setTermStart('')
      setTermEnd('')
      setTermCurrent(false)
    }
  }

  async function saveTerm(termId: string) {
    if (!editTermSessionId || !editTermName.trim()) return
    const ok = await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/terms/${termId}`, {
          method: 'PATCH',
          body: {
            sessionId: editTermSessionId,
            name: editTermName.trim(),
            ...(editTermStart ? { startDate: editTermStart } : {}),
            ...(editTermEnd ? { endDate: editTermEnd } : {}),
          },
        }),
      'Term updated.',
      ['terms', 'sessions'],
    )
    if (ok) setEditingTermId(null)
  }

  async function setCurrentTerm(termId: string) {
    await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/terms/${termId}/current`, { method: 'POST' }),
      'Current term updated.',
      ['terms', 'sessions'],
    )
  }

  async function deleteTerm(termId: string, name: string) {
    if (!window.confirm(`Delete term "${name}"?`)) return
    await runAction(
      () => apiFetch(`/schools/${schoolId}/academics/terms/${termId}`, { method: 'DELETE' }),
      'Term deleted.',
      ['terms', 'sessions'],
    )
  }

  async function createClassArm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!classLevel.trim() || !classArm.trim()) {
      setFieldErrors({
        ...(classLevel.trim() ? {} : { level: 'Level is required' }),
        ...(classArm.trim() ? {} : { arm: 'Arm is required' }),
      })
      return
    }
    const ok = await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/class-arms`, {
          method: 'POST',
          body: { level: classLevel.trim(), arm: classArm.trim() },
        }),
      'Class arm added.',
      ['class-arms'],
    )
    if (ok) {
      setClassLevel('')
      setClassArm('')
    }
  }

  async function saveClassArm(classId: string) {
    if (!editClassLevel.trim() || !editClassArm.trim()) return
    const ok = await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/class-arms/${classId}`, {
          method: 'PATCH',
          body: { level: editClassLevel.trim(), arm: editClassArm.trim() },
        }),
      'Class arm updated.',
      ['class-arms'],
    )
    if (ok) setEditingClassId(null)
  }

  async function deleteClassArm(classId: string, label: string) {
    if (!window.confirm(`Delete class arm "${label}"?`)) return
    await runAction(
      () => apiFetch(`/schools/${schoolId}/academics/class-arms/${classId}`, { method: 'DELETE' }),
      'Class arm deleted.',
      ['class-arms'],
    )
  }

  async function attachSubject(classId: string) {
    const subjectId = attachSelection[classId]
    if (!subjectId) return
    const ok = await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/class-arms/${classId}/subjects`, {
          method: 'POST',
          body: { subjectId },
        }),
      'Subject attached.',
      ['class-arms'],
    )
    if (ok) setAttachSelection((current) => ({ ...current, [classId]: '' }))
  }

  async function detachSubject(classId: string, subjectId: string) {
    await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/class-arms/${classId}/subjects/${subjectId}`, {
          method: 'DELETE',
        }),
      'Subject removed from class arm.',
      ['class-arms'],
    )
  }

  async function createSubject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!subjectName.trim()) {
      setFieldErrors({ name: 'Subject name is required' })
      return
    }
    const ok = await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/subjects`, {
          method: 'POST',
          body: { name: subjectName.trim(), ...(subjectCode.trim() ? { code: subjectCode.trim() } : {}) },
        }),
      'Subject added.',
      ['subjects'],
    )
    if (ok) {
      setSubjectName('')
      setSubjectCode('')
    }
  }

  async function saveSubject(subjectId: string) {
    if (!editSubjectName.trim()) return
    const ok = await runAction(
      () =>
        apiFetch(`/schools/${schoolId}/academics/subjects/${subjectId}`, {
          method: 'PATCH',
          body: {
            name: editSubjectName.trim(),
            ...(editSubjectCode.trim() ? { code: editSubjectCode.trim() } : {}),
          },
        }),
      'Subject updated.',
      ['subjects', 'class-arms'],
    )
    if (ok) setEditingSubjectId(null)
  }

  async function deleteSubject(subjectId: string, name: string) {
    if (!window.confirm(`Delete subject "${name}"?`)) return
    await runAction(
      () => apiFetch(`/schools/${schoolId}/academics/subjects/${subjectId}`, { method: 'DELETE' }),
      'Subject deleted.',
      ['subjects', 'class-arms'],
    )
  }

  const sessions = sessionsQuery.data ?? []
  const terms = termsQuery.data ?? []
  const classArms = classArmsQuery.data ?? []
  const subjects = subjectsQuery.data ?? []
  const loading = sessionsQuery.isPending || termsQuery.isPending || classArmsQuery.isPending || subjectsQuery.isPending
  const loadError = sessionsQuery.error ?? termsQuery.error ?? classArmsQuery.error ?? subjectsQuery.error

  const inputClass =
    'h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary'

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Academics</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Sessions, terms, classes &amp; subjects
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Set up the academic structure that records, results and assignments depend on.
        </p>
      </div>

      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {loadError && (
        <Alert>
          We couldn&apos;t load your academic setup. Refresh the page to try again.
        </Alert>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-lg lg:grid-cols-2" aria-label="Loading academics">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="h-56 animate-pulse rounded-2xl bg-surface-container-low" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-lg lg:grid-cols-2">
            <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
              <h2 className="font-title text-title-lg text-on-surface">Academic sessions</h2>
              <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                Sessions group terms, e.g. 2026/2027.
              </p>

              <form onSubmit={createSession} noValidate className="mt-md flex flex-col gap-sm sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="session-name" className="font-label text-label-sm text-on-surface-variant">
                    Session name
                  </label>
                  <input
                    id="session-name"
                    value={sessionName}
                    onChange={(event) => setSessionName(event.target.value)}
                    placeholder="2026/2027"
                    className={`mt-xs ${inputClass}`}
                  />
                  {fieldErrors.name && (
                    <p className="mt-xs font-body text-body-sm text-error">{fieldErrors.name}</p>
                  )}
                </div>
                <div>
                  <label htmlFor="session-start" className="font-label text-label-sm text-on-surface-variant">
                    Start
                  </label>
                  <input
                    id="session-start"
                    type="date"
                    value={sessionStart}
                    onChange={(event) => setSessionStart(event.target.value)}
                    className={`mt-xs ${inputClass}`}
                  />
                </div>
                <div>
                  <label htmlFor="session-end" className="font-label text-label-sm text-on-surface-variant">
                    End
                  </label>
                  <input
                    id="session-end"
                    type="date"
                    value={sessionEnd}
                    onChange={(event) => setSessionEnd(event.target.value)}
                    className={`mt-xs ${inputClass}`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover disabled:opacity-60"
                >
                  Add
                </button>
              </form>

              {sessions.length === 0 ? (
                <p className="mt-lg font-body text-body-sm text-on-surface-variant">No sessions yet.</p>
              ) : (
                <ul className="mt-lg flex flex-col gap-sm">
                  {sessions.map((session) => (
                    <li
                      key={session.id}
                      className="rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                    >
                      {editingSessionId === session.id ? (
                        <div className="flex flex-col gap-sm">
                          <input
                            aria-label="Edit session name"
                            value={editSessionName}
                            onChange={(event) => setEditSessionName(event.target.value)}
                            className={inputClass}
                          />
                          <div className="flex flex-wrap gap-sm">
                            <input
                              aria-label="Edit session start date"
                              type="date"
                              value={editSessionStart}
                              onChange={(event) => setEditSessionStart(event.target.value)}
                              className={inputClass}
                            />
                            <input
                              aria-label="Edit session end date"
                              type="date"
                              value={editSessionEnd}
                              onChange={(event) => setEditSessionEnd(event.target.value)}
                              className={inputClass}
                            />
                          </div>
                          <div className="flex gap-sm">
                            <button
                              type="button"
                              onClick={() => void saveSession(session.id)}
                              disabled={busy}
                              className="font-label text-label-md text-primary hover:underline disabled:opacity-60"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSessionId(null)}
                              className="font-label text-label-md text-on-surface-variant hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-sm">
                          <div>
                            <p className="font-label text-label-md text-on-surface">{session.name}</p>
                            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                              {formatDate(session.startDate)} – {formatDate(session.endDate)}
                            </p>
                          </div>
                          <div className="flex items-center gap-md">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSessionId(session.id)
                                setEditSessionName(session.name)
                                setEditSessionStart(dateInput(session.startDate))
                                setEditSessionEnd(dateInput(session.endDate))
                              }}
                              className="font-label text-label-sm text-primary hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteSession(session.id, session.name)}
                              disabled={busy}
                              className="font-label text-label-sm text-error hover:underline disabled:opacity-60"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
              <h2 className="font-title text-title-lg text-on-surface">Terms</h2>
              <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                Mark one term as current for the whole school.
              </p>

              {sessions.length === 0 ? (
                <p className="mt-md font-body text-body-sm text-on-surface-variant">
                  Add an academic session first, then create its terms.
                </p>
              ) : (
                <form onSubmit={createTerm} noValidate className="mt-md flex flex-col gap-sm">
                  <div className="grid grid-cols-1 gap-sm sm:grid-cols-2">
                    <div>
                      <label htmlFor="term-session" className="font-label text-label-sm text-on-surface-variant">
                        Session
                      </label>
                      <select
                        id="term-session"
                        value={termSessionId}
                        onChange={(event) => setTermSessionId(event.target.value)}
                        className={`mt-xs ${inputClass}`}
                      >
                        <option value="">Choose a session</option>
                        {sessions.map((session) => (
                          <option key={session.id} value={session.id}>
                            {session.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="term-name" className="font-label text-label-sm text-on-surface-variant">
                        Term name
                      </label>
                      <input
                        id="term-name"
                        value={termName}
                        onChange={(event) => setTermName(event.target.value)}
                        placeholder="First Term"
                        className={`mt-xs ${inputClass}`}
                      />
                    </div>
                    <div>
                      <label htmlFor="term-start" className="font-label text-label-sm text-on-surface-variant">
                        Start
                      </label>
                      <input
                        id="term-start"
                        type="date"
                        value={termStart}
                        onChange={(event) => setTermStart(event.target.value)}
                        className={`mt-xs ${inputClass}`}
                      />
                    </div>
                    <div>
                      <label htmlFor="term-end" className="font-label text-label-sm text-on-surface-variant">
                        End
                      </label>
                      <input
                        id="term-end"
                        type="date"
                        value={termEnd}
                        onChange={(event) => setTermEnd(event.target.value)}
                        className={`mt-xs ${inputClass}`}
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-sm font-body text-body-sm text-on-surface-variant">
                    <input
                      type="checkbox"
                      checked={termCurrent}
                      onChange={(event) => setTermCurrent(event.target.checked)}
                      className="h-4 w-4 accent-[var(--color-secondary)]"
                    />
                    Set as current term
                  </label>
                  <div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex h-11 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover disabled:opacity-60"
                    >
                      Add term
                    </button>
                  </div>
                </form>
              )}

              {terms.length === 0 ? (
                <p className="mt-lg font-body text-body-sm text-on-surface-variant">No terms yet.</p>
              ) : (
                <ul className="mt-lg flex flex-col gap-sm">
                  {terms.map((term) => (
                    <li
                      key={term.id}
                      className="rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                    >
                      {editingTermId === term.id ? (
                        <div className="flex flex-col gap-sm">
                          <select
                            aria-label="Edit term session"
                            value={editTermSessionId}
                            onChange={(event) => setEditTermSessionId(event.target.value)}
                            className={inputClass}
                          >
                            {sessions.map((session) => (
                              <option key={session.id} value={session.id}>
                                {session.name}
                              </option>
                            ))}
                          </select>
                          <input
                            aria-label="Edit term name"
                            value={editTermName}
                            onChange={(event) => setEditTermName(event.target.value)}
                            className={inputClass}
                          />
                          <div className="flex flex-wrap gap-sm">
                            <input
                              aria-label="Edit term start date"
                              type="date"
                              value={editTermStart}
                              onChange={(event) => setEditTermStart(event.target.value)}
                              className={inputClass}
                            />
                            <input
                              aria-label="Edit term end date"
                              type="date"
                              value={editTermEnd}
                              onChange={(event) => setEditTermEnd(event.target.value)}
                              className={inputClass}
                            />
                          </div>
                          <div className="flex gap-sm">
                            <button
                              type="button"
                              onClick={() => void saveTerm(term.id)}
                              disabled={busy}
                              className="font-label text-label-md text-primary hover:underline disabled:opacity-60"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTermId(null)}
                              className="font-label text-label-md text-on-surface-variant hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-sm">
                          <div>
                            <div className="flex flex-wrap items-center gap-sm">
                              <p className="font-label text-label-md text-on-surface">{term.name}</p>
                              {term.isCurrent && (
                                <span className="rounded-full bg-success/10 px-sm py-[2px] font-label text-[11px] uppercase text-success">
                                  Current
                                </span>
                              )}
                            </div>
                            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                              {term.session?.name ?? sessions.find((s) => s.id === term.sessionId)?.name} ·{' '}
                              {formatDate(term.startDate)} – {formatDate(term.endDate)}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-md">
                            {!term.isCurrent && (
                              <button
                                type="button"
                                onClick={() => void setCurrentTerm(term.id)}
                                disabled={busy}
                                className="font-label text-label-sm text-primary hover:underline disabled:opacity-60"
                              >
                                Set current
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTermId(term.id)
                                setEditTermSessionId(term.sessionId)
                                setEditTermName(term.name)
                                setEditTermStart(dateInput(term.startDate))
                                setEditTermEnd(dateInput(term.endDate))
                              }}
                              className="font-label text-label-sm text-primary hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteTerm(term.id, term.name)}
                              disabled={busy}
                              className="font-label text-label-sm text-error hover:underline disabled:opacity-60"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
              <h2 className="font-title text-title-lg text-on-surface">Class arms</h2>
              <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                Classes students belong to, e.g. JSS 1 A or SS 3 Arts.
              </p>

              <form onSubmit={createClassArm} noValidate className="mt-md flex flex-col gap-sm sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="class-level" className="font-label text-label-sm text-on-surface-variant">
                    Level
                  </label>
                  <input
                    id="class-level"
                    value={classLevel}
                    onChange={(event) => setClassLevel(event.target.value)}
                    placeholder="SS 3"
                    className={`mt-xs ${inputClass}`}
                  />
                </div>
                <div className="flex-1">
                  <label htmlFor="class-arm" className="font-label text-label-sm text-on-surface-variant">
                    Arm
                  </label>
                  <input
                    id="class-arm"
                    value={classArm}
                    onChange={(event) => setClassArm(event.target.value)}
                    placeholder="A"
                    className={`mt-xs ${inputClass}`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover disabled:opacity-60"
                >
                  Add
                </button>
              </form>

              {classArms.length === 0 ? (
                <p className="mt-lg font-body text-body-sm text-on-surface-variant">No class arms yet.</p>
              ) : (
                <ul className="mt-lg flex flex-col gap-sm">
                  {classArms.map((item) => {
                    const label = `${item.level} ${item.arm}`
                    const attachedIds = new Set(item.subjects.map((entry) => entry.subjectId))
                    const available = subjects.filter((subject) => !attachedIds.has(subject.id))
                    return (
                      <li
                        key={item.id}
                        className="rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                      >
                        {editingClassId === item.id ? (
                          <div className="flex flex-col gap-sm">
                            <div className="flex flex-wrap gap-sm">
                              <input
                                aria-label="Edit class level"
                                value={editClassLevel}
                                onChange={(event) => setEditClassLevel(event.target.value)}
                                className={inputClass}
                              />
                              <input
                                aria-label="Edit class arm"
                                value={editClassArm}
                                onChange={(event) => setEditClassArm(event.target.value)}
                                className={inputClass}
                              />
                            </div>
                            <div className="flex gap-sm">
                              <button
                                type="button"
                                onClick={() => void saveClassArm(item.id)}
                                disabled={busy}
                                className="font-label text-label-md text-primary hover:underline disabled:opacity-60"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingClassId(null)}
                                className="font-label text-label-md text-on-surface-variant hover:underline"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-sm">
                            <p className="font-label text-label-md text-on-surface">{label}</p>
                            <div className="flex items-center gap-md">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingClassId(item.id)
                                  setEditClassLevel(item.level)
                                  setEditClassArm(item.arm)
                                }}
                                className="font-label text-label-sm text-primary hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteClassArm(item.id, label)}
                                disabled={busy}
                                className="font-label text-label-sm text-error hover:underline disabled:opacity-60"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="mt-md border-t border-outline-variant/60 pt-md">
                          <p className="font-label text-label-sm uppercase text-on-surface-variant">
                            Subjects
                          </p>
                          {item.subjects.length === 0 ? (
                            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                              No subjects attached yet.
                            </p>
                          ) : (
                            <div className="mt-xs flex flex-wrap gap-xs">
                              {item.subjects.map((entry) => (
                                <span
                                  key={entry.id}
                                  className="inline-flex items-center gap-xs rounded-full bg-surface-container-high px-sm py-xs font-label text-label-sm text-on-surface"
                                >
                                  {entry.subject.name}
                                  <button
                                    type="button"
                                    onClick={() => void detachSubject(item.id, entry.subjectId)}
                                    disabled={busy}
                                    aria-label={`Remove ${entry.subject.name} from ${label}`}
                                    className="text-on-surface-variant hover:text-error disabled:opacity-60"
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="mt-sm flex flex-wrap items-center gap-sm">
                            <select
                              aria-label={`Add subject to ${label}`}
                              value={attachSelection[item.id] ?? ''}
                              onChange={(event) =>
                                setAttachSelection((current) => ({
                                  ...current,
                                  [item.id]: event.target.value,
                                }))
                              }
                              disabled={available.length === 0}
                              className="h-10 rounded-xl border border-outline-variant bg-surface px-md font-body text-body-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
                            >
                              <option value="">
                                {subjects.length === 0
                                  ? 'Add subjects first'
                                  : available.length === 0
                                    ? 'All subjects attached'
                                    : 'Choose a subject'}
                              </option>
                              {available.map((subject) => (
                                <option key={subject.id} value={subject.id}>
                                  {subject.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => void attachSubject(item.id)}
                              disabled={busy || !attachSelection[item.id]}
                              className="inline-flex h-10 items-center justify-center rounded-full border border-outline-variant px-md font-label text-label-sm text-primary hover:bg-surface-container disabled:opacity-60"
                            >
                              Attach
                            </button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
              <h2 className="font-title text-title-lg text-on-surface">Subjects</h2>
              <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                Subject catalogue for your school.
              </p>

              <form onSubmit={createSubject} noValidate className="mt-md flex flex-col gap-sm sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="subject-name" className="font-label text-label-sm text-on-surface-variant">
                    Subject name
                  </label>
                  <input
                    id="subject-name"
                    value={subjectName}
                    onChange={(event) => setSubjectName(event.target.value)}
                    placeholder="Mathematics"
                    className={`mt-xs ${inputClass}`}
                  />
                </div>
                <div className="sm:w-32">
                  <label htmlFor="subject-code" className="font-label text-label-sm text-on-surface-variant">
                    Code
                  </label>
                  <input
                    id="subject-code"
                    value={subjectCode}
                    onChange={(event) => setSubjectCode(event.target.value)}
                    placeholder="MTH"
                    className={`mt-xs ${inputClass}`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover disabled:opacity-60"
                >
                  Add
                </button>
              </form>

              {subjects.length === 0 ? (
                <p className="mt-lg font-body text-body-sm text-on-surface-variant">No subjects yet.</p>
              ) : (
                <ul className="mt-lg flex flex-col gap-sm">
                  {subjects.map((subject) => (
                    <li
                      key={subject.id}
                      className="rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                    >
                      {editingSubjectId === subject.id ? (
                        <div className="flex flex-col gap-sm">
                          <div className="flex flex-wrap gap-sm">
                            <input
                              aria-label="Edit subject name"
                              value={editSubjectName}
                              onChange={(event) => setEditSubjectName(event.target.value)}
                              className={inputClass}
                            />
                            <input
                              aria-label="Edit subject code"
                              value={editSubjectCode}
                              onChange={(event) => setEditSubjectCode(event.target.value)}
                              className={inputClass}
                            />
                          </div>
                          <div className="flex gap-sm">
                            <button
                              type="button"
                              onClick={() => void saveSubject(subject.id)}
                              disabled={busy}
                              className="font-label text-label-md text-primary hover:underline disabled:opacity-60"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSubjectId(null)}
                              className="font-label text-label-md text-on-surface-variant hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-sm">
                          <div>
                            <p className="font-label text-label-md text-on-surface">
                              {subject.name}
                              {subject.code && (
                                <span className="ml-sm font-mono text-mono-sm text-on-surface-variant">
                                  {subject.code}
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-md">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSubjectId(subject.id)
                                setEditSubjectName(subject.name)
                                setEditSubjectCode(subject.code ?? '')
                              }}
                              className="font-label text-label-sm text-primary hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteSubject(subject.id, subject.name)}
                              disabled={busy}
                              className="font-label text-label-sm text-error hover:underline disabled:opacity-60"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
