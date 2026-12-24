import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { FullPageLoader } from '../../components/ui/FullPageLoader'
import { TextField } from '../../components/ui/TextField'
import { ApiError, fieldErrorsFrom } from '../../lib/api'
import { schoolHostname } from '../../lib/slug'
import { useAuth } from '../../lib/useAuth'
import { AuthLayout, authActionLinkClass } from '../../layouts/AuthLayout'

const ONBOARDING_STEPS: Array<{
  title: string
  detail: string
  phase: string
  done: boolean
  to?: string
  action?: string
}> = [
  {
    title: 'Create your account & school workspace',
    detail: 'Your admin account, school record and subdomain are ready.',
    phase: 'Done',
    done: true,
  },
  {
    title: 'Complete your school profile',
    detail: 'Logo, colours, contact details and module toggles.',
    phase: 'Available',
    done: false,
    to: '/admin/settings',
    action: 'Settings',
  },
  {
    title: 'Set up sessions, terms, classes & subjects',
    detail: 'Academic structure your records and results depend on.',
    phase: 'Available',
    done: false,
    to: '/admin/academics',
    action: 'Academics',
  },
  {
    title: 'Import students & print credential slips',
    detail: 'Bulk Excel import with admission numbers and phone numbers.',
    phase: 'Available',
    done: false,
    to: '/admin/students',
    action: 'Students',
  },
  {
    title: 'Invite staff & assign classes',
    detail: 'Email invites for teachers and their teaching assignments.',
    phase: 'Available',
    done: false,
    to: '/admin/staff',
    action: 'Staff',
  },
  {
    title: 'Publish your school website',
    detail: 'Choose a layout and launch your public school site.',
    phase: 'Phase 5',
    done: false,
  },
]

export function OnboardingPage() {
  const navigate = useNavigate()
  const { user, activeSchool, logout, changePassword } = useAuth()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({})
  const [passwordFormError, setPasswordFormError] = useState<string | null>(null)
  const [passwordSuccess, setPasswordSuccess] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  if (!user) return <FullPageLoader />

  const firstName = user.name.split(' ')[0] || 'there'
  const needsPasswordChange = user.mustChangePassword
  const completedCount = needsPasswordChange ? 0 : 1

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } finally {
      setLoggingOut(false)
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPasswordFormError(null)
    setPasswordSuccess(false)

    const nextErrors: Record<string, string> = {}
    if (currentPassword.length < 1) nextErrors.currentPassword = 'Current password is required'
    if (newPassword.length < 8) nextErrors.newPassword = 'Password must be at least 8 characters'
    else if (newPassword.length > 128) nextErrors.newPassword = 'Password must be at most 128 characters'
    else if (newPassword === currentPassword) {
      nextErrors.newPassword = 'New password must be different from your current password'
    }
    if (confirmPassword !== newPassword) nextErrors.confirmPassword = 'Passwords do not match'
    setPasswordErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setChangingPassword(true)
    try {
      await changePassword({ currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordSuccess(true)
    } catch (error) {
      if (error instanceof ApiError) {
        const serverErrors = fieldErrorsFrom(error)
        if (error.code === 'INVALID_CURRENT_PASSWORD') {
          serverErrors.currentPassword = error.message
        } else if (error.code === 'PASSWORD_UNCHANGED') {
          serverErrors.newPassword = error.message
        }
        if (Object.keys(serverErrors).length > 0) {
          setPasswordErrors(serverErrors)
        } else {
          setPasswordFormError(error.message)
        }
      } else {
        setPasswordFormError('Unable to reach the server. Check your connection and try again.')
      }
    } finally {
      setChangingPassword(false)
    }
  }

  return (
    <AuthLayout
      width="max-w-3xl"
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
      <div className="flex flex-wrap items-start justify-between gap-md">
        <div>
          <p className="font-label text-label-sm uppercase text-accent">Onboarding</p>
          <h1 className="mt-xs font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-md">
            Welcome to SAM, {firstName}
          </h1>
          <p className="mt-sm max-w-xl text-pretty font-body text-body-md text-on-surface-variant">
            {activeSchool
              ? `${activeSchool.name} is set up at ${schoolHostname(activeSchool.slug)}. This checklist will walk you through the rest as each phase unlocks.`
              : 'Your platform account is ready. The platform admin console arrives in Phase 8.'}
          </p>
        </div>
        <span className="rounded-full bg-surface-container-high px-md py-xs font-label text-label-sm text-on-surface">
          {completedCount} of {ONBOARDING_STEPS.length} done
        </span>
      </div>

      <div
        className="mt-lg h-2 w-full overflow-hidden rounded-full bg-surface-container-high"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={ONBOARDING_STEPS.length}
        aria-valuenow={completedCount}
        aria-label="Onboarding progress"
      >
        <div
          className="h-full rounded-full bg-secondary transition-all duration-300"
          style={{ width: `${(completedCount / ONBOARDING_STEPS.length) * 100}%` }}
        />
      </div>

      {passwordSuccess && (
        <div className="mt-lg">
          <Alert tone="success">Password updated successfully.</Alert>
        </div>
      )}

      {needsPasswordChange && (
        <section className="mt-xl rounded-2xl border border-secondary/50 bg-surface-container-low/70 p-lg">
          <p className="font-label text-label-sm uppercase text-accent">Required step</p>
          <h2 className="mt-xs font-title text-title-lg text-on-surface">Choose a new password</h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Your account was created with an initial password. Set your own password before opening
            the dashboard.
          </p>

          <form onSubmit={handleChangePassword} noValidate className="mt-lg flex flex-col gap-md">
            {passwordFormError && <Alert>{passwordFormError}</Alert>}
            <TextField
              id="onboarding-current-password"
              name="currentPassword"
              type="password"
              label="Current password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              error={passwordErrors.currentPassword}
            />
            <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
              <TextField
                id="onboarding-new-password"
                name="newPassword"
                type="password"
                label="New password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                error={passwordErrors.newPassword}
              />
              <TextField
                id="onboarding-confirm-password"
                name="confirmPassword"
                type="password"
                label="Confirm new password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                error={passwordErrors.confirmPassword}
              />
            </div>
            <div>
              <button
                type="submit"
                disabled={changingPassword}
                className="inline-flex h-12 items-center justify-center rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {changingPassword ? 'Updating password…' : 'Update password'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="mt-xl">
        <h2 className="font-title text-title-lg text-on-surface">Setup checklist</h2>
        <ol className="mt-md flex flex-col gap-sm">
          {ONBOARDING_STEPS.map((step, index) => (
            <li
              key={step.title}
              className={`flex items-start justify-between gap-md rounded-xl border p-md ${
                step.done
                  ? 'border-success/30 bg-success/5'
                  : 'border-outline-variant/60 bg-surface-container-low/50'
              }`}
            >
              <div className="flex items-start gap-md">
                <span
                  className={`mt-[2px] flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-label text-label-sm ${
                    step.done
                      ? 'bg-success text-on-success'
                      : 'bg-surface-container-high text-on-surface-variant'
                  }`}
                  aria-hidden="true"
                >
                  {step.done ? '✓' : index + 1}
                </span>
                <div className="min-w-0">
                  <p className="font-label text-label-md text-on-surface">{step.title}</p>
                  <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
                    {step.detail}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-sm">
                <span
                  className={`rounded-full px-sm py-[2px] font-label text-[11px] uppercase tracking-wide ${
                    step.done
                      ? 'bg-success/10 text-success'
                      : 'bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {step.phase}
                </span>
                {!step.done && step.to && (
                  <Link
                    to={step.to}
                    className="inline-flex h-9 items-center justify-center rounded-full border border-primary/70 bg-surface px-md font-label text-label-sm text-primary transition-colors hover:bg-primary hover:text-on-primary"
                  >
                    {step.action ?? 'Open'}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className="mt-xl flex flex-col items-start justify-between gap-md border-t border-outline-variant/70 pt-lg sm:flex-row sm:items-center">
        {activeSchool ? (
          <>
            <p className="font-body text-body-sm text-on-surface-variant">
              You can explore your dashboard now and finish setup later.
            </p>
            {needsPasswordChange ? (
              <span className="inline-flex h-11 cursor-not-allowed items-center justify-center rounded-full bg-surface-container-high px-xl font-label text-label-md text-on-surface-variant">
                Change password to continue
              </span>
            ) : (
              <Link
                to="/admin"
                className="inline-flex h-11 items-center justify-center gap-sm rounded-full bg-secondary px-xl font-label text-label-md text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                Go to admin dashboard
                <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <path
                    d="M3.75 9H14.25M14.25 9L9.75 4.5M14.25 9L9.75 13.5"
                    stroke="#181E4B"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
            )}
          </>
        ) : (
          <p className="font-body text-body-sm text-on-surface-variant">
            Signed in as {user.email ?? user.name}. The platform admin console arrives in Phase 8.
          </p>
        )}
      </div>
    </AuthLayout>
  )
}
