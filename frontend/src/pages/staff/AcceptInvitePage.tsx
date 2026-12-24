import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { FullPageLoader } from '../../components/ui/FullPageLoader'
import { TextField } from '../../components/ui/TextField'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import type { InvitePreview } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { AuthLayout, authActionLinkClass } from '../../layouts/AuthLayout'

export function AcceptInvitePage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const navigate = useNavigate()
  const { acceptInvite } = useAuth()

  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const inviteQuery = useQuery({
    queryKey: ['invite-preview', token],
    queryFn: () => apiFetch<InvitePreview>(`/auth/invites/${encodeURIComponent(token)}`, { auth: false }),
    enabled: Boolean(token),
    retry: false,
  })

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const nextErrors: Record<string, string> = {}
    if (name.trim().length < 2) nextErrors.name = 'Name must be at least 2 characters'
    if (password.length < 8) nextErrors.password = 'Password must be at least 8 characters'
    if (confirmPassword !== password) nextErrors.confirmPassword = 'Passwords do not match'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      const payload = await acceptInvite({ token, name: name.trim(), password })
      if (payload.activeSchool?.role === 'STAFF') navigate('/staff', { replace: true })
      else navigate('/onboarding', { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        const serverErrors = fieldErrorsFrom(error)
        if (error.code === 'INVALID_CREDENTIALS') {
          serverErrors.password = error.message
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

  if (!token) {
    return (
      <AuthLayout action={<Link to="/login" className={authActionLinkClass}>Log in</Link>}>
        <Alert>This invite link is missing its token. Ask your school admin to resend the invite.</Alert>
      </AuthLayout>
    )
  }

  if (inviteQuery.isPending) {
    return <FullPageLoader label="Checking your invite…" />
  }

  if (inviteQuery.isError) {
    return (
      <AuthLayout action={<Link to="/login" className={authActionLinkClass}>Log in</Link>}>
        <p className="font-label text-label-sm uppercase text-accent">Staff invite</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Invite unavailable
        </h1>
        <div className="mt-lg">
          <Alert>
            {inviteQuery.error instanceof ApiError
              ? inviteQuery.error.message
              : 'This invite link is invalid or has expired.'}
          </Alert>
        </div>
        <p className="mt-md font-body text-body-sm text-on-surface-variant">
          Ask your school administrator to resend a fresh invite.
        </p>
      </AuthLayout>
    )
  }

  const invite = inviteQuery.data

  return (
    <AuthLayout action={<Link to="/login" className={authActionLinkClass}>Log in</Link>}>
      <p className="font-label text-label-sm uppercase text-accent">Staff invite</p>
      <h1 className="mt-xs font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-md">
        Join {invite.school.name}
      </h1>
      <p className="mt-sm text-pretty font-body text-body-md text-on-surface-variant">
        You&apos;ve been invited as a teacher. Set up your account for <strong>{invite.email}</strong>.
        If you already have a SAM account with this email, enter that account&apos;s password.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-xl flex flex-col gap-md">
        {formError && <Alert>{formError}</Alert>}
        <TextField
          id="invite-name"
          name="name"
          label="Full name"
          autoComplete="name"
          placeholder="Your full name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
        />
        <TextField
          id="invite-password"
          name="password"
          type="password"
          label="Password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />
        <TextField
          id="invite-confirm-password"
          name="confirmPassword"
          type="password"
          label="Confirm password"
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
          {submitting ? 'Accepting invite…' : 'Accept invite'}
        </button>
      </form>
    </AuthLayout>
  )
}
