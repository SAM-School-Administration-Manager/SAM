import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { FullPageLoader } from '../../components/ui/FullPageLoader'
import { TextField } from '../../components/ui/TextField'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import { schoolHostname } from '../../lib/slug'
import type { InvitePreview } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { AuthLayout, authActionLinkClass } from '../../layouts/AuthLayout'

function previewErrorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Unable to reach the server. Check your connection and try again.'
}

export function AcceptInvitePage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')?.trim() ?? ''
  const navigate = useNavigate()
  const { acceptInvite } = useAuth()

  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const previewQuery = useQuery({
    queryKey: ['invite', token],
    queryFn: () =>
      apiFetch<{ invite: InvitePreview }>(`/invites/${encodeURIComponent(token)}`, {
        auth: false,
      }),
    enabled: token.length > 0,
    retry: false,
  })

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const nextErrors: Record<string, string> = {}
    if (name.trim().length < 2) nextErrors.name = 'Name must be at least 2 characters'
    if (password.length < 8) nextErrors.password = 'Password must be at least 8 characters'
    else if (password.length > 128) nextErrors.password = 'Password must be at most 128 characters'
    if (confirmPassword !== password) nextErrors.confirmPassword = 'Passwords do not match'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      const result = await acceptInvite(token, { name: name.trim(), password })
      navigate(result.activeSchool?.role === 'STAFF' ? '/staff' : '/admin', { replace: true })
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

  if (!token) {
    return (
      <AuthLayout width="max-w-xl" action={<Link to="/login" className={authActionLinkClass}>Log in</Link>}>
        <p className="font-label text-label-sm uppercase text-accent">Staff invitation</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          This invitation link is incomplete
        </h1>
        <p className="mt-sm font-body text-body-md text-on-surface-variant">
          Ask your school administrator to resend the invitation email, then open the link in it.
        </p>
      </AuthLayout>
    )
  }

  if (previewQuery.isPending) {
    return <FullPageLoader label="Checking your invitation…" />
  }

  if (previewQuery.isError) {
    return (
      <AuthLayout width="max-w-xl" action={<Link to="/login" className={authActionLinkClass}>Log in</Link>}>
        <p className="font-label text-label-sm uppercase text-accent">Staff invitation</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Invitation unavailable
        </h1>
        <div className="mt-md">
          <Alert>{previewErrorMessage(previewQuery.error)}</Alert>
        </div>
        <p className="mt-md font-body text-body-sm text-on-surface-variant">
          Invitations expire or can be revoked. Ask your school administrator to send a fresh one.
        </p>
      </AuthLayout>
    )
  }

  const invite = previewQuery.data.invite

  return (
    <AuthLayout width="max-w-xl">
      <p className="font-label text-label-sm uppercase text-accent">Staff invitation</p>
      <h1 className="mt-xs font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-md">
        Join {invite.school.name}
      </h1>
      <p className="mt-sm text-pretty font-body text-body-md text-on-surface-variant">
        You&apos;ve been invited as staff for{' '}
        <span className="font-label text-on-surface">{invite.email}</span> at{' '}
        {schoolHostname(invite.school.slug)}. Set your name and password to activate your staff
        account.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-xl flex flex-col gap-md">
        {formError && <Alert>{formError}</Alert>}

        <TextField
          id="invite-name"
          name="name"
          label="Full name"
          autoComplete="name"
          placeholder="Grace Teacher"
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
          placeholder="Repeat your password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          error={errors.confirmPassword}
        />

        <button
          type="submit"
          disabled={submitting}
          className="mt-sm inline-flex h-12 w-full items-center justify-center gap-sm rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Accepting invitation…' : 'Accept invitation'}
        </button>
      </form>
    </AuthLayout>
  )
}
