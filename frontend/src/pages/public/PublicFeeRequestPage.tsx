import { useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { usePublicSite } from '../../components/site/PublicSiteLayout'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import type { PublicFeesConfig } from '../../lib/types'

const fieldClass =
  'h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary'

function FeeRequestForm({ schoolName, schoolSlug }: { schoolName: string; schoolSlug: string }) {
  const [sessionId, setSessionId] = useState('')
  const [termId, setTermId] = useState('')
  const [admissionNo, setAdmissionNo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [resultMessage, setResultMessage] = useState<string | null>(null)

  const configQuery = useQuery<PublicFeesConfig>({
    queryKey: ['public-fees-config', schoolSlug],
    queryFn: () =>
      apiFetch<PublicFeesConfig>(`/public/sites/${encodeURIComponent(schoolSlug)}/fees`, {
        auth: false,
      }),
    enabled: Boolean(schoolSlug),
    retry: false,
  })

  const config = configQuery.data
  const sessions = config?.sessions ?? []
  const selectedSession = sessions.find((session) => session.id === sessionId)
  const terms = selectedSession?.terms ?? []
  const effectiveTermId = termId || terms.find((term) => term.isCurrent)?.id || terms[0]?.id || ''

  const canSubmit = useMemo(
    () => Boolean(config?.enabled && sessionId && effectiveTermId && admissionNo.trim()),
    [config?.enabled, sessionId, effectiveTermId, admissionNo],
  )

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setFieldErrors({})
    setResultMessage(null)
    setSubmitting(true)
    try {
      const response = await apiFetch<{ message: string }>(
        `/public/sites/${encodeURIComponent(schoolSlug)}/fees/request`,
        {
          method: 'POST',
          auth: false,
          body: {
            sessionId,
            termId: effectiveTermId,
            admissionNo: admissionNo.trim(),
          },
        },
      )
      setResultMessage(response.message)
      setAdmissionNo('')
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
        setError('We could not submit your request. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-md py-xl md:px-xl">
      <p className="font-label text-label-sm uppercase text-accent">School fees</p>
      <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
        Request a fee RRR
      </h1>
      <p className="mt-xs font-body text-body-md text-on-surface-variant">
        Select the session and term, then enter the student&apos;s admission number. If the details
        match a student record at {schoolName}, the Remita RRR will be sent to the registered email
        address and phone number.
      </p>

      {configQuery.isPending && (
        <p className="mt-lg font-body text-body-sm text-on-surface-variant">Loading fee options…</p>
      )}
      {configQuery.isError && (
        <div className="mt-lg">
          <Alert>We could not load fee options for this school. Please check the school address.</Alert>
        </div>
      )}

      {config && !config.enabled && (
        <div className="mt-lg">
          <Alert>Online school fee requests are not available at this school.</Alert>
        </div>
      )}

      {config?.enabled && sessions.length === 0 && (
        <div className="mt-lg">
          <Alert tone="info">
            No published school fees are open for requests right now. Please check back later.
          </Alert>
        </div>
      )}

      {resultMessage && (
        <div className="mt-lg">
          <Alert tone="success">{resultMessage}</Alert>
        </div>
      )}
      {error && (
        <div className="mt-lg">
          <Alert>{error}</Alert>
        </div>
      )}

      {config?.enabled && sessions.length > 0 && (
        <form
          onSubmit={(event) => void handleSubmit(event)}
          noValidate
          className="mt-lg flex flex-col gap-md rounded-2xl border border-outline-variant/80 bg-surface p-lg shadow-sm shadow-primary/5"
        >
          <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
            <div className="flex flex-col gap-xs">
              <label htmlFor="fee-request-session" className="font-label text-label-md text-on-surface">
                Session
              </label>
              <select
                id="fee-request-session"
                value={sessionId}
                onChange={(event) => {
                  setSessionId(event.target.value)
                  setTermId('')
                }}
                className={fieldClass}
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
            <div className="flex flex-col gap-xs">
              <label htmlFor="fee-request-term" className="font-label text-label-md text-on-surface">
                Term
              </label>
              <select
                id="fee-request-term"
                value={effectiveTermId}
                onChange={(event) => setTermId(event.target.value)}
                className={fieldClass}
                disabled={!sessionId}
              >
                <option value="">Select term</option>
                {terms.map((term) => (
                  <option key={term.id} value={term.id}>
                    {term.name}
                  </option>
                ))}
              </select>
              {fieldErrors.termId && (
                <p className="font-body text-body-sm text-error">{fieldErrors.termId}</p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-xs">
            <label htmlFor="fee-request-admission" className="font-label text-label-md text-on-surface">
              Admission number
            </label>
            <input
              id="fee-request-admission"
              value={admissionNo}
              onChange={(event) => setAdmissionNo(event.target.value)}
              placeholder="e.g. ADM001"
              className={fieldClass}
            />
            {fieldErrors.admissionNo && (
              <p className="font-body text-body-sm text-error">{fieldErrors.admissionNo}</p>
            )}
          </div>

          <div>
            <button
              type="submit"
              disabled={submitting || !canSubmit}
              className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-lg font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Sending request…' : 'Request RRR'}
            </button>
          </div>
          <p className="font-body text-body-sm text-on-surface-variant">
            For your security, this page never displays RRRs or student details. The RRR is sent only
            to the registered contacts on the student record.
          </p>
        </form>
      )}
    </div>
  )
}

export function PublicFeeRequestPage() {
  const { profile } = usePublicSite()
  return <FeeRequestForm schoolName={profile.school.name} schoolSlug={profile.school.slug} />
}

export function StandalonePublicFeeRequestPage() {
  const [searchParams] = useSearchParams()
  const slug = searchParams.get('school')?.trim() ?? ''
  if (!slug) {
    return (
      <div className="mx-auto w-full max-w-2xl px-md py-2xl">
        <Alert tone="info">
          Open this page from your school&apos;s website to request a school fee RRR.
        </Alert>
      </div>
    )
  }
  return <FeeRequestForm schoolName="your school" schoolSlug={slug} />
}
