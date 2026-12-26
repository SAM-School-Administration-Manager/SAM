import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { TextField } from '../../components/ui/TextField'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import { currentSchoolSlug } from '../../lib/slug'
import { AuthLayout, authActionLinkClass } from '../../layouts/AuthLayout'

export function ForgotPasswordPage() {
  const [searchParams] = useSearchParams()
  const hostSlug = currentSchoolSlug()
  const querySlug = searchParams.get('school') ?? ''

  const [identifier, setIdentifier] = useState('')
  const [schoolSlug, setSchoolSlug] = useState(hostSlug ?? querySlug)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [sentMessage, setSentMessage] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setSentMessage(null)

    const nextErrors: Record<string, string> = {}
    if (!identifier.trim()) {
      nextErrors.identifier = 'Enter your email address or admission number'
    }
    if (!hostSlug && !schoolSlug.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier.trim())) {
      nextErrors.schoolSlug = 'School URL is required for admission numbers'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const effectiveSlug = (hostSlug ?? schoolSlug.trim()).toLowerCase()
    setSubmitting(true)
    try {
      const result = await apiFetch<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        auth: false,
        body: {
          identifier: identifier.trim(),
          ...(effectiveSlug ? { schoolSlug: effectiveSlug } : {}),
        },
      })
      setSentMessage(result.message)
    } catch (error) {
      if (error instanceof ApiError) {
        const serverErrors = fieldErrorsFrom(error)
        if (Object.keys(serverErrors).length > 0) setErrors(serverErrors)
        else setFormError(error.message)
      } else {
        setFormError('Unable to reach the server. Check your connection and try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      action={
        <Link to="/login" className={authActionLinkClass}>
          Back to login
        </Link>
      }
    >
      <p className="font-label text-label-sm uppercase text-accent">Account recovery</p>
      <h1 className="mt-xs font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-md">
        Forgot your password?
      </h1>
      <p className="mt-sm text-pretty font-body text-body-md text-on-surface-variant">
        Enter your email address or admission number. If an account exists, we will send reset
        instructions to your verified announcement channels.
      </p>

      {sentMessage && (
        <div className="mt-lg">
          <Alert tone="success">{sentMessage}</Alert>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-xl flex flex-col gap-md">
        {formError && <Alert>{formError}</Alert>}

        <TextField
          id="forgot-identifier"
          name="identifier"
          label={hostSlug ? 'Admission number or email address' : 'Email address or admission number'}
          autoComplete="username"
          placeholder={hostSlug ? 'ADM001 or you@school.edu' : 'you@school.edu or ADM001'}
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          error={errors.identifier}
        />

        {!hostSlug && (
          <TextField
            id="forgot-school-slug"
            name="schoolSlug"
            label="School URL (required for admission numbers)"
            autoComplete="off"
            placeholder="bright-stars-academy"
            value={schoolSlug}
            onChange={(event) => setSchoolSlug(event.target.value.toLowerCase())}
            error={errors.schoolSlug}
            hint="Find it in your school's SAM web address."
          />
        )}

        <button
          type="submit"
          disabled={submitting}
          className="mt-sm inline-flex h-12 w-full items-center justify-center gap-sm rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Sending instructions…' : 'Send reset instructions'}
        </button>
      </form>

      <p className="mt-lg border-t border-outline-variant/70 pt-lg text-center font-body text-body-sm text-on-surface-variant">
        Remembered your password?{' '}
        <Link
          to="/login"
          className="font-label text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Back to log in
        </Link>
      </p>
    </AuthLayout>
  )
}
