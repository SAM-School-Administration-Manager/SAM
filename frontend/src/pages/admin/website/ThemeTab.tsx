import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Alert } from '../../../components/ui/Alert'
import { TextField } from '../../../components/ui/TextField'
import { ImageUploadField } from '../../../components/ui/ImageUploadField'
import { ApiError, apiFetch, errorDetails } from '../../../lib/api'
import type { SchoolDetail } from '../../../lib/types'

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

const buttonClass =
  'inline-flex h-11 items-center justify-center gap-sm rounded-full bg-primary px-lg font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60'

type ThemeForm = {
  logoUrl: string
  primaryColor: string
  secondaryColor: string
  contactEmail: string
  contactPhone: string
  address: string
  motto: string
}

function toThemeForm(school: SchoolDetail): ThemeForm {
  const settings = school.settings ?? {}
  const text = (key: string) => (typeof settings[key] === 'string' ? settings[key] : '')
  return {
    logoUrl: text('logoUrl'),
    primaryColor: text('primaryColor') || '#181E4B',
    secondaryColor: text('secondaryColor') || '#F1A501',
    contactEmail: text('contactEmail'),
    contactPhone: text('contactPhone'),
    address: text('address'),
    motto: text('motto'),
  }
}

export function ThemeTab({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<ThemeForm | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const query = useQuery<SchoolDetail>({
    queryKey: ['school', schoolId],
    queryFn: () => apiFetch<SchoolDetail>(`/schools/${schoolId}`),
  })

  useEffect(() => {
    if (query.data) {
      setForm(toThemeForm(query.data))
    }
  }, [query.data])

  const saveMutation = useMutation({
    mutationFn: (settings: ThemeForm) =>
      apiFetch<SchoolDetail>(`/schools/${schoolId}`, {
        method: 'PATCH',
        body: { settings },
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['school', schoolId], updated)
      queryClient.invalidateQueries({ queryKey: ['public-school'] })
      setSaved(true)
    },
  })

  function update<K extends keyof ThemeForm>(key: K, value: ThemeForm[K]) {
    setSaved(false)
    setForm((current) => (current ? { ...current, [key]: value } : current))
  }

  if (query.isPending) {
    return <p className="font-body text-body-md text-on-surface-variant">Loading theme…</p>
  }

  if (query.isError || !form) {
    return <Alert>We could not load your school theme. Try refreshing the page.</Alert>
  }

  const details = errorDetails(saveMutation.error)
  const colorError = (field: 'primaryColor' | 'secondaryColor') =>
    details.find((detail) => detail.path === `settings.${field}`)?.message

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaved(false)
    if (!HEX_COLOR.test(form!.primaryColor.trim()) || !HEX_COLOR.test(form!.secondaryColor.trim())) {
      setUploadError('Colours must be 6-digit hex values like #181E4B.')
      return
    }
    setUploadError(null)
    saveMutation.mutate({
      ...form!,
      logoUrl: form!.logoUrl.trim(),
      primaryColor: form!.primaryColor.trim().toUpperCase(),
      secondaryColor: form!.secondaryColor.trim().toUpperCase(),
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-lg" noValidate>
      {uploadError && <Alert>{uploadError}</Alert>}
      {saveMutation.isError && (
        <Alert>
          {saveMutation.error instanceof ApiError
            ? saveMutation.error.message
            : 'We could not save your theme settings. Try again.'}
        </Alert>
      )}
      {saved && !saveMutation.isPending && (
        <Alert tone="success">Theme settings saved.</Alert>
      )}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Branding</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          These colours and logo appear across your public site pages.
        </p>

        <div className="mt-lg grid grid-cols-1 gap-lg md:grid-cols-2">
          <ImageUploadField
            id="theme-logo"
            label="School logo"
            uploadLabel="Upload logo"
            urlLabel="Logo URL"
            value={form.logoUrl}
            onChange={(url) => update('logoUrl', url)}
            hint="Drag & drop your logo or choose a file from your device — you can still paste a URL below."
          />

          <div className="flex flex-col gap-md">
            <div className="flex flex-col gap-xs">
              <label htmlFor="theme-primary" className="font-label text-label-md text-on-surface">
                Primary colour
              </label>
              <div className="flex items-center gap-sm">
                <input
                  id="theme-primary"
                  type="color"
                  value={HEX_COLOR.test(form.primaryColor) ? form.primaryColor : '#181E4B'}
                  onChange={(event) => update('primaryColor', event.target.value.toUpperCase())}
                  className="h-11 w-14 cursor-pointer rounded-xl border border-outline-variant bg-surface p-xs"
                />
                <input
                  aria-label="Primary colour hex"
                  value={form.primaryColor}
                  onChange={(event) => update('primaryColor', event.target.value)}
                  className="h-11 flex-1 rounded-xl border border-outline-variant bg-surface px-md font-mono text-mono-sm text-on-surface focus:outline-none focus:ring-2 focus-visible:ring-primary"
                />
              </div>
              {colorError('primaryColor') && (
                <p className="font-body text-body-sm text-error">{colorError('primaryColor')}</p>
              )}
            </div>

            <div className="flex flex-col gap-xs">
              <label htmlFor="theme-secondary" className="font-label text-label-md text-on-surface">
                Secondary colour
              </label>
              <div className="flex items-center gap-sm">
                <input
                  id="theme-secondary"
                  type="color"
                  value={HEX_COLOR.test(form.secondaryColor) ? form.secondaryColor : '#F1A501'}
                  onChange={(event) => update('secondaryColor', event.target.value.toUpperCase())}
                  className="h-11 w-14 cursor-pointer rounded-xl border border-outline-variant bg-surface p-xs"
                />
                <input
                  aria-label="Secondary colour hex"
                  value={form.secondaryColor}
                  onChange={(event) => update('secondaryColor', event.target.value)}
                  className="h-11 flex-1 rounded-xl border border-outline-variant bg-surface px-md font-mono text-mono-sm text-on-surface focus:outline-none focus:ring-2 focus-visible:ring-primary"
                />
              </div>
              {colorError('secondaryColor') && (
                <p className="font-body text-body-sm text-error">{colorError('secondaryColor')}</p>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Public contact details</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Displayed in your site footer and used as defaults by the Contact block.
        </p>
        <div className="mt-lg grid grid-cols-1 gap-md md:grid-cols-2">
          <TextField
            id="theme-motto"
            label="Motto"
            value={form.motto}
            onChange={(event) => update('motto', event.target.value)}
            className="md:col-span-2"
          />
          <TextField
            id="theme-email"
            label="Contact email"
            type="email"
            value={form.contactEmail}
            onChange={(event) => update('contactEmail', event.target.value)}
            error={details.find((d) => d.path === 'settings.contactEmail')?.message}
          />
          <TextField
            id="theme-phone"
            label="Contact phone"
            value={form.contactPhone}
            onChange={(event) => update('contactPhone', event.target.value)}
          />
          <TextField
            id="theme-address"
            label="Address"
            value={form.address}
            onChange={(event) => update('address', event.target.value)}
            className="md:col-span-2"
          />
        </div>
      </section>

      <div>
        <button type="submit" disabled={saveMutation.isPending} className={buttonClass}>
          {saveMutation.isPending ? 'Saving…' : 'Save theme'}
        </button>
      </div>
    </form>
  )
}
