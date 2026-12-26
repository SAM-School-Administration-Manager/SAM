import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { TextField } from '../../components/ui/TextField'
import { ApiError, apiFetch } from '../../lib/api'
import { AuthLayout, authActionLinkClass } from '../../layouts/AuthLayout'

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const nextErrors: Record<string, string> = {}
    if (password.length < 8) nextErrors.password = 'Password must be at least 8 characters'
    else if (password.length > 128) nextErrors.password = 'Password must be at most 128 characters'
    if (confirmPassword !== password) nextErrors.confirmPassword = 'Passwords do not match'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      const result = await apiFetch<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        auth: false,
        body: { token, password },
      })
      setSuccessMessage(result.message)
      setPassword('')
      setConfirmPassword('')
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message)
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
        Choose a new password
      </h1>
      <p className="mt-sm text-pretty font-body text-body-md text-on-surface-variant">
        Set a new password for your SAM account. Your reset link expires 30 minutes after it was
        sent.
      </p>

      {!token && (
        <div className="mt-lg">
          <Alert>
            This reset link is missing its token. Request a new link from the{' '}
            <Link to="/forgot-password" className="font-label underline underline-offset-2">
              forgot password page
            </Link>
            .
          </Alert>
        </div>
      )}

      {successMessage && (
        <div className="mt-lg">
          <Alert tone="success">{successMessage}</Alert>
        </div>
      )}

      {formError && (
        <div className="mt-lg">
          <Alert>{formError}</Alert>
        </div>
      )}

      {token && !successMessage && (
        <form onSubmit={handleSubmit} noValidate className="mt-xl flex flex-col gap-md">
          <TextField
            id="reset-password"
            name="password"
            type="password"
            label="New password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
          />
          <TextField
            id="reset-confirm-password"
            name="confirmPassword"
            type="password"
            label="Confirm new password"
            autoComplete="new-password"
            placeholder="Repeat your new password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            error={errors.confirmPassword}
          />

          <button
            type="submit"
            disabled={submitting}
            className="mt-sm inline-flex h-12 w-full items-center justify-center gap-sm rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Resetting password…' : 'Reset password'}
          </button>
        </form>
      )}

      {successMessage ? (
        <div className="mt-lg flex flex-col gap-sm">
          <Link
            to="/login"
            className="inline-flex h-12 w-full items-center justify-center rounded-full bg-primary px-xl font-label text-label-lg text-on-primary transition-colors duration-150 hover:bg-primary-hover"
          >
            Continue to log in
          </Link>
        </div>
      ) : (
        <p className="mt-lg border-t border-outline-variant/70 pt-lg text-center font-body text-body-sm text-on-surface-variant">
          Need a new link?{' '}
          <Link
            to="/forgot-password"
            className="font-label text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Request password reset
          </Link>
        </p>
      )}
    </AuthLayout>
  )
}
