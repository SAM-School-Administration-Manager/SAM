import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import { formatDateOnly } from '../../../lib/dates'
import type { RemitaSettings } from '../../../lib/types'
import { inputClass, primaryButtonClass } from '../academics/styles'

type FormState = {
  mode: 'MOCK' | 'LIVE'
  merchantId: string
  serviceTypeId: string
  apiKey: string
}

const EMPTY_FORM: FormState = {
  mode: 'MOCK',
  merchantId: '',
  serviceTypeId: '',
  apiKey: '',
}

export function RemitaSettingsPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const settingsQuery = useQuery({
    queryKey: ['remita-settings', schoolId],
    queryFn: () => apiFetch<RemitaSettings>(`/schools/${schoolId}/fees/settings/remita`),
  })

  useEffect(() => {
    if (settingsQuery.data) {
      setForm({ mode: settingsQuery.data.mode, merchantId: '', serviceTypeId: '', apiKey: '' })
    }
  }, [settingsQuery.data])

  const saveMutation = useMutation({
    mutationFn: () => {
      const body: Record<string, string> = { mode: form.mode }
      if (form.merchantId.trim()) body.merchantId = form.merchantId.trim()
      if (form.serviceTypeId.trim()) body.serviceTypeId = form.serviceTypeId.trim()
      if (form.apiKey.trim()) body.apiKey = form.apiKey.trim()
      return apiFetch<RemitaSettings>(`/schools/${schoolId}/fees/settings/remita`, {
        method: 'PUT',
        body,
      })
    },
    onSuccess: (result) => {
      setError(null)
      setMessage(
        result.mode === 'MOCK'
          ? 'Remita is set to mock mode for testing.'
          : 'Live Remita credentials saved encrypted; only the school can access this merchant account.',
      )
      setForm({ mode: result.mode, merchantId: '', serviceTypeId: '', apiKey: '' })
      void queryClient.invalidateQueries({ queryKey: ['remita-settings', schoolId] })
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not save Remita settings.')
    },
  })

  const settings = settingsQuery.data

  return (
    <div className="flex flex-col gap-lg">
      {error && <Alert>{error}</Alert>}
      {message && !error && <Alert tone="success">{message}</Alert>}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-start justify-between gap-sm">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">School Remita account</h2>
            <p className="mt-xs max-w-2xl font-body text-body-sm text-on-surface-variant">
              Fees are collected into your school&apos;s own Remita merchant account. SAM never
              holds school fee funds. Credentials are encrypted at rest and never shown again after
              saving.
            </p>
          </div>
          {settings && (
            <span
              className={`rounded-full px-sm py-[2px] font-label text-label-sm ${
                settings.configured ? 'bg-success/10 text-success' : 'bg-surface-container-high text-on-surface-variant'
              }`}
            >
              {settings.mode} · {settings.configured ? 'Configured' : 'Not configured'}
            </span>
          )}
        </div>
        {settings?.updatedAt && (
          <p className="mt-sm font-body text-body-sm text-on-surface-variant">
            Last updated {formatDateOnly(settings.updatedAt)}
          </p>
        )}

        {settingsQuery.isPending && (
          <p className="mt-md font-body text-body-sm text-on-surface-variant">Loading Remita settings…</p>
        )}
        {settingsQuery.isError && (
          <div className="mt-md">
            <Alert>We couldn&apos;t load Remita settings.</Alert>
          </div>
        )}

        {settings && (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              setMessage(null)
              saveMutation.mutate()
            }}
            className="mt-lg flex flex-col gap-md"
          >
            <label className="flex max-w-sm flex-col gap-xs">
              <span className="font-label text-label-md text-on-surface">Mode</span>
              <select
                value={form.mode}
                onChange={(event) =>
                  setForm({ ...form, mode: event.target.value as 'MOCK' | 'LIVE' })
                }
                className={inputClass}
              >
                <option value="MOCK">Mock (testing only)</option>
                <option value="LIVE">Live Remita</option>
              </select>
            </label>

            <div className="grid grid-cols-1 gap-md md:grid-cols-3">
              <label className="flex flex-col gap-xs">
                <span className="font-label text-label-md text-on-surface">Merchant ID</span>
                <input
                  value={form.merchantId}
                  onChange={(event) => setForm({ ...form, merchantId: event.target.value })}
                  placeholder="Leave blank to keep existing"
                  autoComplete="off"
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-xs">
                <span className="font-label text-label-md text-on-surface">Service Type ID</span>
                <input
                  value={form.serviceTypeId}
                  onChange={(event) => setForm({ ...form, serviceTypeId: event.target.value })}
                  placeholder="Leave blank to keep existing"
                  autoComplete="off"
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-xs">
                <span className="font-label text-label-md text-on-surface">API key</span>
                <input
                  type="password"
                  value={form.apiKey}
                  onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
                  placeholder="Leave blank to keep existing"
                  autoComplete="new-password"
                  className={inputClass}
                />
              </label>
            </div>

            <p className="font-body text-body-sm text-on-surface-variant">
              Live mode requires all three credentials at least once. Generate an RRR only after
              Remita has enabled RRR on your service type.
            </p>

            <div>
              <button type="submit" disabled={saveMutation.isPending} className={primaryButtonClass}>
                {saveMutation.isPending ? 'Saving…' : 'Save Remita settings'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
