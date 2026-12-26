import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import type { Subject } from '../../../lib/types'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from './styles'

type SubjectForm = { name: string; code: string }
type EditingSubject = SubjectForm & { id: string }

const emptyForm: SubjectForm = { name: '', code: '' }

export function SubjectsPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const base = `/schools/${schoolId}/academic`
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [form, setForm] = useState<SubjectForm>(emptyForm)
  const [editing, setEditing] = useState<EditingSubject | null>(null)

  const subjectsQuery = useQuery({
    queryKey: ['academic', 'subjects', schoolId],
    queryFn: () => apiFetch<{ subjects: Subject[] }>(`${base}/subjects`),
  })

  async function run(key: string, action: () => Promise<void>, onDone?: () => void) {
    setError(null)
    setBusy(key)
    try {
      await action()
      onDone?.()
      await queryClient.invalidateQueries({ queryKey: ['academic', 'subjects', schoolId] })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(null)
    }
  }

  function submitCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = form.name.trim()
    if (!name) {
      setError('Subject name is required.')
      return
    }
    void run(
      'create',
      async () => {
        await apiFetch(`${base}/subjects`, {
          method: 'POST',
          body: { name, code: form.code.trim() || undefined },
        })
      },
      () => setForm(emptyForm),
    )
  }

  function submitEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing) return
    const name = editing.name.trim()
    if (!name) {
      setError('Subject name is required.')
      return
    }
    void run(
      `update-${editing.id}`,
      async () => {
        await apiFetch(`${base}/subjects/${editing.id}`, {
          method: 'PATCH',
          body: { name, code: editing.code.trim() },
        })
      },
      () => setEditing(null),
    )
  }

  function deleteSubject(item: Subject) {
    if (!window.confirm(`Delete subject "${item.name}"? This cannot be undone.`)) return
    void run(`delete-${item.id}`, async () => {
      await apiFetch(`${base}/subjects/${item.id}`, { method: 'DELETE' })
    })
  }

  const subjects = subjectsQuery.data?.subjects ?? []

  return (
    <div className="flex flex-col gap-lg">
      {error && <Alert>{error}</Alert>}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Subjects</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Add the subjects taught in your school. Short codes help on result sheets later.
        </p>

        <form
          onSubmit={submitCreate}
          className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="flex flex-col gap-xs sm:col-span-1 lg:col-span-2">
            <span className="font-label text-label-sm text-on-surface-variant">Subject name</span>
            <input
              placeholder="Mathematics"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Code (optional)</span>
            <input
              placeholder="MTH"
              value={form.code}
              onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))}
              className={inputClass}
            />
          </label>
          <button type="submit" disabled={busy === 'create'} className={primaryButtonClass}>
            {busy === 'create' ? 'Adding…' : 'Add subject'}
          </button>
        </form>
      </section>

      {subjectsQuery.isPending && (
        <div className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
          <div className="animate-pulse space-y-sm">
            <div className="h-5 w-40 rounded bg-surface-container-high" />
            <div className="h-11 w-full rounded-xl bg-surface-container-low" />
          </div>
        </div>
      )}

      {subjectsQuery.isError && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>We couldn&apos;t load subjects.</span>
            <button
              type="button"
              onClick={() => void subjectsQuery.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      )}

      {!subjectsQuery.isPending && !subjectsQuery.isError && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h3 className="font-label text-label-md text-on-surface">
            {subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'}
          </h3>

          {subjects.length === 0 ? (
            <p className="mt-sm font-body text-body-sm text-on-surface-variant">
              No subjects yet. Add your first subject above.
            </p>
          ) : (
            <ul className="mt-md flex flex-col gap-sm">
              {subjects.map((item) =>
                editing?.id === item.id ? (
                  <li key={item.id}>
                    <form
                      onSubmit={submitEdit}
                      className="rounded-xl border border-primary/30 bg-surface-container-low p-md"
                    >
                      <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
                        <label className="flex flex-col gap-xs">
                          <span className="font-label text-label-sm text-on-surface-variant">
                            Subject name
                          </span>
                          <input
                            value={editing.name}
                            onChange={(event) =>
                              setEditing({ ...editing, name: event.target.value })
                            }
                            className={inputClass}
                          />
                        </label>
                        <label className="flex flex-col gap-xs">
                          <span className="font-label text-label-sm text-on-surface-variant">Code</span>
                          <input
                            value={editing.code}
                            onChange={(event) =>
                              setEditing({ ...editing, code: event.target.value })
                            }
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
                          Save subject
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
                    <div className="flex flex-wrap items-center gap-sm">
                      <p className="font-label text-label-md text-on-surface">{item.name}</p>
                      {item.code && (
                        <span className="rounded-full bg-surface-container px-sm py-[2px] font-mono text-mono-sm text-on-surface-variant">
                          {item.code}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({ id: item.id, name: item.name, code: item.code ?? '' })
                        }
                        className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy === `delete-${item.id}`}
                        onClick={() => deleteSubject(item)}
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
