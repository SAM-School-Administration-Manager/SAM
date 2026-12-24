import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { TextField } from '../../components/ui/TextField'
import { ApiError } from '../../lib/api'
import { useAuth } from '../../lib/useAuth'
import { AuthLayout, authActionLinkClass } from '../../layouts/AuthLayout'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
type LoginMode = 'email' | 'student'

export function LoginPage() {
  const { login } = useAuth()

  const [mode, setMode] = useState<LoginMode>('email')
  const [email, setEmail] = useState('')
  const [admissionNo, setAdmissionNo] = useState('')
  const [schoolSlug, setSchoolSlug] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function switchMode(nextMode: LoginMode) {
    setMode(nextMode)
    setErrors({})
    setFormError(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const nextErrors: Record<string, string> = {}
    if (mode === 'email') {
      if (!EMAIL_REGEX.test(email.trim())) nextErrors.email = 'Enter a valid email address'
    } else {
      if (!admissionNo.trim()) nextErrors.identifier = 'Admission number is required'
      if (!schoolSlug.trim()) nextErrors.schoolSlug = 'School URL is required'
    }
    if (password.length < 1) nextErrors.password = 'Password is required'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      await login(
        mode === 'email'
          ? { email: email.trim().toLowerCase(), password }
          : {
              identifier: admissionNo.trim(),
              schoolSlug: schoolSlug.trim().toLowerCase(),
              password,
            },
      )
    } catch (error) {
      if (error instanceof ApiError && error.code === 'VALIDATION_ERROR') {
        const serverErrors: Record<string, string> = {}
        for (const detail of error.details ?? []) {
          if (detail.path === 'email') serverErrors.email = 'Enter a valid email address'
          if (detail.path === 'identifier') serverErrors.identifier = detail.message
          if (detail.path === 'schoolSlug') serverErrors.schoolSlug = detail.message
          if (detail.path === 'password') serverErrors.password = 'Password is required'
        }
        setErrors(serverErrors)
        setFormError(error.message)
      } else if (error instanceof ApiError) {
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
        <Link to="/signup" className={authActionLinkClass}>
          Create an account
        </Link>
      }
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-container-high">
        <svg width="32" height="32" viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <rect x="9" y="17" width="22" height="17" rx="4" fill="#FFFDF9" stroke="#181E4B" strokeWidth="2.2" />
          <path
            d="M14 17v-4a6 6 0 0 1 12 0v4"
            stroke="#181E4B"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="20" cy="25.5" r="2.4" fill="#F1A501" />
        </svg>
      </div>

      <p className="mt-lg font-label text-label-sm uppercase text-accent">Welcome back</p>
      <h1 className="mt-xs font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-md">
        Log in to SAM
      </h1>
      <p className="mt-sm text-pretty font-body text-body-md text-on-surface-variant">
        {mode === 'email'
          ? 'Use your school administrator or teacher email and password to open your workspace.'
          : 'Students log in with their admission number, school URL and password.'}
      </p>

      <div className="mt-lg grid grid-cols-2 gap-xs rounded-full bg-surface-container-low p-xs" role="group" aria-label="Login type">
        <button
          type="button"
          aria-pressed={mode === 'email'}
          onClick={() => switchMode('email')}
          className={`h-10 rounded-full font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            mode === 'email' ? 'bg-primary text-on-primary shadow-sm' : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          Admin / teacher
        </button>
        <button
          type="button"
          aria-pressed={mode === 'student'}
          onClick={() => switchMode('student')}
          className={`h-10 rounded-full font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            mode === 'student' ? 'bg-primary text-on-primary shadow-sm' : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          Student
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-lg flex flex-col gap-md">
        {formError && <Alert>{formError}</Alert>}

        {mode === 'email' ? (
          <TextField
            id="login-email"
            name="email"
            type="email"
            label="Email address"
            autoComplete="email"
            placeholder="you@school.edu"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors.email}
          />
        ) : (
          <>
            <TextField
              id="login-admission"
              name="identifier"
              type="text"
              label="Admission number"
              autoComplete="username"
              placeholder="ADM/2026/001"
              value={admissionNo}
              onChange={(event) => setAdmissionNo(event.target.value)}
              error={errors.identifier}
            />
            <TextField
              id="login-school"
              name="schoolSlug"
              type="text"
              label="School URL"
              autoComplete="organization"
              placeholder="bright-stars-academy"
              hint="The school part of your portal address, e.g. bright-stars-academy"
              value={schoolSlug}
              onChange={(event) => setSchoolSlug(event.target.value)}
              error={errors.schoolSlug}
            />
          </>
        )}

        <TextField
          id="login-password"
          name="password"
          type="password"
          label="Password"
          autoComplete="current-password"
          placeholder="Your password"
          hint={mode === 'student' ? 'On your first login, use the phone number on your credential slip.' : undefined}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />

        <button
          type="submit"
          disabled={submitting}
          className="mt-sm inline-flex h-12 w-full items-center justify-center gap-sm rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Logging in…' : 'Log in'}
          {!submitting && (
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path
                d="M3.75 9H14.25M14.25 9L9.75 4.5M14.25 9L9.75 13.5"
                stroke="#181E4B"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </button>
      </form>

      <p className="mt-lg border-t border-outline-variant/70 pt-lg text-center font-body text-body-sm text-on-surface-variant">
        New to SAM?{' '}
        <Link
          to="/signup"
          className="font-label text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Create your school&apos;s account
        </Link>
      </p>
    </AuthLayout>
  )
}
