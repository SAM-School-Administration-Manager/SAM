import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../ui/Alert'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import type {
  Channel,
  ChannelAddResult,
  ChannelOtpResult,
  ChannelType,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

export const CHANNEL_TYPE_LABELS: Record<ChannelType, string> = {
  EMAIL: 'Email',
  SMS: 'SMS',
  WHATSAPP: 'WhatsApp',
}

type ChannelRelationship = 'SELF' | 'GUARDIAN' | 'WARD'

const RELATIONSHIP_LABELS: Record<ChannelRelationship, string> = {
  SELF: 'Self',
  GUARDIAN: 'Guardian',
  WARD: 'Ward (student)',
}

function relationshipLabel(value: string): string {
  if (value in RELATIONSHIP_LABELS) {
    return RELATIONSHIP_LABELS[value as ChannelRelationship]
  }
  return value
}

const inputClass =
  'h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary'
const primaryButtonClass =
  'inline-flex h-10 items-center justify-center gap-sm rounded-full bg-primary px-md font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'
const secondaryButtonClass =
  'inline-flex h-10 items-center justify-center gap-sm rounded-full border border-outline-variant bg-surface px-md font-label text-label-md text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

export function ChannelManager({
  onVerified,
  addButtonLabel = 'Add channel',
}: {
  onVerified?: () => void | Promise<void>
  addButtonLabel?: string
}) {
  const queryClient = useQueryClient()
  const { reloadMe, user } = useAuth()

  const channelsQuery = useQuery({
    queryKey: ['channels'],
    queryFn: () => apiFetch<{ channels: Channel[] }>('/channels'),
  })

  const [addType, setAddType] = useState<ChannelType>('EMAIL')
  const [addValue, setAddValue] = useState('')
  const [addRelationship, setAddRelationship] = useState<ChannelRelationship>('SELF')
  const [addError, setAddError] = useState<string | null>(null)
  const [addFieldErrors, setAddFieldErrors] = useState<Record<string, string>>({})
  const [adding, setAdding] = useState(false)

  const [devOtps, setDevOtps] = useState<Record<string, string>>({})
  const [otpValues, setOtpValues] = useState<Record<string, string>>({})
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null)
  const [busyChannelId, setBusyChannelId] = useState<string | null>(null)
  const [verifyError, setVerifyError] = useState<string | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [sendingId, setSendingId] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const channels = channelsQuery.data?.channels ?? []

  async function refreshChannels() {
    await queryClient.invalidateQueries({ queryKey: ['channels'] })
  }

  async function sendOtp(channel: Channel) {
    setVerifyError(null)
    setMessage(null)
    setSendingId(channel.id)
    try {
      const result = await apiFetch<ChannelOtpResult>(`/channels/${channel.id}/send-otp`, {
        method: 'POST',
      })
      setActiveChannelId(channel.id)
      if (result.devOtp) {
        setDevOtps((current) => ({ ...current, [channel.id]: result.devOtp! }))
      }
      setOtpValues((current) => ({ ...current, [channel.id]: '' }))
      setMessage(`Verification code sent to ${channel.value}.`)
      await refreshChannels()
    } catch (error) {
      setVerifyError(
        error instanceof ApiError ? error.message : 'Could not send the verification code.',
      )
    } finally {
      setSendingId(null)
    }
  }

  async function verifyChannel(event: FormEvent<HTMLFormElement>, channel: Channel) {
    event.preventDefault()
    setVerifyError(null)
    setMessage(null)
    const otp = (otpValues[channel.id] ?? '').trim()
    if (!/^\d{6}$/.test(otp)) {
      setVerifyError('Enter the 6-digit verification code.')
      return
    }
    setBusyChannelId(channel.id)
    try {
      await apiFetch(`/channels/${channel.id}/verify`, {
        method: 'POST',
        body: { otp },
      })
      setDevOtps((current) => {
        const next = { ...current }
        delete next[channel.id]
        return next
      })
      setActiveChannelId((current) => (current === channel.id ? null : current))
      setMessage(`${CHANNEL_TYPE_LABELS[channel.type]} channel verified.`)
      await refreshChannels()
      await reloadMe()
      await onVerified?.()
    } catch (error) {
      if (error instanceof ApiError && error.code === 'OTP_ATTEMPTS_EXCEEDED') {
        setVerifyError(error.message)
      } else if (error instanceof ApiError) {
        setVerifyError(error.message)
      } else {
        setVerifyError('Could not verify the code. Try again.')
      }
    } finally {
      setBusyChannelId(null)
    }
  }

  async function handleAddChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAddError(null)
    setAddFieldErrors({})
    setMessage(null)
    const value = addValue.trim()
    if (!value) {
      setAddFieldErrors({ value: 'Enter a channel value' })
      return
    }
    setAdding(true)
    try {
      const body: { type: ChannelType; value: string; relationship?: ChannelRelationship } = {
        type: addType,
        value,
      }
      if (addRelationship !== 'SELF') body.relationship = addRelationship
      const result = await apiFetch<ChannelAddResult>('/channels', {
        method: 'POST',
        body,
      })
      setAddValue('')
      setAddRelationship('SELF')
      await refreshChannels()
      if (result.devOtp) {
        setDevOtps((current) => ({ ...current, [result.channel.id]: result.devOtp! }))
        setOtpValues((current) => ({ ...current, [result.channel.id]: '' }))
        setActiveChannelId(result.channel.id)
        setMessage(`Channel added. Enter the verification code sent to ${result.channel.value}.`)
      } else if (result.channel.verified || result.verified) {
        setMessage('Channel verified and linked to your account.')
        await reloadMe()
        await onVerified?.()
      } else {
        setMessage('Channel added. Request a code to verify it.')
      }
    } catch (error) {
      if (error instanceof ApiError) {
        const details = fieldErrorsFrom(error)
        const valueError =
          details.value ??
          details[''] ??
          Object.entries(details).find(([path]) => path.endsWith('value'))?.[1]
        if (valueError) setAddFieldErrors({ value: valueError })
        else setAddError(error.message)
      } else {
        setAddError('Could not add the channel. Try again.')
      }
    } finally {
      setAdding(false)
    }
  }

  async function handleRemoveChannel(channel: Channel) {
    setRemoveError(null)
    setVerifyError(null)
    setMessage(null)
    setRemovingId(channel.id)
    try {
      await apiFetch(`/channels/${channel.id}`, { method: 'DELETE' })
      setDevOtps((current) => {
        const next = { ...current }
        delete next[channel.id]
        return next
      })
      if (activeChannelId === channel.id) setActiveChannelId(null)
      setMessage(`${CHANNEL_TYPE_LABELS[channel.type]} channel removed.`)
      await refreshChannels()
      await reloadMe()
      await onVerified?.()
    } catch (error) {
      if (error instanceof ApiError) {
        setRemoveError(error.message)
      } else {
        setRemoveError('Could not remove the channel. Try again.')
      }
    } finally {
      setRemovingId(null)
    }
  }

  const verifiedCount = channels.filter((channel) => channel.verified).length

  return (
    <div className="flex flex-col gap-lg">
      {message && <Alert tone="success">{message}</Alert>}
      {verifyError && <Alert>{verifyError}</Alert>}
      {removeError && <Alert>{removeError}</Alert>}
      {addError && <Alert>{addError}</Alert>}

      <section>
        <div className="flex flex-wrap items-center justify-between gap-sm">
          <h2 className="font-title text-title-md text-on-surface">Your announcement channels</h2>
          <span className="rounded-full bg-surface-container-low px-md py-xs font-label text-label-sm text-on-surface-variant">
            {verifiedCount} verified · {channels.length} total
          </span>
        </div>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          School announcements, recovery codes and notices are delivered to verified channels only.
        </p>

        {channelsQuery.isPending && (
          <div className="mt-md animate-pulse space-y-sm rounded-xl border border-outline-variant/60 bg-surface p-md">
            <div className="h-4 w-40 rounded bg-surface-container-high" />
            <div className="h-10 w-full rounded-xl bg-surface-container-low" />
          </div>
        )}

        {channelsQuery.isError && (
          <div className="mt-md">
            <Alert>
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <span>We couldn&apos;t load your channels.</span>
                <button
                  type="button"
                  onClick={() => void channelsQuery.refetch()}
                  className="font-label text-label-md underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            </Alert>
          </div>
        )}

        {!channelsQuery.isPending && !channelsQuery.isError && channels.length === 0 && (
          <p className="mt-md rounded-xl border border-dashed border-outline-variant bg-surface-container-low/50 p-md font-body text-body-sm text-on-surface-variant">
            No channels linked yet. Add an email address or phone number below to receive notices.
          </p>
        )}

        {channels.length > 0 && (
          <ul className="mt-md flex flex-col gap-sm">
            {channels.map((channel) => {
              const isActive = activeChannelId === channel.id
              const devOtp = devOtps[channel.id]
              return (
                <li
                  key={channel.id}
                  className={`rounded-xl border p-md ${
                    channel.verified
                      ? 'border-success/30 bg-success/5'
                      : 'border-outline-variant/70 bg-surface-container-low/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-sm">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-sm">
                        <span className="rounded-full bg-surface-container-high px-sm py-[2px] font-label text-label-sm text-on-surface-variant">
                          {CHANNEL_TYPE_LABELS[channel.type]}
                        </span>
                        <span className="rounded-full bg-surface-container-high px-sm py-[2px] font-label text-label-sm text-on-surface-variant">
                          {relationshipLabel(channel.relationship)}
                        </span>
                        <p className="break-all font-label text-label-md text-on-surface">
                          {channel.value}
                        </p>
                      </div>
                      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                        {channel.verified
                          ? 'Verified — ready for announcements and recovery.'
                          : 'Not verified yet. Verify this channel to receive notices.'}
                      </p>
                      {channel.relationship !== 'SELF' && (
                        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                          {channel.relationship === 'GUARDIAN'
                            ? 'This is a guardian contact channel linked to your account.'
                            : channel.relationship === 'WARD'
                              ? 'This channel belongs to a student (ward) in your care.'
                              : `Linked relationship: ${channel.relationship}.`}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-xs">
                      {channel.verified ? (
                        <span className="inline-flex items-center gap-xs rounded-full bg-success/10 px-md py-xs font-label text-label-sm text-success">
                          ✓ Verified
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void sendOtp(channel)}
                            disabled={sendingId === channel.id}
                            className={secondaryButtonClass}
                          >
                            {sendingId === channel.id
                              ? 'Sending…'
                              : isActive
                                ? 'Resend code'
                                : 'Send code'}
                          </button>
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => setActiveChannelId(channel.id)}
                              className={primaryButtonClass}
                            >
                              Enter code
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRemoveChannel(channel)}
                        disabled={removingId === channel.id}
                        aria-label={`Remove ${channel.value}`}
                        className="inline-flex h-10 items-center justify-center rounded-full border border-error/40 bg-surface px-md font-label text-label-md text-error transition-colors duration-150 hover:bg-error/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {removingId === channel.id ? 'Removing…' : 'Remove'}
                      </button>
                    </div>
                  </div>

                  {isActive && !channel.verified && (
                    <form
                      onSubmit={(event) => void verifyChannel(event, channel)}
                      className="mt-md border-t border-outline-variant/60 pt-md"
                    >
                      {devOtp && (
                        <p className="mb-sm rounded-lg border border-secondary/40 bg-surface-container-high px-md py-sm font-body text-body-sm text-on-surface">
                          Development mode: use verification code{' '}
                          <span className="font-mono text-mono-sm font-semibold">{devOtp}</span>
                        </p>
                      )}
                      <label className="flex flex-col gap-xs">
                        <span className="font-label text-label-md text-on-surface">
                          6-digit verification code
                        </span>
                        <div className="flex flex-wrap items-center gap-sm">
                          <input
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            placeholder="123456"
                            value={otpValues[channel.id] ?? ''}
                            onChange={(event) =>
                              setOtpValues((current) => ({
                                ...current,
                                [channel.id]: event.target.value.replace(/\D+/g, ''),
                              }))
                            }
                            className={`${inputClass} max-w-[180px] font-mono tracking-[0.25em]`}
                          />
                          <button
                            type="submit"
                            disabled={busyChannelId === channel.id}
                            className={primaryButtonClass}
                          >
                            {busyChannelId === channel.id ? 'Verifying…' : 'Verify channel'}
                          </button>
                        </div>
                      </label>
                    </form>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-outline-variant/70 bg-surface-container-low/50 p-md">
        <h2 className="font-title text-title-md text-on-surface">Add another channel</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Add an email address, phone number or WhatsApp number
          {user?.phone ? ` (your profile phone is ${user.phone})` : ''}.
        </p>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Use <span className="font-label text-on-surface">Self</span> for your own contact
          details. Choose <span className="font-label text-on-surface">Guardian</span> or{' '}
          <span className="font-label text-on-surface">Ward (student)</span> to link a guardian or
          student contact to your account; the channel still needs verification.
        </p>
        <form onSubmit={handleAddChannel} noValidate className="mt-md flex flex-col gap-md">
          <div className="grid grid-cols-1 gap-md sm:grid-cols-[150px_160px_1fr_auto] sm:items-end">
            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-on-surface">Channel type</span>
              <select
                value={addType}
                onChange={(event) => setAddType(event.target.value as ChannelType)}
                className={inputClass}
              >
                <option value="EMAIL">Email</option>
                <option value="SMS">SMS (phone)</option>
                <option value="WHATSAPP">WhatsApp</option>
              </select>
            </label>
            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-on-surface">Relationship</span>
              <select
                value={addRelationship}
                onChange={(event) =>
                  setAddRelationship(event.target.value as ChannelRelationship)
                }
                className={inputClass}
              >
                <option value="SELF">Self</option>
                <option value="GUARDIAN">Guardian</option>
                <option value="WARD">Ward (student)</option>
              </select>
            </label>
            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-on-surface">
                {addType === 'EMAIL' ? 'Email address' : 'Phone number'}
              </span>
              <input
                type={addType === 'EMAIL' ? 'email' : 'tel'}
                value={addValue}
                onChange={(event) => setAddValue(event.target.value)}
                placeholder={addType === 'EMAIL' ? 'you@example.com' : '08012345678'}
                aria-invalid={addFieldErrors.value ? true : undefined}
                className={`${inputClass} ${addFieldErrors.value ? 'border-error' : ''}`}
              />
              {addFieldErrors.value && (
                <span className="font-body text-body-sm text-error">{addFieldErrors.value}</span>
              )}
            </label>
            <button type="submit" disabled={adding} className={primaryButtonClass}>
              {adding ? 'Adding…' : addButtonLabel}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
