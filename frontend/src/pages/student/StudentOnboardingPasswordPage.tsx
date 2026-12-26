import { useState, type FormEvent } from 'react'
import { Alert } from '../../components/ui/Alert'
import { TextField } from '../../components/ui/TextField'
import { ApiError, fieldErrorsFrom } from '../../lib/api'
import { useAuth } from '../../lib/useAuth'
import { AuthLayout, authActionLinkClass } from '../../layouts/AuthLayout'

export function StudentOnboardingPasswordPage() {
  const { user, activeSchool, changePassword, logout } = useAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logout()
    } finally {
      setLoggingOut(false)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const nextErrors: Record<string, string> = {}
    if (currentPassword.length < 1) nextErrors.currentPassword = 'Current password is required'
    if (newPassword.length < 8) nextErrors.newPassword = 'Password must be at least 8 characters'
    else if (newPassword.length > 128) {
      nextErrors.newPassword = 'Password must be at most 128 characters'
    } else if (newPassword === currentPassword) {
      nextErrors.newPassword = 'New password must be different from your current password'
    }
    if (confirmPassword !== newPassword) nextErrors.confirmPassword = 'Passwords do not match'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      await changePassword({ currentPassword, newPassword })
    } catch (error) {
      if (error instanceof ApiError) {
        const serverErrors = fieldErrorsFrom(error)
        if (error.code === 'INVALID_CURRENT_PASSWORD') {
          serverErrors.currentPassword = error.message
        } else if (error.code === 'PASSWORD_UNCHANGED') {
          serverErrors.newPassword = error.message
        }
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
        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={loggingOut}
          className={authActionLinkClass}
        >
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      }
    >
      <p className="font-label text-label-sm uppercase text-accent">Step 1 of 2</p>
      <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
        Choose your own password
      </h1>
      <p className="mt-sm font-body text-body-md text-on-surface-variant">
        {user?.name}, your school {activeSchool?.name ? `(${activeSchool.name})` : ''} gave you an
        initial password. Replace it with your own password before continuing.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-lg flex flex-col gap-md">
        {formError && <Alert>{formError}</Alert>}
        <TextField
          id="student-current-password"
          name="currentPassword"
          type="password"
          label="Initial password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          error={errors.currentPassword}
        />
        <TextField
          id="student-new-password"
          name="newPassword"
          type="password"
          label="New password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          error={errors.newPassword}
          hint="Use at least 8 characters. Don't reuse your initial password."
        />
        <TextField
          id="student-confirm-password"
          name="confirmPassword"
          type="password"
          label="Confirm new password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          error={errors.confirmPassword}
        />
        <button
          type="submit"
          disabled={submitting}
          className="mt-sm inline-flex h-12 w-full items-center justify-center rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Updating password…' : 'Update password & continue'}
        </button>
      </form>
    </AuthLayout>
  )
}
