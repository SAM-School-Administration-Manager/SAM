import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { IconClose } from '../../../components/icons'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../../lib/api'
import {
  ADMISSION_STATUS_LABELS,
  ADMISSION_TRANSITIONS,
  type AdmissionApplication,
  type AdmissionClassArm,
  type AdmissionStatus,
  type AcceptAdmissionResponse,
} from '../../../lib/types'
import {
  formatDateOnly,
  formatDateTime,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from '../students/styles'
import { AcceptApplicationForm } from './AcceptApplicationForm'

export function statusBadgeClass(status: AdmissionStatus): string {
  switch (status) {
    case 'NEW':
      return 'bg-secondary/15 text-on-secondary'
    case 'UNDER_REVIEW':
      return 'bg-primary/10 text-primary'
    case 'ACCEPTED':
      return 'bg-success/10 text-success'
    case 'WAITLISTED':
      return 'bg-surface-container-high text-on-surface'
    case 'REJECTED':
      return 'bg-error/10 text-error'
  }
}

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="font-label text-label-sm uppercase text-on-surface-variant">{label}</dt>
      <dd className="mt-[2px] font-body text-body-md text-on-surface">{value || '—'}</dd>
    </div>
  )
}

export function ApplicationDetail({
  schoolId,
  applicationId,
  classes,
  onClose,
}: {
  schoolId: string
  applicationId: string
  classes: AdmissionClassArm[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const base = `/schools/${schoolId}/admissions`
  const [notesDraft, setNotesDraft] = useState<string | null>(null)
  const [classDraft, setClassDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [showAccept, setShowAccept] = useState(false)
  const [accepted, setAccepted] = useState<AcceptAdmissionResponse | null>(null)

  const query = useQuery<{ application: AdmissionApplication }>({
    queryKey: ['admission', schoolId, applicationId],
    queryFn: () => apiFetch(`${base}/${applicationId}`),
  })

  const application = query.data?.application
  const isTerminal = application?.status === 'ACCEPTED' || application?.status === 'REJECTED'

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admission', schoolId, applicationId] }),
      queryClient.invalidateQueries({ queryKey: ['admissions', schoolId] }),
    ])
  }

  async function patch(payload: Record<string, unknown>, action: string) {
    setError(null)
    setNotice(null)
    setBusy(action)
    try {
      await apiFetch(`${base}/${applicationId}`, { method: 'PATCH', body: payload })
      setNotice('Application updated.')
      await refresh()
    } catch (err) {
      if (err instanceof ApiError) {
        const details = fieldErrorsFrom(err)
        setError(
          Object.values(details)[0] || err.message || 'Could not update the application.',
        )
      } else {
        setError('Could not update the application. Please try again.')
      }
    } finally {
      setBusy(null)
    }
  }

  return (
    <section
      aria-label="Application details"
      className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
    >
      <div className="flex items-start justify-between gap-sm">
        <div>
          <p className="font-label text-label-sm uppercase text-accent">Application</p>
          <h2 className="mt-xs font-title text-title-lg text-on-surface">
            {application?.applicantName ?? 'Loading application…'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close application details"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-outline-variant text-on-surface hover:bg-surface-container-low"
        >
          <IconClose className="h-4 w-4" />
        </button>
      </div>

      {query.isError && (
        <div className="mt-md">
          <Alert>We couldn&apos;t load this application.</Alert>
        </div>
      )}

      {query.isPending && (
        <p className="mt-md font-body text-body-md text-on-surface-variant">
          Loading application details…
        </p>
      )}

      {application && (
        <>
          <div className="mt-sm flex flex-wrap items-center gap-sm">
            <span
              className={`rounded-full px-sm py-[2px] font-label text-label-sm ${statusBadgeClass(application.status)}`}
            >
              {ADMISSION_STATUS_LABELS[application.status]}
            </span>
            <span className="font-body text-body-sm text-on-surface-variant">
              Submitted {formatDateTime(application.createdAt)}
            </span>
            {application.reviewedBy && (
              <span className="font-body text-body-sm text-on-surface-variant">
                · Reviewed by {application.reviewedBy.name} on{' '}
                {formatDateOnly(application.reviewedAt)}
              </span>
            )}
          </div>

          {error && (
            <div className="mt-md">
              <Alert>{error}</Alert>
            </div>
          )}
          {notice && !showAccept && (
            <div className="mt-md">
              <Alert tone="success">{notice}</Alert>
            </div>
          )}

          {showAccept ? (
            <div className="mt-lg">
              <AcceptApplicationForm
                schoolId={schoolId}
                application={application}
                classes={classes}
                onClose={() => {
                  setShowAccept(false)
                  void refresh()
                }}
                onAccepted={(result) => {
                  setAccepted(result)
                  void refresh()
                }}
              />
            </div>
          ) : (
            <>
              {accepted && (
                <div className="mt-md flex flex-wrap items-center justify-between gap-sm rounded-xl border border-success/30 bg-success/5 p-md">
                  <p className="font-body text-body-sm text-success">
                    Admitted as {accepted.student.admissionNo}.{' '}
                    {accepted.application.convertedStudent && (
                      <Link to="/admin/students" className="underline underline-offset-2">
                        View converted student
                      </Link>
                    )}
                  </p>
                </div>
              )}

              <dl className="mt-lg grid grid-cols-1 gap-md rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md sm:grid-cols-2">
                <DetailRow label="Applicant email" value={application.applicantEmail} />
                <DetailRow label="Applicant phone" value={application.applicantPhone} />
                <DetailRow label="Guardian name" value={application.guardianName} />
                <DetailRow label="Guardian phone" value={application.guardianPhone} />
                <DetailRow label="Date of birth" value={application.dateOfBirth} />
                <DetailRow label="Gender" value={application.gender} />
                <DetailRow label="Session" value={application.session?.name} />
                <DetailRow label="Class applied" value={application.classApplied?.label} />
                <DetailRow label="Address" value={application.address} />
              </dl>

              {Object.keys(application.answers).length > 0 && (
                <div className="mt-md rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md">
                  <p className="font-label text-label-sm uppercase text-on-surface-variant">
                    Additional answers
                  </p>
                  <dl className="mt-sm grid grid-cols-1 gap-sm sm:grid-cols-2">
                    {Object.entries(application.answers).map(([key, value]) => (
                      <div key={key}>
                        <dt className="font-label text-label-sm text-on-surface-variant">{key}</dt>
                        <dd className="font-body text-body-md text-on-surface">
                          {value === null ? '—' : String(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {application.convertedStudent && (
                <div className="mt-md rounded-xl border border-success/30 bg-success/5 p-md">
                  <p className="font-label text-label-sm uppercase text-success">
                    Converted to student
                  </p>
                  <p className="mt-xs font-body text-body-sm text-on-surface">
                    {application.convertedStudent.name} ·{' '}
                    <span className="font-mono">{application.convertedStudent.admissionNo}</span>
                  </p>
                  <Link
                    to="/admin/students"
                    className="mt-xs inline-block font-label text-label-sm text-primary underline underline-offset-2"
                  >
                    Open student roster
                  </Link>
                </div>
              )}

              <div className="mt-lg flex flex-col gap-lg lg:flex-row">
                <div className="flex-1">
                  <p className="font-label text-label-md text-on-surface">Review actions</p>
                  <div className="mt-sm flex flex-wrap gap-xs">
                    {ADMISSION_TRANSITIONS[application.status].map((transition) => (
                      <button
                        key={transition.status}
                        type="button"
                        disabled={busy !== null}
                        onClick={() => {
                          if (transition.status === 'ACCEPTED') {
                            setShowAccept(true)
                            setNotice(null)
                          } else {
                            void patch({ status: transition.status }, `status-${transition.status}`)
                          }
                        }}
                        className={
                          transition.status === 'ACCEPTED'
                            ? primaryButtonClass
                            : `${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`
                        }
                      >
                        {busy === `status-${transition.status}` ? 'Updating…' : transition.label}
                      </button>
                    ))}
                    {isTerminal && (
                      <span className="font-body text-body-sm text-on-surface-variant">
                        This application is closed; notes remain editable.
                      </span>
                    )}
                  </div>

                  {!isTerminal && (
                    <div className="mt-md flex flex-wrap items-end gap-sm">
                      <label className="flex min-w-[180px] flex-1 flex-col gap-xs">
                        <span className="font-label text-label-sm text-on-surface-variant">
                          Assign / change class
                        </span>
                        <select
                          aria-label="Assigned class"
                          value={classDraft ?? application.classAppliedId ?? ''}
                          onChange={(event) => setClassDraft(event.target.value)}
                          className={inputClass}
                        >
                          <option value="">No class assigned</option>
                          {classes.map((arm) => (
                            <option key={arm.id} value={arm.id}>
                              {arm.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        disabled={busy !== null || classDraft === null}
                        onClick={() =>
                          void patch({ classAppliedId: classDraft || null }, 'class')
                        }
                        className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low disabled:opacity-50`}
                      >
                        {busy === 'class' ? 'Saving…' : 'Save class'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex-1">
                  <label htmlFor="admission-notes" className="font-label text-label-md text-on-surface">
                    Review notes
                  </label>
                  <textarea
                    id="admission-notes"
                    rows={4}
                    value={notesDraft ?? application.notes ?? ''}
                    onChange={(event) => setNotesDraft(event.target.value)}
                    placeholder="Internal notes about this applicant…"
                    className={`${inputClass} mt-xs h-auto py-sm`}
                  />
                  <button
                    type="button"
                    disabled={busy !== null || notesDraft === null}
                    onClick={() => void patch({ notes: notesDraft || null }, 'notes')}
                    className={`${secondaryButtonClass} mt-sm disabled:opacity-50`}
                  >
                    {busy === 'notes' ? 'Saving…' : 'Save notes'}
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}
