import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ReportCard } from '../../../components/results/ReportCard'
import { Alert } from '../../../components/ui/Alert'
import {
  ApiError,
  apiDownload,
  apiFetch,
  apiFetchBlob,
  saveBlob,
} from '../../../lib/api'
import { toDateInputValue } from '../../../lib/dates'
import type {
  AcademicSession,
  Broadsheet,
  ClassArm,
  ReportCard as ReportCardData,
  ScoreGrid,
} from '../../../lib/types'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../academics/styles'

type MetaForm = {
  attendancePresent: string
  attendanceTotal: string
  classTeacherRemark: string
  principalRemark: string
  nextTermStartsAt: string
}

function metaFormFromReportCard(reportCard: ReportCardData): MetaForm {
  return {
    attendancePresent:
      reportCard.summary.attendancePresent === null
        ? ''
        : String(reportCard.summary.attendancePresent),
    attendanceTotal:
      reportCard.summary.attendanceTotal === null ? '' : String(reportCard.summary.attendanceTotal),
    classTeacherRemark: reportCard.summary.classTeacherRemark ?? '',
    principalRemark: reportCard.summary.principalRemark ?? '',
    nextTermStartsAt: toDateInputValue(reportCard.summary.nextTermStartsAt),
  }
}

export function BroadsheetPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const [selectedClassId, setSelectedClassId] = useState('')
  const [selectedTermId, setSelectedTermId] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportingReportCards, setExportingReportCards] = useState(false)
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [metaForm, setMetaForm] = useState<MetaForm | null>(null)
  const [metaSaved, setMetaSaved] = useState(false)
  const [selectedSubjectId, setSelectedSubjectId] = useState('')
  const [scoreInputs, setScoreInputs] = useState<Record<string, string>>({})
  const [scoreError, setScoreError] = useState<string | null>(null)
  const [scoreSaved, setScoreSaved] = useState(false)

  const sessionsQuery = useQuery({
    queryKey: ['academic-sessions', schoolId],
    queryFn: () =>
      apiFetch<{ sessions: AcademicSession[] }>(`/schools/${schoolId}/academic/sessions`),
  })
  const classesQuery = useQuery({
    queryKey: ['academic-classes', schoolId],
    queryFn: () => apiFetch<{ classes: ClassArm[] }>(`/schools/${schoolId}/academic/classes`),
  })

  const terms = useMemo(
    () =>
      (sessionsQuery.data?.sessions ?? []).flatMap((session) =>
        session.terms.map((term) => ({
          id: term.id,
          label: `${session.name} — ${term.name}`,
          isCurrent: term.isCurrent,
          sessionId: session.id,
        })),
      ),
    [sessionsQuery.data],
  )
  const selectedTerm = terms.find((term) => term.id === selectedTermId) ?? null
  const availableClasses = useMemo(() => {
    const all = classesQuery.data?.classes ?? []
    if (!selectedTerm?.sessionId) return all
    return all.filter((classArm) => !classArm.sessionId || classArm.sessionId === selectedTerm.sessionId)
  }, [classesQuery.data, selectedTerm?.sessionId])

  useEffect(() => {
    if (!selectedTermId && terms.length > 0) {
      const current = terms.find((term) => term.isCurrent) ?? terms[0]!
      setSelectedTermId(current.id)
    }
  }, [terms, selectedTermId])

  useEffect(() => {
    if (availableClasses.length === 0) return
    if (!availableClasses.some((classArm) => classArm.id === selectedClassId)) {
      setSelectedClassId(availableClasses[0]!.id)
    }
  }, [availableClasses, selectedClassId])

  const broadsheetQuery = useQuery({
    queryKey: ['results-broadsheet', schoolId, selectedClassId, selectedTermId],
    queryFn: () =>
      apiFetch<Broadsheet>(
        `/schools/${schoolId}/results/broadsheet?classArmId=${encodeURIComponent(
          selectedClassId,
        )}&termId=${encodeURIComponent(selectedTermId)}`,
      ),
    enabled: Boolean(selectedClassId && selectedTermId),
  })

  const broadsheet = broadsheetQuery.data

  useEffect(() => {
    if (!broadsheet) return
    if (!broadsheet.subjects.some((subject) => subject.id === selectedSubjectId)) {
      setSelectedSubjectId(broadsheet.subjects[0]?.id ?? '')
    }
  }, [broadsheet, selectedSubjectId])

  useEffect(() => {
    if (selectedStudentId && selectedStudentId !== '') return
    if (broadsheet && broadsheet.students.length > 0) {
      setSelectedStudentId(broadsheet.students[0]!.studentId)
    }
  }, [broadsheet, selectedStudentId])

  const reportCardQuery = useQuery({
    queryKey: ['results-report-card', schoolId, selectedStudentId, selectedTermId],
    queryFn: () =>
      apiFetch<ReportCardData>(
        `/schools/${schoolId}/results/report-card/${selectedStudentId}?termId=${encodeURIComponent(
          selectedTermId,
        )}`,
      ),
    enabled: Boolean(selectedStudentId && selectedTermId),
  })

  useEffect(() => {
    if (reportCardQuery.data) {
      setMetaForm(metaFormFromReportCard(reportCardQuery.data))
    }
  }, [reportCardQuery.data])

  const gridQuery = useQuery({
    queryKey: [
      'results-admin-grid',
      schoolId,
      selectedClassId,
      selectedSubjectId,
      selectedTermId,
    ],
    queryFn: () =>
      apiFetch<ScoreGrid>(
        `/schools/${schoolId}/results/grid?classArmId=${encodeURIComponent(
          selectedClassId,
        )}&subjectId=${encodeURIComponent(selectedSubjectId)}&termId=${encodeURIComponent(
          selectedTermId,
        )}`,
      ),
    enabled: Boolean(selectedClassId && selectedSubjectId && selectedTermId),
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

  const invalidateBroadsheet = () => {
    void queryClient.invalidateQueries({ queryKey: ['results-broadsheet', schoolId] })
    void queryClient.invalidateQueries({ queryKey: ['results-admin-grid', schoolId] })
  }

  const processMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/schools/${schoolId}/results/process`, {
        method: 'POST',
        body: { classArmId: selectedClassId, termId: selectedTermId },
      }),
    onSuccess: () => {
      setError(null)
      setMessage('Results processed.')
      invalidateBroadsheet()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not process results.')
    },
  })

  const publishMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/schools/${schoolId}/results/publications/publish`, {
        method: 'POST',
        body: { classArmId: selectedClassId, termId: selectedTermId },
      }),
    onSuccess: () => {
      setError(null)
      setMessage('Results published.')
      invalidateBroadsheet()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not publish results.')
    },
  })

  const unpublishMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/schools/${schoolId}/results/publications/unpublish`, {
        method: 'POST',
        body: { classArmId: selectedClassId, termId: selectedTermId },
      }),
    onSuccess: () => {
      setError(null)
      setMessage('Results unpublished.')
      invalidateBroadsheet()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not unpublish results.')
    },
  })

  const metaMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => {
      const summaryId = reportCardQuery.data?.summary.id
      return apiFetch(`/schools/${schoolId}/results/summaries/${summaryId}/meta`, {
        method: 'PATCH',
        body: payload,
      })
    },
    onSuccess: () => {
      setMetaSaved(true)
      void queryClient.invalidateQueries({
        queryKey: ['results-report-card', schoolId, selectedStudentId, selectedTermId],
      })
      void queryClient.invalidateQueries({ queryKey: ['results-broadsheet', schoolId] })
    },
  })

  const saveScoresMutation = useMutation({
    mutationFn: (payload: { scores: Array<{ studentId: string; componentId: string; value: number | null }> }) =>
      apiFetch(`/schools/${schoolId}/results/scores`, {
        method: 'PUT',
        body: {
          classArmId: selectedClassId,
          subjectId: selectedSubjectId,
          termId: selectedTermId,
          scores: payload.scores,
        },
      }),
    onSuccess: () => {
      setScoreError(null)
      setScoreSaved(true)
      invalidateBroadsheet()
      void queryClient.invalidateQueries({ queryKey: ['results-report-card', schoolId] })
    },
    onError: (err) => {
      setScoreSaved(false)
      setScoreError(err instanceof ApiError ? err.message : 'Could not save scores.')
    },
  })

  async function handleExport() {
    if (!selectedClassId || !selectedTermId) return
    setExporting(true)
    setError(null)
    try {
      const download = await apiFetchBlob(
        `/schools/${schoolId}/results/broadsheet/export?classArmId=${encodeURIComponent(
          selectedClassId,
        )}&termId=${encodeURIComponent(selectedTermId)}`,
      )
      saveBlob(download, 'broadsheet.xlsx')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not export broadsheet.')
    } finally {
      setExporting(false)
    }
  }

  async function handleExportReportCards() {
    if (!selectedClassId || !selectedTermId) return
    setExportingReportCards(true)
    setError(null)
    try {
      await apiDownload(
        `/schools/${schoolId}/results/report-cards/export?classArmId=${encodeURIComponent(
          selectedClassId,
        )}&termId=${encodeURIComponent(selectedTermId)}`,
        'report-cards.xlsx',
      )
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not export report cards.')
    } finally {
      setExportingReportCards(false)
    }
  }

  function handleSaveMeta() {
    if (!metaForm || !reportCardQuery.data) return
    const present = metaForm.attendancePresent.trim() === '' ? null : Number(metaForm.attendancePresent)
    const total = metaForm.attendanceTotal.trim() === '' ? null : Number(metaForm.attendanceTotal)
    if (
      (present !== null && (!Number.isInteger(present) || present < 0)) ||
      (total !== null && (!Number.isInteger(total) || total < 0))
    ) {
      setError('Attendance values must be non-negative whole numbers.')
      return
    }
    if (present !== null && total !== null && present > total) {
      setError('Present days cannot exceed total attendance days.')
      return
    }
    setError(null)
    setMetaSaved(false)
    metaMutation.mutate({
      attendancePresent: present,
      attendanceTotal: total,
      classTeacherRemark: metaForm.classTeacherRemark.trim() || null,
      principalRemark: metaForm.principalRemark.trim() || null,
      nextTermStartsAt: metaForm.nextTermStartsAt ? `${metaForm.nextTermStartsAt}T00:00:00.000Z` : null,
    })
  }

  function handleSaveScores() {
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
          setScoreError(
            `${student.fullName} — ${component.name} must be between 0 and ${component.maxScore}.`,
          )
          return
        }
        scores.push({ studentId: student.id, componentId: component.id, value })
      }
    }
    if (scores.length === 0) {
      setScoreError('No students or components available to save.')
      return
    }
    setScoreError(null)
    setScoreSaved(false)
    saveScoresMutation.mutate({ scores })
  }

  const isPublished = broadsheet?.publication?.status === 'PUBLISHED'
  const hasSelection = Boolean(selectedClassId && selectedTermId)

  return (
    <div className="flex flex-col gap-lg">
      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Broadsheet &amp; review</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Review scores, process results, publish, edit report-card details and export the
              broadsheet.
            </p>
          </div>
          <span className="rounded-full bg-surface-container px-md py-xs font-label text-label-sm text-on-surface-variant">
            Publication status: {broadsheet?.publication?.status ?? 'NOT PROCESSED'}
          </span>
        </div>

        <div className="mt-md grid grid-cols-1 gap-md sm:grid-cols-2">
          <div className="flex flex-col gap-xs">
            <label htmlFor="results-class" className="font-label text-label-md text-on-surface">
              Class
            </label>
            <select
              id="results-class"
              value={selectedClassId}
              onChange={(event) => {
                setSelectedClassId(event.target.value)
                setSelectedStudentId('')
                setMessage(null)
                setError(null)
              }}
              className={inputClass}
            >
              <option value="">Select a class</option>
              {availableClasses.map((classArm) => (
                <option key={classArm.id} value={classArm.id}>
                  {classArm.arm ? `${classArm.level} ${classArm.arm}` : classArm.level}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-xs">
            <label htmlFor="results-term" className="font-label text-label-md text-on-surface">
              Term
            </label>
            <select
              id="results-term"
              value={selectedTermId}
              onChange={(event) => {
                setSelectedTermId(event.target.value)
                setSelectedStudentId('')
                setMessage(null)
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

        <div className="mt-md flex flex-wrap gap-sm">
          <button
            type="button"
            onClick={() => {
              setMessage(null)
              processMutation.mutate()
            }}
            disabled={!hasSelection || processMutation.isPending}
            className={secondaryButtonClass}
          >
            Process results
          </button>
          <button
            type="button"
            onClick={() => {
              setMessage(null)
              publishMutation.mutate()
            }}
            disabled={!hasSelection || publishMutation.isPending || isPublished}
            className={primaryButtonClass}
          >
            Publish results
          </button>
          <button
            type="button"
            onClick={() => {
              setMessage(null)
              unpublishMutation.mutate()
            }}
            disabled={!hasSelection || unpublishMutation.isPending || !isPublished}
            className={secondaryButtonClass}
          >
            Unpublish results
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={!hasSelection || exporting}
            className={secondaryButtonClass}
          >
            {exporting ? 'Exporting…' : 'Export broadsheet'}
          </button>
          <button
            type="button"
            onClick={() => void handleExportReportCards()}
            disabled={!hasSelection || exportingReportCards}
            className={secondaryButtonClass}
          >
            {exportingReportCards ? 'Exporting…' : 'Export report cards (Excel)'}
          </button>
        </div>

        {message && (
          <div className="mt-md">
            <Alert tone="success">{message}</Alert>
          </div>
        )}
        {error && (
          <div className="mt-md">
            <Alert>{error}</Alert>
          </div>
        )}
        {broadsheetQuery.isError && (
          <div className="mt-md">
            <Alert>We couldn&apos;t load the broadsheet for this class and term.</Alert>
          </div>
        )}
      </section>

      {broadsheet && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h3 className="font-title text-title-md text-on-surface">
            {broadsheet.classArm.label} · {broadsheet.term.name}
          </h3>
          <div className="mt-md overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                  <th className="py-2 pr-3">Admission no</th>
                  <th className="py-2 pr-3">Student</th>
                  {broadsheet.subjects.map((subject) => (
                    <th key={subject.id} className="py-2 pr-3">
                      {subject.name}
                    </th>
                  ))}
                  <th className="py-2 pr-3">Total</th>
                  <th className="py-2 pr-3">Average</th>
                  <th className="py-2 pr-3">Grade</th>
                  <th className="py-2 pr-3">Position</th>
                  <th className="py-2">Report card</th>
                </tr>
              </thead>
              <tbody>
                {broadsheet.students.map((student) => (
                  <tr key={student.studentId} className="border-b border-outline-variant/40">
                    <td className="py-2 pr-3 font-mono text-mono-sm text-on-surface-variant">
                      {student.admissionNo}
                    </td>
                    <td className="py-2 pr-3 font-label text-label-md text-on-surface">
                      {student.fullName}
                    </td>
                    {broadsheet.subjects.map((subject) => {
                      const snapshot = student.subjects.find(
                        (entry) => entry.subjectId === subject.id,
                      )
                      return (
                        <td key={subject.id} className="py-2 pr-3 font-body text-body-sm">
                          {snapshot ? `${snapshot.total}${snapshot.grade ? ` (${snapshot.grade})` : ''}` : '—'}
                        </td>
                      )
                    })}
                    <td className="py-2 pr-3 font-mono text-mono-sm">{student.total}</td>
                    <td className="py-2 pr-3 font-mono text-mono-sm">{student.average}</td>
                    <td className="py-2 pr-3 font-label text-label-md text-primary">
                      {student.grade ?? '—'}
                    </td>
                    <td className="py-2 pr-3 font-mono text-mono-sm">{student.position}</td>
                    <td className="py-2">
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(student.studentId)}
                        aria-label={`View report card for ${student.fullName}`}
                        className="font-label text-label-sm text-primary underline underline-offset-2"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {broadsheet.students.length === 0 && (
              <p className="mt-sm font-body text-body-sm text-on-surface-variant">
                No active students in this class.
              </p>
            )}
          </div>
        </section>
      )}

      {broadsheet && broadsheet.subjects.length > 0 && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h3 className="font-title text-title-md text-on-surface">Admin score entry / override</h3>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Admins can edit any subject. Overrides of existing scores are audit logged.
          </p>
          <div className="mt-md flex flex-col gap-xs sm:max-w-sm">
            <label htmlFor="override-subject" className="font-label text-label-md text-on-surface">
              Subject
            </label>
            <select
              id="override-subject"
              value={selectedSubjectId}
              onChange={(event) => {
                setSelectedSubjectId(event.target.value)
                setScoreSaved(false)
                setScoreError(null)
              }}
              className={inputClass}
            >
              {broadsheet.subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>

          {gridQuery.data && (
            <>
              {gridQuery.data.locked && (
                <div className="mt-md">
                  <Alert tone="info">
                    Results for this class and term are published and locked. Unpublish to edit
                    scores.
                  </Alert>
                </div>
              )}
              <div className="mt-md overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                      <th className="py-2 pr-3">Student</th>
                      {gridQuery.data.components.map((component) => (
                        <th key={component.id} className="py-2 pr-3">
                          {component.name} (/{component.maxScore})
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {gridQuery.data.students.map((student) => (
                      <tr key={student.id} className="border-b border-outline-variant/40">
                        <td className="py-2 pr-3 font-label text-label-md text-on-surface">
                          {student.fullName}
                        </td>
                        {gridQuery.data.components.map((component) => {
                          const key = `${student.id}:${component.id}`
                          return (
                            <td key={component.id} className="py-2 pr-3">
                              <input
                                aria-label={`Override score for ${student.fullName} ${component.name}`}
                                type="number"
                                min={0}
                                max={component.maxScore}
                                step="any"
                                disabled={gridQuery.data.locked}
                                value={scoreInputs[key] ?? ''}
                                onChange={(event) => {
                                  setScoreSaved(false)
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
              </div>
              {scoreError && (
                <div className="mt-md">
                  <Alert>{scoreError}</Alert>
                </div>
              )}
              {scoreSaved && (
                <div className="mt-md">
                  <Alert tone="success">Scores saved.</Alert>
                </div>
              )}
              <div className="mt-md flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveScores}
                  disabled={gridQuery.data.locked || saveScoresMutation.isPending}
                  className={primaryButtonClass}
                >
                  {saveScoresMutation.isPending ? 'Saving…' : 'Save scores'}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {selectedStudentId && reportCardQuery.data && (
        <div className="flex flex-col gap-lg">
          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5 print:hidden">
            <h3 className="font-title text-title-md text-on-surface">Report card details</h3>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Attendance, remarks and next term dates are editable even after publication and are
              audit logged.
            </p>
            {metaForm && (
              <div className="mt-md grid grid-cols-1 gap-md sm:grid-cols-2">
                <div className="flex flex-col gap-xs">
                  <label htmlFor="attendance-present" className="font-label text-label-md text-on-surface">
                    Attendance present
                  </label>
                  <input
                    id="attendance-present"
                    type="number"
                    min={0}
                    value={metaForm.attendancePresent}
                    onChange={(event) =>
                      setMetaForm({ ...metaForm, attendancePresent: event.target.value })
                    }
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor="attendance-total" className="font-label text-label-md text-on-surface">
                    Attendance total
                  </label>
                  <input
                    id="attendance-total"
                    type="number"
                    min={0}
                    value={metaForm.attendanceTotal}
                    onChange={(event) =>
                      setMetaForm({ ...metaForm, attendanceTotal: event.target.value })
                    }
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-col gap-xs sm:col-span-2">
                  <label htmlFor="teacher-remark" className="font-label text-label-md text-on-surface">
                    Class teacher remark
                  </label>
                  <textarea
                    id="teacher-remark"
                    rows={2}
                    value={metaForm.classTeacherRemark}
                    onChange={(event) =>
                      setMetaForm({ ...metaForm, classTeacherRemark: event.target.value })
                    }
                    className="w-full rounded-xl border border-outline-variant bg-surface px-md py-sm font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex flex-col gap-xs sm:col-span-2">
                  <label htmlFor="principal-remark" className="font-label text-label-md text-on-surface">
                    Principal remark
                  </label>
                  <textarea
                    id="principal-remark"
                    rows={2}
                    value={metaForm.principalRemark}
                    onChange={(event) =>
                      setMetaForm({ ...metaForm, principalRemark: event.target.value })
                    }
                    className="w-full rounded-xl border border-outline-variant bg-surface px-md py-sm font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor="next-term-start" className="font-label text-label-md text-on-surface">
                    Next term starts at
                  </label>
                  <input
                    id="next-term-start"
                    type="date"
                    value={metaForm.nextTermStartsAt}
                    onChange={(event) =>
                      setMetaForm({ ...metaForm, nextTermStartsAt: event.target.value })
                    }
                    className={inputClass}
                  />
                </div>
                <div className="flex items-end justify-end gap-sm">
                  <button
                    type="button"
                    onClick={handleSaveMeta}
                    disabled={metaMutation.isPending}
                    className={primaryButtonClass}
                  >
                    {metaMutation.isPending ? 'Saving…' : 'Save report card details'}
                  </button>
                </div>
              </div>
            )}
            {metaMutation.isError && (
              <div className="mt-md">
                <Alert>
                  {metaMutation.error instanceof ApiError
                    ? metaMutation.error.message
                    : 'Could not save report card details.'}
                </Alert>
              </div>
            )}
            {metaSaved && !metaMutation.isPending && (
              <div className="mt-md">
                <Alert tone="success">Report card details saved.</Alert>
              </div>
            )}
            <div className="mt-md">
              <button
                type="button"
                onClick={() => window.print()}
                className={secondaryButtonClass}
              >
                Print report card
              </button>
            </div>
          </section>
          <ReportCard reportCard={reportCardQuery.data} />
        </div>
      )}
    </div>
  )
}
