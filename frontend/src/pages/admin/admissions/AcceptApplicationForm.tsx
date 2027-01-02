import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { IconCopy } from '../../../components/icons'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../../lib/api'
import type {
  AcceptAdmissionResponse,
  AdmissionApplication,
  AdmissionClassArm,
} from '../../../lib/types'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../students/styles'

export function AcceptApplicationForm({
  schoolId,
  application,
  classes,
  onClose,
  onAccepted,
}: {
  schoolId: string
  application: AdmissionApplication
  classes: AdmissionClassArm[]
  onClose: () => void
  onAccepted: (result: AcceptAdmissionResponse) => void
}) {
  const [admissionNo, setAdmissionNo] = useState('')
  const [classArmId, setClassArmId] = useState(application.classAppliedId ?? '')
  const [initialPassword, setInitialPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)
  const [result, setResult] = useState<AcceptAdmissionResponse | null>(null)
  const eligibleClasses = application.sessionId
    ? classes.filter((arm) => !arm.sessionId || arm.sessionId === application.sessionId)
    : classes

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setFieldErrors({})

    if (!application.applicantPhone && !initialPassword.trim()) {
      setFieldErrors({
        initialPassword:
          'Applicant phone is missing. Provide an initial password or collect a phone number before accepting.',
      })
      setError('An initial password is required when the applicant has no phone number.')
      return
    }

    const body: Record<string, unknown> = {}
    if (admissionNo.trim()) body.admissionNo = admissionNo.trim()
    if (classArmId) body.classArmId = classArmId
    else body.classArmId = null
    if (initialPassword) body.initialPassword = initialPassword

    setBusy(true)
    try {
      const response = await apiFetch<AcceptAdmissionResponse>(
        `/schools/${schoolId}/admissions/${application.id}/accept`,
        { method: 'POST', body },
      )
      setResult(response)
      onAccepted(response)
    } catch (err) {
      if (err instanceof ApiError) {
        const details = fieldErrorsFrom(err)
        setFieldErrors(details)
        setError(
          details.initialPassword ||
            details.admissionNo ||
            details.classArmId ||
            err.message,
        )
      } else {
        setError('Could not accept this application. Please try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function copyPassword() {
    if (!result) return
    try {
      await navigator.clipboard.writeText(result.initialPassword)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  if (result) {
    return (
      <div className="rounded-2xl border border-success/40 bg-surface p-lg shadow-sm shadow-primary/5">
        <Alert tone="success">
          <p className="font-label text-label-md">
            {application.applicantName} has been admitted as a student.
          </p>
        </Alert>
        <dl className="mt-lg grid grid-cols-1 gap-md sm:grid-cols-2">
          <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low p-md">
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">
              Admission number (login username)
            </dt>
            <dd className="mt-xs font-mono text-title-md text-on-surface">
              {result.student.admissionNo}
            </dd>
          </div>
          <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low p-md">
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">
              Initial password
            </dt>
            <dd className="mt-xs flex flex-wrap items-center gap-sm">
              <span className="font-mono text-title-md text-on-surface">
                {result.initialPassword}
              </span>
              <button
                type="button"
                onClick={() => void copyPassword()}
                className="inline-flex items-center gap-xs rounded-full border border-outline-variant bg-surface px-sm py-[2px] font-label text-label-sm text-primary hover:bg-surface-container-low"
              >
                <IconCopy className="h-3.5 w-3.5" />
                {copied ? 'Copied' : 'Copy'}
              </button>
            </dd>
          </div>
        </dl>
        <p className="mt-md font-body text-body-sm text-on-surface-variant">
          This credential is only shown now. On first login the student is required to change the
          password and verify a recovery channel before accessing the portal.
        </p>
        <div className="mt-md flex flex-wrap gap-sm">
          <Link to="/admin/students" className={primaryButtonClass}>
            View student roster
          </Link>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Close
          </button>
        </div>
      </div>
    )
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
      className="rounded-2xl border border-secondary/40 bg-surface p-lg shadow-sm shadow-primary/5"
    >
      <h3 className="font-title text-title-md text-on-surface">
        Accept and create student record
      </h3>
      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
        Accepting {application.applicantName} creates their student account and login credentials.
        {application.applicantPhone
          ? ` The initial password defaults to their phone number (${application.applicantPhone}).`
          : ' No applicant phone is on file — supply an initial password below.'}
      </p>

      {error && (
        <div className="mt-md">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="mt-lg grid grid-cols-1 gap-md sm:grid-cols-2">
        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">
            Admission number <span className="font-body text-body-sm text-on-surface-variant">(optional)</span>
          </span>
          <input
            type="text"
            value={admissionNo}
            onChange={(event) => setAdmissionNo(event.target.value)}
            placeholder="Auto-generated if left blank"
            aria-invalid={fieldErrors.admissionNo ? true : undefined}
            className={`${inputClass} ${fieldErrors.admissionNo ? 'border-error' : ''}`}
          />
          {fieldErrors.admissionNo && (
            <span className="font-body text-body-sm text-error">{fieldErrors.admissionNo}</span>
          )}
        </label>

        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">Assign class</span>
          <select
            value={classArmId}
            onChange={(event) => setClassArmId(event.target.value)}
            className={inputClass}
          >
            <option value="">No class assigned</option>
            {eligibleClasses.map((arm) => (
              <option key={arm.id} value={arm.id}>
                {arm.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-xs sm:col-span-2">
          <span className="font-label text-label-md text-on-surface">
            Initial password{' '}
            <span className="font-body text-body-sm text-on-surface-variant">
              (optional override — defaults to applicant phone)
            </span>
          </span>
          <input
            type="text"
            value={initialPassword}
            onChange={(event) => setInitialPassword(event.target.value)}
            placeholder={application.applicantPhone || 'At least 8 characters'}
            aria-invalid={fieldErrors.initialPassword ? true : undefined}
            className={`${inputClass} ${fieldErrors.initialPassword ? 'border-error' : ''}`}
          />
          {fieldErrors.initialPassword && (
            <span className="font-body text-body-sm text-error">
              {fieldErrors.initialPassword}
            </span>
          )}
        </label>
      </div>

      <div className="mt-lg flex flex-wrap gap-sm">
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy ? 'Accepting…' : 'Accept applicant'}
        </button>
        <button type="button" onClick={onClose} className={secondaryButtonClass}>
          Cancel
        </button>
      </div>
    </form>
  )
}
