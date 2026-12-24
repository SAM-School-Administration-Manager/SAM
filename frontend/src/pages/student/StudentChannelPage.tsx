import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { FullPageLoader } from '../../components/ui/FullPageLoader'
import { TextField } from '../../components/ui/TextField'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import type { ChannelAddResult } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { AuthLayout, authActionLinkClass } from '../../layouts/AuthLayout'

type ChannelType = 'EMAIL' | 'SMS' | 'WHATSAPP'

const CHANNEL_OPTIONS: Array<{ value: ChannelType; label: string }> = [
  { value: 'EMAIL', label: 'Email' },
  { value: 'SMS', label: 'Phone (SMS)' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
]

export function StudentChannelPage() {
  const navigate = useNavigate()
  const { user, activeSchool, logout, reloadMe } = useAuth()

  const [type, setType] = useState<ChannelType>('EMAIL')
  const [value, setValue] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [channel, setChannel] = useState<ChannelAddResult['channel'] | null>(null)
  const [devOtp, setDevOtp] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [info, setInfo] = useState<string | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)

  if (!user) return <FullPageLoader />

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } finally {
      setLoggingOut(false)
    }
  }

  async function handleSendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setErrors({})
    setInfo(null)

    if (!value.trim()) {
      setErrors({ value: type === 'EMAIL' ? 'Enter an email address' : 'Enter a phone number' })
      return
    }

    setSubmitting(true)
    try {
      const result = await apiFetch<ChannelAddResult>(`/schools/${activeSchool!.id}/channels`, {
        method: 'POST',
        body: { type, value: value.trim() },
      })
      setChannel(result.channel)
      setDevOtp(result.devOtp ?? null)
      setCode('')
      if (result.verified) {
        await reloadMe()
        navigate('/student', { replace: true })
        return
      }
      setInfo(`We sent a 6-digit verification code to ${result.channel.value}.`)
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

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!channel) return
    setFormError(null)
    setErrors({})

    if (!/^\d{6}$/.test(code.trim())) {
      setErrors({ code: 'Enter the 6-digit verification code' })
      return
    }

    setSubmitting(true)
    try {
      await apiFetch(`/schools/${activeSchool!.id}/channels/${channel.id}/verify`, {
        method: 'POST',
        body: { code: code.trim() },
      })
      await reloadMe()
      navigate('/student', { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        const serverErrors = fieldErrorsFrom(error)
        if (error.code === 'INVALID_OTP' || error.code === 'OTP_EXPIRED') {
          serverErrors.code = error.message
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

  async function handleResend() {
    if (!channel) return
    setFormError(null)
    setErrors({})
    setSubmitting(true)
    try {
      const result = await apiFetch<ChannelAddResult>(
        `/schools/${activeSchool!.id}/channels/${channel.id}/resend`,
        { method: 'POST' },
      )
      setDevOtp(result.devOtp ?? null)
      setInfo(`A new verification code was sent to ${channel.value}.`)
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : 'Unable to resend the code right now.')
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
      <div className="flex items-center gap-sm">
        {[1, 2].map((step) => (
          <span
            key={step}
            className={`h-1.5 flex-1 rounded-full ${step === 2 ? 'bg-secondary' : 'bg-surface-container-high'}`}
          />
        ))}
      </div>
      <p className="mt-lg font-label text-label-sm uppercase text-accent">Step 2 of 2 · Student setup</p>
      <h1 className="mt-xs font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-md">
        Verify a recovery channel
      </h1>
      <p className="mt-sm text-pretty font-body text-body-md text-on-surface-variant">
        Add an email address or phone number so {activeSchool?.name} can reach you with announcements
        and help you recover your account.
      </p>

      {formError && (
        <div className="mt-lg">
          <Alert>{formError}</Alert>
        </div>
      )}

      {!channel ? (
        <form onSubmit={handleSendCode} noValidate className="mt-xl flex flex-col gap-md">
          <div>
            <label htmlFor="student-channel-type" className="font-label text-label-md text-on-surface">
              Channel type
            </label>
            <select
              id="student-channel-type"
              value={type}
              onChange={(event) => setType(event.target.value as ChannelType)}
              className="mt-xs h-12 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {CHANNEL_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <TextField
            id="student-channel-value"
            name="value"
            type={type === 'EMAIL' ? 'email' : 'tel'}
            label={type === 'EMAIL' ? 'Email address' : 'Phone number'}
            autoComplete={type === 'EMAIL' ? 'email' : 'tel'}
            placeholder={type === 'EMAIL' ? 'you@example.com' : '08031234567'}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            error={errors.value}
          />
          <button
            type="submit"
            disabled={submitting}
            className="mt-sm inline-flex h-12 w-full items-center justify-center rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Sending code…' : 'Send verification code'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerify} noValidate className="mt-xl flex flex-col gap-md">
          {info && <Alert tone="info">{info}</Alert>}
          {devOtp && (
            <Alert tone="info">
              Development mode code: <strong className="font-mono">{devOtp}</strong>
            </Alert>
          )}
          <TextField
            id="student-channel-code"
            name="code"
            inputMode="numeric"
            maxLength={6}
            label="6-digit code"
            autoComplete="one-time-code"
            placeholder="123456"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            error={errors.code}
          />
          <button
            type="submit"
            disabled={submitting}
            className="mt-sm inline-flex h-12 w-full items-center justify-center rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Verifying…' : 'Verify and finish setup'}
          </button>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <button
              type="button"
              onClick={() => void handleResend()}
              disabled={submitting}
              className="font-label text-label-md text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
            >
              Resend code
            </button>
            <button
              type="button"
              onClick={() => {
                setChannel(null)
                setDevOtp(null)
                setInfo(null)
                setErrors({})
              }}
              className="font-label text-label-md text-on-surface-variant underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Use a different contact
            </button>
          </div>
        </form>
      )}
    </AuthLayout>
  )
}
