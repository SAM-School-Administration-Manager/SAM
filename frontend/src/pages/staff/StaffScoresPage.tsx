import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import type {
  AcademicSession,
  ScoreGrid,
  StaffAssignment,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import {
  inputClass,
  primaryButtonClass,
} from '../admin/academics/styles'

export function StaffScoresPage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''
  const queryClient = useQueryClient()
  const [selectedAssignmentKey, setSelectedAssignmentKey] = useState('')
  const [selectedTermId, setSelectedTermId] = useState('')
  const [scoreInputs, setScoreInputs] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const assignmentsQuery = useQuery({
    queryKey: ['staff-results-assignments', schoolId],
    queryFn: () =>
      apiFetch<{ assignments: StaffAssignment[] }>(`/schools/${schoolId}/results/assignments`),
    enabled: Boolean(schoolId),
  })
  const sessionsQuery = useQuery({
    queryKey: ['academic-sessions', schoolId],
    queryFn: () =>
      apiFetch<{ sessions: AcademicSession[] }>(`/schools/${schoolId}/academic/sessions`),
    enabled: Boolean(schoolId),
  })

  const assignments = assignmentsQuery.data?.assignments ?? []
  const terms = useMemo(
    () =>
      (sessionsQuery.data?.sessions ?? []).flatMap((session) =>
        session.terms.map((term) => ({
          id: term.id,
          label: `${session.name} — ${term.name}`,
          isCurrent: term.isCurrent,
        })),
      ),
    [sessionsQuery.data],
  )

  useEffect(() => {
    if (!selectedAssignmentKey && assignments.length > 0) {
      const first = assignments[0]!
      setSelectedAssignmentKey(`${first.classArmId}:${first.subjectId}`)
    }
  }, [assignments, selectedAssignmentKey])

  useEffect(() => {
    if (!selectedTermId && terms.length > 0) {
      const current = terms.find((term) => term.isCurrent) ?? terms[0]!
      setSelectedTermId(current.id)
    }
  }, [terms, selectedTermId])

  const selectedAssignment = assignments.find(
    (assignment) => `${assignment.classArmId}:${assignment.subjectId}` === selectedAssignmentKey,
  )

  const gridQuery = useQuery({
    queryKey: [
      'staff-score-grid',
      schoolId,
      selectedAssignment?.classArmId,
      selectedAssignment?.subjectId,
      selectedTermId,
    ],
    queryFn: () =>
      apiFetch<ScoreGrid>(
        `/schools/${schoolId}/results/grid?classArmId=${encodeURIComponent(
          selectedAssignment!.classArmId,
        )}&subjectId=${encodeURIComponent(
          selectedAssignment!.subjectId,
        )}&termId=${encodeURIComponent(selectedTermId)}`,
      ),
    enabled: Boolean(schoolId && selectedAssignment && selectedTermId),
  })

  useEffect(() => {
    if (!gridQuery.data) return
    const map: Record<string, string> = {}
    for (const student of gridQuery.data.students) {
      for (const component of gridQuery.data.components) {
        const score = gridQuery.data.scores.find(
          (entry) => entry.studentId === student.id && entry.componentId === component.id,
        )
        map[`${student.id}:${component.id}`] = score === undefined ? '' : String(score.value)
      }
    }
    setScoreInputs(map)
  }, [gridQuery.data])

  const saveMutation = useMutation({
    mutationFn: (scores: Array<{ studentId: string; componentId: string; value: number | null }>) =>
      apiFetch(`/schools/${schoolId}/results/scores`, {
        method: 'PUT',
        body: {
          classArmId: selectedAssignment!.classArmId,
          subjectId: selectedAssignment!.subjectId,
          termId: selectedTermId,
          scores,
        },
      }),
    onSuccess: () => {
      setError(null)
      setSaved(true)
      void queryClient.invalidateQueries({ queryKey: ['staff-score-grid', schoolId] })
    },
    onError: (err) => {
      setSaved(false)
      setError(err instanceof ApiError ? err.message : 'Could not save scores.')
    },
  })

  function handleSave() {
    const grid = gridQuery.data
    if (!grid) return
    const scores: Array<{ studentId: string; componentId: string; value: number | null }> = []
    for (const student of grid.students) {
      for (const component of grid.components) {
        const raw = (scoreInputs[`${student.id}:${component.id}`] ?? '').trim()
        if (raw === '') {
          scores.push({ studentId: student.id, componentId: component.id, value: null })
          continue
        }
        const value = Number(raw)
        if (!Number.isFinite(value) || value < 0 || value > component.maxScore) {
          setSaved(false)
          setError(
            `${student.fullName} — ${component.name} must be between 0 and ${component.maxScore}.`,
          )
          return
        }
        scores.push({ studentId: student.id, componentId: component.id, value })
      }
    }
    if (scores.length === 0) {
      setError('There are no students or components to save for this selection.')
      return
    }
    setError(null)
    setSaved(false)
    saveMutation.mutate(scores)
  }

  if (!activeSchool) return null

  const grid = gridQuery.data
  const locked = Boolean(grid?.locked)

  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Staff portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Score entry
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Enter and edit scores for your assigned classes, subjects and terms. Scores lock once
          results are published.
        </p>
      </div>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
          <div className="flex flex-col gap-xs">
            <label htmlFor="score-assignment" className="font-label text-label-md text-on-surface">
              Assigned class &amp; subject
            </label>
            <select
              id="score-assignment"
              value={selectedAssignmentKey}
              onChange={(event) => {
                setSelectedAssignmentKey(event.target.value)
                setSaved(false)
                setError(null)
              }}
              className={inputClass}
            >
              <option value="">Select an assignment</option>
              {assignments.map((assignment) => (
                <option
                  key={assignment.id}
                  value={`${assignment.classArmId}:${assignment.subjectId}`}
                >
                  {assignment.classLabel} — {assignment.subjectName}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-xs">
            <label htmlFor="score-term" className="font-label text-label-md text-on-surface">
              Term
            </label>
            <select
              id="score-term"
              value={selectedTermId}
              onChange={(event) => {
                setSelectedTermId(event.target.value)
                setSaved(false)
                setError(null)
              }}
              className={inputClass}
            >
              <option value="">Select a term</option>
              {terms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {assignmentsQuery.isPending || sessionsQuery.isPending ? (
          <p className="mt-md font-body text-body-sm text-on-surface-variant">Loading assignments…</p>
        ) : null}
        {assignmentsQuery.isError && (
          <div className="mt-md">
            <Alert>We couldn&apos;t load your teaching assignments.</Alert>
          </div>
        )}
        {!assignmentsQuery.isPending && assignments.length === 0 && (
          <div className="mt-md">
            <Alert tone="info">
              You have no teaching assignments yet. Ask your school administrator to assign your
              classes and subjects.
            </Alert>
          </div>
        )}
        {gridQuery.isError && (
          <div className="mt-md">
            <Alert>We couldn&apos;t load the score grid for this selection.</Alert>
          </div>
        )}
      </section>

      {grid && selectedAssignment && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <h2 className="font-title text-title-lg text-on-surface">
              {grid.classArm.label} · {grid.subject.name} · {grid.term.name}
            </h2>
            {locked && (
              <span className="rounded-full bg-surface-container px-md py-xs font-label text-label-sm text-on-surface-variant">
                Published &amp; locked
              </span>
            )}
          </div>

          {locked && (
            <div className="mt-md">
              <Alert tone="info">
                Results for this class and term are published. Scores are locked and cannot be
                edited.
              </Alert>
            </div>
          )}

          {grid.components.length === 0 ? (
            <div className="mt-md">
              <Alert tone="info">
                Assessment components have not been configured yet. Ask your administrator to set
                them up.
              </Alert>
            </div>
          ) : (
            <>
              <div className="mt-md overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                      <th className="py-2 pr-3">Student</th>
                      <th className="py-2 pr-3">Admission no</th>
                      {grid.components.map((component) => (
                        <th key={component.id} className="py-2 pr-3">
                          {component.name} (/{component.maxScore})
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {grid.students.map((student) => (
                      <tr key={student.id} className="border-b border-outline-variant/40">
                        <td className="py-2 pr-3 font-label text-label-md text-on-surface">
                          {student.fullName}
                        </td>
                        <td className="py-2 pr-3 font-mono text-mono-sm text-on-surface-variant">
                          {student.admissionNo}
                        </td>
                        {grid.components.map((component) => {
                          const key = `${student.id}:${component.id}`
                          return (
                            <td key={component.id} className="py-2 pr-3">
                              <input
                                aria-label={`${student.fullName} ${component.name}`}
                                type="number"
                                min={0}
                                max={component.maxScore}
                                step="any"
                                disabled={locked}
                                value={scoreInputs[key] ?? ''}
                                onChange={(event) => {
                                  setSaved(false)
                                  setScoreInputs((current) => ({
                                    ...current,
                                    [key]: event.target.value,
                                  }))
                                }}
                                className={`${inputClass} max-w-[110px]`}
                              />
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {grid.students.length === 0 && (
                  <p className="mt-sm font-body text-body-sm text-on-surface-variant">
                    No active students in this class.
                  </p>
                )}
              </div>

              {error && (
                <div className="mt-md">
                  <Alert>{error}</Alert>
                </div>
              )}
              {saveMutation.isError && !error && (
                <div className="mt-md">
                  <Alert>
                    {saveMutation.error instanceof ApiError
                      ? saveMutation.error.message
                      : 'Could not save scores.'}
                  </Alert>
                </div>
              )}
              {saved && !saveMutation.isPending && (
                <div className="mt-md">
                  <Alert tone="success">Scores saved.</Alert>
                </div>
              )}

              <div className="mt-md flex justify-end">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={locked || saveMutation.isPending}
                  className={primaryButtonClass}
                >
                  {saveMutation.isPending ? 'Saving…' : 'Save scores'}
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  )
}
