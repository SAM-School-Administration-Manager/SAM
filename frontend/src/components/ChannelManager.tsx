import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from './ui/Alert'
import { TextField } from './ui/TextField'
import { ApiError, apiFetch, fieldErrorsFrom } from '../lib/api'
import type { ChannelAddResult, ChannelLink } from '../lib/types'

type ChannelType = 'EMAIL' | 'SMS' | 'WHATSAPP'

const OPTIONS: Array<{ value: ChannelType; label: string }> = [
  { value: 'EMAIL', label: 'Email' },
  { value: 'SMS', label: 'Phone (SMS)' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
]

export function ChannelManager({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const [type, setType] = useState<ChannelType>('EMAIL')
  const [value, setValue] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [pending, setPending] = useState<ChannelLink | null>(null)
  const [code, setCode] = useState('')
  const [devOtp, setDevOtp] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const channelsQuery = useQuery({
    queryKey: ['channels', schoolId],
    queryFn: () => apiFetch<ChannelLink[]>(`/schools/${schoolId}/channels`),
  })

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setErrors({})
    setSuccess(null)
    if (!value.trim()) {
      setErrors({ value: type === 'EMAIL' ? 'Enter an email address' : 'Enter a phone number' })
      return
    }
    setSubmitting(true)
    try {
      const result = await apiFetch<ChannelAddResult>(`/schools/${schoolId}/channels`, {
        method: 'POST',
        body: { type, value: value.trim() },
      })
      await queryClient.invalidateQueries({ queryKey: ['channels', schoolId] })
      if (result.verified) {
        setSuccess(`${result.channel.value} is already verified.`)
        setPending(null)
        setDevOtp(null)
        setValue('')
      } else {
        setPending(result.channel)
        setDevOtp(result.devOtp ?? null)
        setCode('')
      }
    } catch (error) {
      if (error instanceof ApiError) {
        const serverErrors = fieldErrorsFrom(error)
        if (Object.keys(serverErrors).length > 0) setErrors(serverErrors)
        else setFormError(error.message)
      } else {
        setFormError('Unable to add that channel right now.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!pending) return
    setFormError(null)
    setErrors({})
    if (!/^\d{6}$/.test(code.trim())) {
      setErrors({ code: 'Enter the 6-digit verification code' })
      return
    }
    setSubmitting(true)
    try {
      await apiFetch(`/schools/${schoolId}/channels/${pending.id}/verify`, {
        method: 'POST',
        body: { code: code.trim() },
      })
      setSuccess(`${pending.value} verified.`)
      setPending(null)
      setDevOtp(null)
      setCode('')
      setValue('')
      await queryClient.invalidateQueries({ queryKey: ['channels', schoolId] })
    } catch (error) {
      if (error instanceof ApiError) {
        const serverErrors = fieldErrorsFrom(error)
        if (error.code === 'INVALID_OTP' || error.code === 'OTP_EXPIRED') {
          serverErrors.code = error.message
        }
        if (Object.keys(serverErrors).length > 0) setErrors(serverErrors)
        else setFormError(error.message)
      } else {
        setFormError('Unable to verify that code right now.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleResend(channel: ChannelLink) {
    setFormError(null)
    setSuccess(null)
    setSubmitting(true)
    try {
      const result = await apiFetch<ChannelAddResult>(
        `/schools/${schoolId}/channels/${channel.id}/resend`,
        { method: 'POST' },
      )
      setPending(result.channel)
      setDevOtp(result.devOtp ?? null)
      setCode('')
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : 'Unable to resend the code.')
    } finally {
      setSubmitting(false)
    }
  }

  const channels = channelsQuery.data ?? []

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <h2 className="font-title text-title-lg text-on-surface">Recovery &amp; announcement channels</h2>
      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
        Keep at least one verified email or phone number so your school can reach you.
      </p>

      {channelsQuery.isPending ? (
        <div className="mt-lg flex flex-col gap-sm" aria-label="Loading channels">
          {[0, 1].map((item) => (
            <div key={item} className="h-14 animate-pulse rounded-xl bg-surface-container-low" />
          ))}
        </div>
      ) : channels.length > 0 ? (
        <ul className="mt-lg flex flex-col gap-sm">
          {channels.map((channel) => (
            <li
              key={channel.id}
              className="flex flex-wrap items-center justify-between gap-sm rounded-xl border border-outline-variant/60 bg-surface-container-low/60 px-md py-sm"
            >
              <div className="min-w-0">
                <p className="font-label text-label-md text-on-surface">{channel.value}</p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {channel.type === 'EMAIL' ? 'Email' : channel.type === 'SMS' ? 'Phone (SMS)' : 'WhatsApp'}
                </p>
              </div>
              <div className="flex items-center gap-sm">
                <span
                  className={`rounded-full px-sm py-[2px] font-label text-[11px] uppercase ${
                    channel.verifiedAt ? 'bg-success/10 text-success' : 'bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {channel.verifiedAt ? 'Verified' : 'Pending'}
                </span>
                {!channel.verifiedAt && (
                  <button
                    type="button"
                    onClick={() => void handleResend(channel)}
                    disabled={submitting}
                    className="font-label text-label-md text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                  >
                    Send code
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-lg font-body text-body-sm text-on-surface-variant">No channels added yet.</p>
      )}

      <div className="mt-lg border-t border-outline-variant/70 pt-lg">
        {formError && (
          <div className="mb-md">
            <Alert>{formError}</Alert>
          </div>
        )}
        {success && (
          <div className="mb-md">
            <Alert tone="success">{success}</Alert>
          </div>
        )}

        {!pending ? (
          <form onSubmit={handleAdd} noValidate className="grid grid-cols-1 gap-md sm:grid-cols-[160px_1fr_auto] sm:items-end">
            <div>
              <label htmlFor="channel-manager-type" className="font-label text-label-md text-on-surface">
                Type
              </label>
              <select
                id="channel-manager-type"
                value={type}
                onChange={(event) => setType(event.target.value as ChannelType)}
                className="mt-xs h-12 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              >
                {OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <TextField
              id="channel-manager-value"
              name="value"
              type={type === 'EMAIL' ? 'email' : 'tel'}
              label={type === 'EMAIL' ? 'Email address' : 'Phone number'}
              placeholder={type === 'EMAIL' ? 'you@example.com' : '08031234567'}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              error={errors.value}
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-12 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary transition-colors hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {submitting ? 'Sending…' : 'Add channel'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerify} noValidate className="flex flex-col gap-md">
            <p className="font-body text-body-sm text-on-surface-variant">
              Enter the 6-digit code sent to <strong className="text-on-surface">{pending.value}</strong>.
            </p>
            {devOtp && (
              <Alert tone="info">
                Development mode code: <strong className="font-mono">{devOtp}</strong>
              </Alert>
            )}
            <div className="flex flex-col gap-sm sm:flex-row sm:items-end">
              <TextField
                id="channel-manager-code"
                name="code"
                inputMode="numeric"
                maxLength={6}
                label="Verification code"
                placeholder="123456"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                error={errors.code}
                className="sm:flex-1"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-12 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary transition-colors hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-60"
              >
                {submitting ? 'Verifying…' : 'Verify'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPending(null)
                  setDevOtp(null)
                  setErrors({})
                }}
                className="inline-flex h-12 items-center justify-center rounded-full border border-outline-variant px-lg font-label text-label-md text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Cancel
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleResend(pending)}
              disabled={submitting}
              className="self-start font-label text-label-md text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
            >
              Resend code
            </button>
          </form>
        )}
      </div>
    </section>
  )
}
