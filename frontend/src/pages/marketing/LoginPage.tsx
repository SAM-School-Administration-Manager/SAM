import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { TextField } from '../../components/ui/TextField'
import { ApiError, apiFetch, errorDetails } from '../../lib/api'
import { currentHost, isCustomDomainHost } from '../../lib/host'
import { currentSchoolSlug, rootDomain } from '../../lib/slug'
import { useAuth } from '../../lib/useAuth'
import { AuthLayout, authActionLinkClass } from '../../layouts/AuthLayout'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function mainLoginUrl(): string {
  const port = window.location.port ? `:${window.location.port}` : ''
  const protocol = window.location.protocol || 'http:'
  return `${protocol}//${rootDomain()}${port}/login`
}

function StudentLoginForm({ schoolSlug }: { schoolSlug: string }) {
  const { studentLogin } = useAuth()

  const [admissionNumber, setAdmissionNumber] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const nextErrors: Record<string, string> = {}
    if (!admissionNumber.trim()) nextErrors.admissionNumber = 'Admission number is required'
    if (password.length < 1) nextErrors.password = 'Password is required'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      await studentLogin({
        schoolSlug,
        admissionNumber: admissionNumber.trim(),
        password,
      })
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
        <a href={mainLoginUrl()} className={authActionLinkClass}>
          Staff / admin login
        </a>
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

      <p className="mt-lg font-label text-label-sm uppercase text-accent">Student portal</p>
      <h1 className="mt-xs font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-md">
        Student log in
      </h1>
      <p className="mt-sm text-pretty font-body text-body-md text-on-surface-variant">
        Use your admission number and password for your school&apos;s SAM site.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-xl flex flex-col gap-md">
        {formError && <Alert>{formError}</Alert>}

        <TextField
          id="login-admission-number"
          name="admissionNumber"
          label="Admission number"
          autoComplete="username"
          placeholder="ADM001"
          value={admissionNumber}
          onChange={(event) => setAdmissionNumber(event.target.value)}
          error={errors.admissionNumber}
        />
        <TextField
          id="login-password"
          name="password"
          type="password"
          label="Password"
          autoComplete="current-password"
          placeholder="Your password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />

        <div className="-mt-xs text-right">
          <Link
            to="/forgot-password"
            className="font-label text-label-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Forgot password?
          </Link>
        </div>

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
        School staff or administrator?{' '}
        <a
          href={mainLoginUrl()}
          className="font-label text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Log in on the main SAM site
        </a>
      </p>
    </AuthLayout>
  )
}

export function LoginPage() {
  const schoolSlug = currentSchoolSlug()
  if (schoolSlug) return <StudentLoginForm schoolSlug={schoolSlug} />
  if (isCustomDomainHost()) return <CustomDomainLoginForm />

  return <EmailLoginForm />
}

function CustomDomainLoginForm() {
  const query = useQuery<{ school: { slug: string } }>({
    queryKey: ['public-school-slug', currentHost()],
    queryFn: () =>
      apiFetch<{ school: { slug: string } }>(
        `/public/school?host=${encodeURIComponent(currentHost())}`,
        { auth: false },
      ),
    retry: false,
  })

  if (query.isPending) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center font-body text-body-md text-on-surface-variant">
        Loading school login…
      </div>
    )
  }

  if (query.data) return <StudentLoginForm schoolSlug={query.data.school.slug} />
  return <EmailLoginForm />
}

function EmailLoginForm() {
  const { login } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const nextErrors: Record<string, string> = {}
    if (!EMAIL_REGEX.test(email.trim())) nextErrors.email = 'Enter a valid email address'
    if (password.length < 1) nextErrors.password = 'Password is required'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      await login({ email: email.trim().toLowerCase(), password })
    } catch (error) {
      if (error instanceof ApiError && error.code === 'VALIDATION_ERROR') {
        const details = errorDetails(error)
        setErrors({
          ...(details.some((detail) => detail.path === 'email')
            ? { email: 'Enter a valid email address' }
            : {}),
          ...(details.some((detail) => detail.path === 'password')
            ? { password: 'Password is required' }
            : {}),
        })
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
        Use your email address and password to open your school workspace or staff portal.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-xl flex flex-col gap-md">
        {formError && <Alert>{formError}</Alert>}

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
        <TextField
          id="login-password"
          name="password"
          type="password"
          label="Password"
          autoComplete="current-password"
          placeholder="Your password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />

        <div className="-mt-xs text-right">
          <Link
            to="/forgot-password"
            className="font-label text-label-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Forgot password?
          </Link>
        </div>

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
      <p className="mt-sm text-center font-body text-body-sm text-on-surface-variant">
        Student? Open your school&apos;s site and log in there with your admission number.
      </p>
    </AuthLayout>
  )
}
