import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { apiFetch, fieldErrorsFrom, ApiError } from '../../lib/api'
import { schoolHostname } from '../../lib/slug'
import type { ModuleKey, SchoolDetail, SchoolSettings } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

const MODULES: Array<{ key: ModuleKey; label: string; description: string }> = [
  { key: 'announcements', label: 'Announcements', description: 'School notices and updates for families.' },
  { key: 'results', label: 'Results', description: 'Term results and report cards (fee-gated).' },
  { key: 'fees', label: 'Fees', description: 'Fee schedules, invoices and payments.' },
  { key: 'admissions', label: 'Admissions', description: 'Online applications and intake.' },
  { key: 'timetable', label: 'Timetable', description: 'Class and exam timetables.' },
  { key: 'website', label: 'School website', description: 'Public school site and page builder.' },
]

type FormState = {
  name: string
  contactEmail: string
  contactPhone: string
  address: string
  motto: string
  logoUrl: string
  primaryColor: string
  secondaryColor: string
  mgtEmails: string
}

function settingsToForm(school: SchoolDetail): FormState {
  const settings: SchoolSettings = school.settings ?? {}
  return {
    name: school.name,
    contactEmail: settings.contactEmail ?? '',
    contactPhone: settings.contactPhone ?? '',
    address: settings.address ?? '',
    motto: settings.motto ?? '',
    logoUrl: settings.logoUrl ?? '',
    primaryColor: settings.primaryColor ?? '',
    secondaryColor: settings.secondaryColor ?? '',
    mgtEmails: (settings.mgtEmails ?? []).join(', '),
  }
}

export function SchoolSettingsPage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''

  const schoolQuery = useQuery({
    queryKey: ['school', schoolId],
    queryFn: () => apiFetch<SchoolDetail>(`/schools/${schoolId}`),
    enabled: Boolean(schoolId),
  })

  if (!activeSchool) return null

  if (schoolQuery.isPending) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-md" aria-label="Loading school settings">
        {[0, 1].map((item) => (
          <div key={item} className="h-32 animate-pulse rounded-2xl bg-surface-container-low" />
        ))}
      </div>
    )
  }

  if (schoolQuery.isError) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>We couldn&apos;t load your school settings.</span>
            <button
              type="button"
              onClick={() => void schoolQuery.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      </div>
    )
  }

  return <SchoolSettingsForm school={schoolQuery.data} schoolId={activeSchool.id} />
}

function SchoolSettingsForm({ school, schoolId }: { school: SchoolDetail; schoolId: string }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<FormState>(() => settingsToForm(school))
  const [modules, setModules] = useState<Record<ModuleKey, boolean>>(() => ({
    announcements: Boolean(school.modules?.announcements),
    results: Boolean(school.modules?.results),
    fees: Boolean(school.modules?.fees),
    admissions: Boolean(school.modules?.admissions),
    timetable: Boolean(school.modules?.timetable),
    website: Boolean(school.modules?.website),
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setSuccess(null)
    setErrors({})

    const nextErrors: Record<string, string> = {}
    if (form.name.trim().length < 2) nextErrors.name = 'School name must be at least 2 characters'
    if (form.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail.trim())) {
      nextErrors.contactEmail = 'Enter a valid email address'
    }
    for (const key of ['primaryColor', 'secondaryColor'] as const) {
      if (form[key].trim() && !/^#[0-9a-fA-F]{6}$/.test(form[key].trim())) {
        nextErrors[key] = 'Enter a valid hex colour like #181E4B'
      }
    }
    const mgtEmails = form.mgtEmails
      .split(/[,\n]/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
    const badEmail = mgtEmails.find((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    if (badEmail) nextErrors.mgtEmails = `Enter valid email addresses — "${badEmail}" is invalid`
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSaving(true)
    try {
      const updated = await apiFetch<SchoolDetail>(`/schools/${schoolId}`, {
        method: 'PATCH',
        body: {
          name: form.name.trim(),
          settings: {
            contactEmail: form.contactEmail.trim().toLowerCase(),
            contactPhone: form.contactPhone.trim(),
            address: form.address.trim(),
            motto: form.motto.trim(),
            logoUrl: form.logoUrl.trim(),
            primaryColor: form.primaryColor.trim(),
            secondaryColor: form.secondaryColor.trim(),
            mgtEmails,
          },
          modules: {
            announcements: modules.announcements,
            results: modules.results,
            fees: modules.fees,
            admissions: modules.admissions,
            timetable: modules.timetable,
            website: modules.website,
          },
        },
      })
      queryClient.setQueryData(['school', schoolId], updated)
      setSuccess('School settings saved.')
    } catch (error) {
      if (error instanceof ApiError) {
        const serverErrors = fieldErrorsFrom(error)
        const mapped: Record<string, string> = {}
        for (const [path, message] of Object.entries(serverErrors)) {
          mapped[path.replace(/^settings\./, '')] = message
        }
        if (Object.keys(mapped).length > 0) setErrors(mapped)
        else setFormError(error.message)
      } else {
        setFormError('Unable to save school settings right now.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">School settings</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          School profile &amp; modules
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Details families see, plus the modules enabled for {schoolHostname(school.slug)}.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-lg">
        {formError && <Alert>{formError}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}

        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h2 className="font-title text-title-lg text-on-surface">Profile</h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Your school URL is {schoolHostname(school.slug)} and cannot be changed here.
          </p>

          <div className="mt-lg grid grid-cols-1 gap-md sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="settings-name" className="font-label text-label-md text-on-surface">
                School name
              </label>
              <input
                id="settings-name"
                value={form.name}
                onChange={(event) => setField('name', event.target.value)}
                aria-invalid={errors.name ? true : undefined}
                className={`mt-xs h-12 w-full rounded-xl border bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary ${
                  errors.name ? 'border-error' : 'border-outline-variant'
                }`}
              />
              {errors.name && <p className="mt-xs font-body text-body-sm text-error">{errors.name}</p>}
            </div>

            <div>
              <label htmlFor="settings-email" className="font-label text-label-md text-on-surface">
                Contact email
              </label>
              <input
                id="settings-email"
                type="email"
                value={form.contactEmail}
                onChange={(event) => setField('contactEmail', event.target.value)}
                placeholder="office@school.edu"
                aria-invalid={errors.contactEmail ? true : undefined}
                className={`mt-xs h-12 w-full rounded-xl border bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary ${
                  errors.contactEmail ? 'border-error' : 'border-outline-variant'
                }`}
              />
              {errors.contactEmail && (
                <p className="mt-xs font-body text-body-sm text-error">{errors.contactEmail}</p>
              )}
            </div>

            <div>
              <label htmlFor="settings-phone" className="font-label text-label-md text-on-surface">
                Contact phone
              </label>
              <input
                id="settings-phone"
                type="tel"
                value={form.contactPhone}
                onChange={(event) => setField('contactPhone', event.target.value)}
                placeholder="08031234567"
                className="mt-xs h-12 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="settings-address" className="font-label text-label-md text-on-surface">
                Address
              </label>
              <input
                id="settings-address"
                value={form.address}
                onChange={(event) => setField('address', event.target.value)}
                className="mt-xs h-12 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="settings-motto" className="font-label text-label-md text-on-surface">
                Motto
              </label>
              <input
                id="settings-motto"
                value={form.motto}
                onChange={(event) => setField('motto', event.target.value)}
                placeholder="Knowledge and integrity"
                className="mt-xs h-12 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="settings-logo" className="font-label text-label-md text-on-surface">
                Logo URL
              </label>
              <input
                id="settings-logo"
                type="url"
                value={form.logoUrl}
                onChange={(event) => setField('logoUrl', event.target.value)}
                placeholder="https://example.com/logo.png"
                aria-invalid={errors.logoUrl ? true : undefined}
                className={`mt-xs h-12 w-full rounded-xl border bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary ${
                  errors.logoUrl ? 'border-error' : 'border-outline-variant'
                }`}
              />
              {errors.logoUrl && <p className="mt-xs font-body text-body-sm text-error">{errors.logoUrl}</p>}
            </div>

            <div>
              <label htmlFor="settings-primary" className="font-label text-label-md text-on-surface">
                Primary colour
              </label>
              <div className="mt-xs flex items-center gap-sm">
                <input
                  type="color"
                  aria-label="Primary colour picker"
                  value={/^#[0-9a-fA-F]{6}$/.test(form.primaryColor) ? form.primaryColor : '#181E4B'}
                  onChange={(event) => setField('primaryColor', event.target.value)}
                  className="h-12 w-12 cursor-pointer rounded-lg border border-outline-variant bg-surface p-1"
                />
                <input
                  id="settings-primary"
                  value={form.primaryColor}
                  onChange={(event) => setField('primaryColor', event.target.value)}
                  placeholder="#181E4B"
                  className={`h-12 flex-1 rounded-xl border bg-surface px-md font-mono text-mono-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary ${
                    errors.primaryColor ? 'border-error' : 'border-outline-variant'
                  }`}
                />
              </div>
              {errors.primaryColor && (
                <p className="mt-xs font-body text-body-sm text-error">{errors.primaryColor}</p>
              )}
            </div>

            <div>
              <label htmlFor="settings-secondary" className="font-label text-label-md text-on-surface">
                Secondary colour
              </label>
              <div className="mt-xs flex items-center gap-sm">
                <input
                  type="color"
                  aria-label="Secondary colour picker"
                  value={/^#[0-9a-fA-F]{6}$/.test(form.secondaryColor) ? form.secondaryColor : '#F1A501'}
                  onChange={(event) => setField('secondaryColor', event.target.value)}
                  className="h-12 w-12 cursor-pointer rounded-lg border border-outline-variant bg-surface p-1"
                />
                <input
                  id="settings-secondary"
                  value={form.secondaryColor}
                  onChange={(event) => setField('secondaryColor', event.target.value)}
                  placeholder="#F1A501"
                  className={`h-12 flex-1 rounded-xl border bg-surface px-md font-mono text-mono-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary ${
                    errors.secondaryColor ? 'border-error' : 'border-outline-variant'
                  }`}
                />
              </div>
              {errors.secondaryColor && (
                <p className="mt-xs font-body text-body-sm text-error">{errors.secondaryColor}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="settings-mgt" className="font-label text-label-md text-on-surface">
                Management emails
              </label>
              <textarea
                id="settings-mgt"
                value={form.mgtEmails}
                onChange={(event) => setField('mgtEmails', event.target.value)}
                rows={2}
                placeholder="principal@school.edu, bursar@school.edu"
                className={`mt-xs w-full rounded-xl border bg-surface px-md py-sm font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary ${
                  errors.mgtEmails ? 'border-error' : 'border-outline-variant'
                }`}
              />
              <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                Separate multiple addresses with commas. Used for finance and approval alerts.
              </p>
              {errors.mgtEmails && (
                <p className="mt-xs font-body text-body-sm text-error">{errors.mgtEmails}</p>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h2 className="font-title text-title-lg text-on-surface">Modules</h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Turn optional modules on or off for your school. Disabled modules are hidden from your
            school&apos;s portal and website.
          </p>
          <div className="mt-lg grid grid-cols-1 gap-sm sm:grid-cols-2">
            {MODULES.map((module) => (
              <label
                key={module.key}
                className="flex cursor-pointer items-start gap-sm rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md transition-colors hover:border-outline"
              >
                <input
                  type="checkbox"
                  checked={modules[module.key]}
                  onChange={(event) =>
                    setModules((current) => ({ ...current, [module.key]: event.target.checked }))
                  }
                  className="mt-[3px] h-4 w-4 accent-[var(--color-secondary)]"
                />
                <span>
                  <span className="block font-label text-label-md text-on-surface">{module.label}</span>
                  <span className="mt-[2px] block font-body text-body-sm text-on-surface-variant">
                    {module.description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-12 items-center justify-center rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  )
}
