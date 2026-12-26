import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { TextField } from '../../components/ui/TextField'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import { formatNaira } from '../../lib/money'
import { buildSuggestedSlug, isValidSlug, rootDomain, sanitizeSlugInput } from '../../lib/slug'
import type { PlanPublic, PublicPlansResponse, SlugAvailability, SignupInput } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { AuthLayout, BackToHomeLink } from '../../layouts/AuthLayout'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type SlugCheckStatus = 'idle' | 'checking' | 'available' | 'invalid' | 'reserved' | 'taken' | 'error'

type SlugCheck = {
  status: SlugCheckStatus
  slug: string
}

export function SignupPage() {
  const { signup } = useAuth()
  const [searchParams] = useSearchParams()
  const selectedPlanCode = searchParams.get('plan')?.trim() || null

  const plansQuery = useQuery({
    queryKey: ['public-plans'],
    queryFn: () => apiFetch<PublicPlansResponse>('/public/plans', { auth: false }),
    enabled: Boolean(selectedPlanCode),
    retry: false,
  })
  const selectedPlan: PlanPublic | undefined = selectedPlanCode
    ? plansQuery.data?.plans.find((plan) => plan.code === selectedPlanCode)
    : undefined

  function planSummaryText(): string {
    if (!selectedPlanCode) return "You'll start on a 14-day free trial."
    const planName = selectedPlan?.name ?? selectedPlanCode
    if (!selectedPlan) {
      return `Selected plan: ${planName} — you'll start on a 14-day free trial.`
    }
    if (selectedPlan.isCustomPricing) {
      return `Selected plan: ${planName} — you'll start on a 14-day free trial. Custom pricing is confirmed by SAM.`
    }
    if (selectedPlan.pricePerTerm === 0) {
      return `Selected plan: ${planName} — you'll start on a 14-day free trial, then stay on the Free plan.`
    }
    return `Selected plan: ${planName} — you'll start on a 14-day free trial, then ${formatNaira(selectedPlan.pricePerTerm)} per term (placeholder pricing).`
  }

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [schoolName, setSchoolName] = useState('')
  const [slugOverride, setSlugOverride] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [slugCheck, setSlugCheck] = useState<SlugCheck>({ status: 'idle', slug: '' })

  const generatedSlug = useMemo(() => buildSuggestedSlug(schoolName), [schoolName])
  const effectiveSlug = slugOverride !== null ? slugOverride : generatedSlug
  const isManualSlug = slugOverride !== null && slugOverride !== ''
  const domain = rootDomain()

  const localSlugInvalid = effectiveSlug !== '' && !isValidSlug(effectiveSlug)
  const slugStatus: SlugCheckStatus = !effectiveSlug
    ? 'idle'
    : localSlugInvalid
      ? 'invalid'
      : slugCheck.slug !== effectiveSlug
        ? 'checking'
        : slugCheck.status

  useEffect(() => {
    if (!effectiveSlug || !isValidSlug(effectiveSlug)) return

    let cancelled = false
    const timer = window.setTimeout(() => {
      setSlugCheck({ status: 'checking', slug: effectiveSlug })
      apiFetch<SlugAvailability>(`/schools/slug-available?slug=${encodeURIComponent(effectiveSlug)}`, {
        auth: false,
      })
        .then((result) => {
          if (cancelled) return
          if (result.available) {
            setSlugCheck({ status: 'available', slug: effectiveSlug })
          } else {
            setSlugCheck({ status: result.reason, slug: effectiveSlug })
          }
        })
        .catch(() => {
          if (!cancelled) setSlugCheck({ status: 'error', slug: effectiveSlug })
        })
    }, 350)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [effectiveSlug])

  function validate(): Record<string, string> {
    const next: Record<string, string> = {}
    if (name.trim().length < 2) next.name = 'Name must be at least 2 characters'
    else if (name.trim().length > 100) next.name = 'Name is too long'
    if (!EMAIL_REGEX.test(email.trim())) next.email = 'Enter a valid email address'
    if (password.length < 8) next.password = 'Password must be at least 8 characters'
    else if (password.length > 128) next.password = 'Password must be at most 128 characters'
    if (confirmPassword !== password) next.confirmPassword = 'Passwords do not match'
    if (schoolName.trim().length < 2) next.schoolName = 'School name must be at least 2 characters'
    else if (schoolName.trim().length > 120) next.schoolName = 'School name is too long'

    if (isManualSlug) {
      if (!isValidSlug(effectiveSlug)) {
        next.schoolSlug =
          'School URL must be 3–40 characters: lowercase letters, numbers, or hyphens, starting and ending with a letter or number'
      } else if (slugStatus === 'taken') {
        next.schoolSlug = 'That school URL is already taken. Please choose another.'
      } else if (slugStatus === 'reserved') {
        next.schoolSlug = 'That school URL is reserved. Please choose another.'
      }
    }
    return next
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const nextErrors = validate()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const payload: SignupInput = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      schoolName: schoolName.trim(),
      ...(isManualSlug ? { schoolSlug: effectiveSlug } : {}),
      ...(selectedPlan && !selectedPlan.isCustomPricing ? { planCode: selectedPlan.code } : {}),
    }

    setSubmitting(true)
    try {
      await signup(payload)
    } catch (error) {
      if (error instanceof ApiError) {
        const serverErrors = fieldErrorsFrom(error)
        if (error.code === 'EMAIL_TAKEN') {
          serverErrors.email = error.message
        } else if (error.code === 'SLUG_TAKEN') {
          serverErrors.schoolSlug = error.message
        }
        if (Object.keys(serverErrors).length > 0) {
          setErrors(serverErrors)
        } else {
          setFormError(error.message)
        }
      } else {
        setFormError('Unable to reach the server. Check your connection and try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  function renderSlugStatus() {
    if (slugStatus === 'idle') return null

    switch (slugStatus) {
      case 'checking':
        return (
          <p className="font-body text-body-sm text-on-surface-variant" aria-live="polite">
            Checking availability…
          </p>
        )
      case 'available':
        return (
          <p className="flex items-center gap-xs font-body text-body-sm text-success" aria-live="polite">
            <span className="inline-block h-2 w-2 rounded-full bg-success" aria-hidden="true" />
            {effectiveSlug}.{domain} is available
          </p>
        )
      case 'taken':
        return (
          <p
            className={`font-body text-body-sm ${isManualSlug ? 'text-error' : 'text-on-surface-variant'}`}
            aria-live="polite"
          >
            {isManualSlug
              ? 'That school URL is already taken. Please choose another.'
              : 'That URL is taken — a unique suffix will be added automatically.'}
          </p>
        )
      case 'reserved':
        return (
          <p
            className={`font-body text-body-sm ${isManualSlug ? 'text-error' : 'text-on-surface-variant'}`}
            aria-live="polite"
          >
            {isManualSlug
              ? 'That school URL is reserved. Please choose another.'
              : 'That URL is reserved — a variation will be chosen automatically.'}
          </p>
        )
      case 'invalid':
        return (
          <p className="font-body text-body-sm text-error" aria-live="polite">
            Use 3–40 lowercase letters, numbers, or hyphens, starting and ending with a letter or
            number.
          </p>
        )
      case 'error':
        return (
          <p className="font-body text-body-sm text-on-surface-variant" aria-live="polite">
            Couldn&apos;t check availability right now — we&apos;ll verify when you submit.
          </p>
        )
    }
  }

  const slugFieldError = errors.schoolSlug

  return (
    <AuthLayout
      width="max-w-xl"
      action={<BackToHomeLink />}
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-container-high">
        <svg width="32" height="32" viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <path
            d="M20 6L34 13V34H6V13L20 6Z"
            fill="#FFFDF9"
            stroke="#181E4B"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M14 34V23H26V34" stroke="#181E4B" strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="20" cy="16" r="2.4" fill="#F1A501" />
        </svg>
      </div>

      <p className="mt-lg font-label text-label-sm uppercase text-accent">Sign up</p>
      <h1 className="mt-xs font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-md">
        Create your school&apos;s SAM account
      </h1>
      <p className="mt-sm text-pretty font-body text-body-md text-on-surface-variant">
        Set up your administrator account and school workspace. You can configure classes, staff and
        your public site next.
      </p>

      <div className="mt-md flex flex-col gap-xs rounded-xl border border-outline-variant/70 bg-surface-container-low px-md py-sm">
        <p className="font-body text-body-sm text-on-surface-variant">{planSummaryText()}</p>
        <div className="flex flex-wrap items-center gap-md">
          <Link
            to="/pricing"
            className="font-label text-label-md text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Compare plans
          </Link>
          {selectedPlanCode && (
            <Link
              to="/pricing"
              className="font-body text-body-sm text-on-surface-variant underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Change selected plan
            </Link>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-xl flex flex-col gap-md">
        {formError && <Alert>{formError}</Alert>}

        <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
          <TextField
            id="signup-name"
            name="name"
            label="Full name"
            autoComplete="name"
            placeholder="Ada Obi"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={errors.name}
          />
          <TextField
            id="signup-email"
            name="email"
            type="email"
            label="Email address"
            autoComplete="email"
            placeholder="you@school.edu"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors.email}
          />
        </div>

        <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
          <TextField
            id="signup-password"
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
            id="signup-confirm-password"
            name="confirmPassword"
            type="password"
            label="Confirm password"
            autoComplete="new-password"
            placeholder="Repeat your password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            error={errors.confirmPassword}
          />
        </div>

        <div className="flex flex-col gap-md">
          <TextField
            id="signup-school-name"
            name="schoolName"
            label="School name"
            autoComplete="organization"
            placeholder="Bright Stars Academy"
            value={schoolName}
            onChange={(event) => setSchoolName(event.target.value)}
            error={errors.schoolName}
          />

          <div className="flex flex-col gap-xs">
            <label htmlFor="signup-slug" className="font-label text-label-md text-on-surface">
              School URL
            </label>
            <div
              className={`flex h-12 w-full items-center overflow-hidden rounded-xl border bg-surface transition-colors duration-150 focus-within:ring-2 focus-within:ring-primary ${
                slugFieldError ? 'border-error' : 'border-outline-variant hover:border-outline'
              }`}
            >
              <input
                id="signup-slug"
                name="schoolSlug"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="auto-generated"
                value={slugOverride !== null ? slugOverride : generatedSlug}
                onChange={(event) => setSlugOverride(sanitizeSlugInput(event.target.value))}
                aria-invalid={slugFieldError ? true : undefined}
                aria-describedby={`signup-slug-status${slugFieldError ? ' signup-slug-error' : ''}`}
                className="h-full min-w-0 flex-1 bg-transparent px-md font-mono text-mono-sm text-on-surface placeholder:text-outline focus:outline-none"
              />
              <span className="flex h-full shrink-0 items-center border-l border-outline-variant bg-surface-container-low px-md font-mono text-mono-sm text-on-surface-variant">
                .{domain}
              </span>
            </div>
            <div id="signup-slug-status" className="min-h-[22px]">
              {slugFieldError ? (
                <p id="signup-slug-error" className="font-body text-body-sm text-error">
                  {slugFieldError}
                </p>
              ) : (
                renderSlugStatus()
              )}
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-sm inline-flex h-12 w-full items-center justify-center gap-sm rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Creating your school account…' : 'Create school account'}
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
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-label text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Log in
        </Link>
      </p>
    </AuthLayout>
  )
}

