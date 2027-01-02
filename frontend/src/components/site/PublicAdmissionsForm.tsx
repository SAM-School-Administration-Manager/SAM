import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Alert } from '../ui/Alert'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import { currentHost } from '../../lib/host'
import type { PublicAdmissionsConfig, PublicAdmissionSubmitResponse } from '../../lib/types'

type FormState = {
  sessionId: string
  applicantName: string
  applicantEmail: string
  applicantPhone: string
  guardianName: string
  guardianPhone: string
  dateOfBirth: string
  gender: string
  address: string
  classAppliedId: string
}

const EMPTY_FORM: FormState = {
  sessionId: '',
  applicantName: '',
  applicantEmail: '',
  applicantPhone: '',
  guardianName: '',
  guardianPhone: '',
  dateOfBirth: '',
  gender: '',
  address: '',
  classAppliedId: '',
}

const fieldClass =
  'h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface placeholder:text-outline transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary'

function inputBorder(error?: string): string {
  return error ? 'border-error' : ''
}

export function PublicAdmissionsForm({
  heading,
  schoolSlug,
  primaryButtonStyle,
  primaryButtonClass,
}: {
  heading: string
  schoolSlug?: string
  primaryButtonStyle: React.CSSProperties
  primaryButtonClass: string
}) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<PublicAdmissionSubmitResponse | null>(null)

  const configQuery = useQuery<PublicAdmissionsConfig>({
    queryKey: ['public-admissions-config', schoolSlug],
    queryFn: () =>
      apiFetch<PublicAdmissionsConfig>(
        `/public/sites/${encodeURIComponent(schoolSlug ?? '')}/admissions/config`,
        { auth: false },
      ),
    enabled: Boolean(schoolSlug),
    retry: false,
  })

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    setFieldErrors((current) => {
      if (!current[key]) return current
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  function renderField(
    key: keyof FormState,
    label: string,
    options?: { type?: string; required?: boolean; placeholder?: string; error?: string },
  ) {
    const id = `admissions-${key}`
    return (
      <div className="flex flex-col gap-xs">
        <label htmlFor={id} className="font-label text-label-md text-on-surface">
          {label}
          {options?.required && <span className="text-error"> *</span>}
        </label>
        <input
          id={id}
          name={key}
          type={options?.type ?? 'text'}
          required={options?.required}
          placeholder={options?.placeholder}
          value={form[key]}
          onChange={(event) => setField(key, event.target.value)}
          aria-invalid={options?.error ? true : undefined}
          aria-describedby={options?.error ? `${id}-error` : undefined}
          className={`${fieldClass} ${inputBorder(options?.error)}`}
        />
        {options?.error && (
          <p id={`${id}-error`} className="font-body text-body-sm text-error">
            {options.error}
          </p>
        )}
      </div>
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setFieldErrors({})

    const localErrors: Record<string, string> = {}
    if (!form.sessionId) localErrors.sessionId = 'Select the session you are applying into'
    if (form.applicantName.trim().length < 2) {
      localErrors.applicantName = 'Full name must be at least 2 characters'
    }
    if (!form.applicantEmail.trim()) {
      localErrors.applicantEmail = 'Email address is required'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.applicantEmail.trim())) {
      localErrors.applicantEmail = 'Enter a valid email address'
    }
    if (!form.applicantPhone.trim()) {
      localErrors.applicantPhone = 'Phone number is required'
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors)
      return
    }

    setSubmitting(true)
    try {
      const body: Record<string, unknown> = {
        host: currentHost(),
        sessionId: form.sessionId,
        applicantName: form.applicantName.trim(),
        applicantEmail: form.applicantEmail.trim(),
        applicantPhone: form.applicantPhone.trim(),
      }
      if (schoolSlug) body.schoolSlug = schoolSlug
      const optionalFields = [
        'guardianName',
        'guardianPhone',
        'dateOfBirth',
        'gender',
        'address',
        'classAppliedId',
      ] as const
      for (const key of optionalFields) {
        const value = form[key].trim()
        if (value) body[key] = value
      }

      const response = await apiFetch<PublicAdmissionSubmitResponse>('/public/admissions', {
        method: 'POST',
        body,
        auth: false,
      })
      setResult(response)
    } catch (err) {
      if (err instanceof ApiError) {
        const details = fieldErrorsFrom(err)
        setFieldErrors(details)
        setError(
          Object.keys(details).length > 0
            ? 'Please correct the highlighted fields and try again.'
            : err.message,
        )
      } else {
        setError('We could not submit your application. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (result) {
    return (
      <div className="mt-lg rounded-2xl border border-success/30 bg-surface-container-low p-lg">
        <Alert tone="success">
          <p className="font-label text-label-md">{result.message}</p>
          <p className="mt-xs font-body text-body-sm">
            Reference: <span className="font-mono">{result.application.id}</span>. The admissions
            office will review your application and get in touch.
          </p>
        </Alert>
        <button
          type="button"
          onClick={() => {
            setForm(EMPTY_FORM)
            setResult(null)
            setError(null)
            setFieldErrors({})
          }}
          className={`mt-md ${primaryButtonClass}`}
          style={primaryButtonStyle}
        >
          Submit another application
        </button>
      </div>
    )
  }

  const sessions = configQuery.data?.sessions ?? []
  const selectedSession = sessions.find((session) => session.id === form.sessionId)
  const classArms = selectedSession?.classArms ?? []

  return (
    <form
      aria-label={`${heading} application form`}
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
      className="mt-lg flex flex-col gap-md rounded-2xl border border-outline-variant/80 bg-surface-container-low p-lg"
    >
      <div>
        <h3 className="font-title text-title-md text-on-surface">Apply for admission</h3>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Complete the form below. Fields marked * are required.
        </p>
        {configQuery.data && !configQuery.data.admissionsEnabled && (
          <div className="mt-sm">
            <Alert>Online applications are currently closed at this school.</Alert>
          </div>
        )}
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="grid grid-cols-1 gap-md md:grid-cols-2">
        <div className="flex flex-col gap-xs md:col-span-2">
          <label htmlFor="admissions-sessionId" className="font-label text-label-md text-on-surface">
            Session applying into<span className="text-error"> *</span>
          </label>
          <select
            id="admissions-sessionId"
            name="sessionId"
            value={form.sessionId}
            onChange={(event) => {
              setField('sessionId', event.target.value)
              setField('classAppliedId', '')
            }}
            aria-invalid={fieldErrors.sessionId ? true : undefined}
            className={`${fieldClass} ${inputBorder(fieldErrors.sessionId)}`}
          >
            <option value="">Select session</option>
            {sessions.map((session) => (
              <option key={session.id} value={session.id}>
                {session.name} ({session.type === 'LESSON' ? 'Lesson' : 'Main'})
              </option>
            ))}
          </select>
          {fieldErrors.sessionId && (
            <p className="font-body text-body-sm text-error">{fieldErrors.sessionId}</p>
          )}
        </div>
        {renderField('applicantName', "Applicant's full name", {
          required: true,
          placeholder: 'Full name',
          error: fieldErrors.applicantName,
        })}
        {renderField('applicantEmail', 'Email address', {
          type: 'email',
          required: true,
          placeholder: 'name@example.com',
          error: fieldErrors.applicantEmail,
        })}
        {renderField('applicantPhone', 'Phone number', {
          type: 'tel',
          required: true,
          placeholder: '08012345678',
          error: fieldErrors.applicantPhone,
        })}
        {renderField('guardianName', "Guardian's name", {
          placeholder: 'Parent or guardian',
          error: fieldErrors.guardianName,
        })}
        {renderField('guardianPhone', "Guardian's phone", {
          type: 'tel',
          placeholder: '08012345678',
          error: fieldErrors.guardianPhone,
        })}
        {renderField('dateOfBirth', 'Date of birth', {
          type: 'date',
          error: fieldErrors.dateOfBirth,
        })}
        <div className="flex flex-col gap-xs">
          <label htmlFor="admissions-gender" className="font-label text-label-md text-on-surface">
            Gender
          </label>
          <select
            id="admissions-gender"
            name="gender"
            value={form.gender}
            onChange={(event) => setField('gender', event.target.value)}
            aria-invalid={fieldErrors.gender ? true : undefined}
            className={`${fieldClass} ${inputBorder(fieldErrors.gender)}`}
          >
            <option value="">Select gender</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
            <option value="Other">Other</option>
          </select>
          {fieldErrors.gender && (
            <p className="font-body text-body-sm text-error">{fieldErrors.gender}</p>
          )}
        </div>
        <div className="flex flex-col gap-xs">
          <label
            htmlFor="admissions-classAppliedId"
            className="font-label text-label-md text-on-surface"
          >
            Class applied for
          </label>
          <select
            id="admissions-classAppliedId"
            name="classAppliedId"
            value={form.classAppliedId}
            onChange={(event) => setField('classAppliedId', event.target.value)}
            aria-invalid={fieldErrors.classAppliedId ? true : undefined}
            className={`${fieldClass} ${inputBorder(fieldErrors.classAppliedId)}`}
            disabled={!form.sessionId}
          >
            <option value="">{form.sessionId ? 'Select class' : 'Select a session first'}</option>
            {classArms.map((arm) => (
              <option key={arm.id} value={arm.id}>
                {arm.label}
              </option>
            ))}
          </select>
          {fieldErrors.classAppliedId && (
            <p className="font-body text-body-sm text-error">{fieldErrors.classAppliedId}</p>
          )}
        </div>
        {renderField('address', 'Address', {
          placeholder: 'Street, city, state',
          error: fieldErrors.address,
        })}
      </div>

      <div className="flex flex-wrap items-center gap-md">
        <button
          type="submit"
          disabled={submitting || configQuery.data?.admissionsEnabled === false}
          style={primaryButtonStyle}
          className={primaryButtonClass}
        >
          {submitting ? 'Submitting…' : 'Submit application'}
        </button>
        {configQuery.isError && (
          <span className="font-body text-body-sm text-on-surface-variant">
            Class options are temporarily unavailable; you can still submit your application.
          </span>
        )}
      </div>
    </form>
  )
}
