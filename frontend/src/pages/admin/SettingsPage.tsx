import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { TextField } from '../../components/ui/TextField'
import { useToast } from '../../components/ui/Toast'
import { ApiError, apiDownload, apiFetch, fieldErrorsFrom } from '../../lib/api'
import type { SchoolDetail, SchoolModules } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

const MODULE_OPTIONS: Array<{
  key: keyof SchoolModules
  label: string
  description: string
}> = [
  { key: 'results', label: 'Results & report cards', description: 'Term results, broadsheets and report cards.' },
  { key: 'fees', label: 'Fees & payments', description: 'Fee schedules, invoices and payment records.' },
  { key: 'announcements', label: 'Announcements', description: 'School, class and staff notices with notifications.' },
  { key: 'admissions', label: 'Admissions', description: 'Applications and applicant intake.' },
  { key: 'timetable', label: 'Timetable', description: 'Class and exam timetables.' },
  { key: 'website', label: 'Public school website', description: 'The public facing school site and pages.' },
]

type FormState = {
  name: string
  logoUrl: string
  primaryColor: string
  secondaryColor: string
  contactEmail: string
  contactPhone: string
  address: string
  motto: string
  mgtEmails: string
  resultsFeeGating: boolean
  paystackSubaccountCode: string
  paystackSubaccountName: string
  paystackBankName: string
  paystackAccountNumber: string
  modules: SchoolModules
}

function toFormState(school: SchoolDetail): FormState {
  const settings = school.settings ?? {}
  return {
    name: school.name,
    logoUrl: typeof settings.logoUrl === 'string' ? settings.logoUrl : '',
    primaryColor: typeof settings.primaryColor === 'string' ? settings.primaryColor : '',
    secondaryColor: typeof settings.secondaryColor === 'string' ? settings.secondaryColor : '',
    contactEmail: typeof settings.contactEmail === 'string' ? settings.contactEmail : '',
    contactPhone: typeof settings.contactPhone === 'string' ? settings.contactPhone : '',
    address: typeof settings.address === 'string' ? settings.address : '',
    motto: typeof settings.motto === 'string' ? settings.motto : '',
    mgtEmails: Array.isArray(settings.mgtEmails)
      ? settings.mgtEmails.filter((email): email is string => typeof email === 'string').join(', ')
      : '',
    resultsFeeGating: settings.resultsFeeGating === true,
    paystackSubaccountCode:
      typeof settings.paystackSubaccountCode === 'string' ? settings.paystackSubaccountCode : '',
    paystackSubaccountName:
      typeof settings.paystackSubaccountName === 'string' ? settings.paystackSubaccountName : '',
    paystackBankName: typeof settings.paystackBankName === 'string' ? settings.paystackBankName : '',
    paystackAccountNumber:
      typeof settings.paystackAccountNumber === 'string' ? settings.paystackAccountNumber : '',
    modules: { ...school.modules },
  }
}

const hexColorPattern = /^#[0-9a-fA-F]{6}$/

const primaryButtonClass =
  'inline-flex h-11 items-center justify-center gap-sm rounded-full bg-primary px-lg font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

function SettingsForm({ school }: { school: SchoolDetail }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState<FormState>(() => toFormState(school))
  const [saved, setSaved] = useState(false)
  const [exporting, setExporting] = useState(false)

  async function handleExportData() {
    setExporting(true)
    try {
      await apiDownload(`/schools/${school.id}/export`, 'school-export.json')
      toast.success('School data export downloaded.')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not export school data.')
    } finally {
      setExporting(false)
    }
  }

  const mutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiFetch<SchoolDetail>(`/schools/${school.id}`, { method: 'PATCH', body: payload }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['school', school.id], updated)
      setSaved(true)
    },
  })

  const errors = fieldErrorsFrom(mutation.error)
  const mgtEmailsError =
    errors['settings.mgtEmails'] ??
    Object.entries(errors).find(([path]) => path.startsWith('settings.mgtEmails.'))?.[1]

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setSaved(false)
    setForm((current) => ({ ...current, [key]: value }))
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutation.mutate({
      name: form.name,
      settings: {
        logoUrl: form.logoUrl.trim(),
        primaryColor: form.primaryColor.trim(),
        secondaryColor: form.secondaryColor.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
        address: form.address.trim(),
        motto: form.motto.trim(),
        mgtEmails: form.mgtEmails
          .split(/[\s,;]+/)
          .map((email) => email.trim())
          .filter(Boolean),
        resultsFeeGating: form.resultsFeeGating,
        paystackSubaccountCode: form.paystackSubaccountCode.trim(),
        paystackSubaccountName: form.paystackSubaccountName.trim(),
        paystackBankName: form.paystackBankName.trim(),
        paystackAccountNumber: form.paystackAccountNumber.trim(),
      },
      modules: form.modules,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-lg" noValidate>
      {mutation.isError && (
        <Alert>
          {mutation.error instanceof ApiError
            ? mutation.error.message
            : 'We could not save school settings. Try again.'}
        </Alert>
      )}
      {saved && !mutation.isPending && (
        <Alert tone="success">School settings saved.</Alert>
      )}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">School profile</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Basic details shown across the admin workspace and later on your school site.
        </p>

        <div className="mt-lg grid grid-cols-1 gap-md md:grid-cols-2">
          <TextField
            id="school-name"
            label="School name"
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            error={errors.name}
          />
          <TextField
            id="logo-url"
            label="Logo URL"
            type="url"
            placeholder="https://example.com/logo.png"
            value={form.logoUrl}
            onChange={(event) => update('logoUrl', event.target.value)}
            error={errors['settings.logoUrl']}
            hint="Paste a hosted https link to your school logo."
          />
          <TextField
            id="contact-email"
            label="Contact email"
            type="email"
            value={form.contactEmail}
            onChange={(event) => update('contactEmail', event.target.value)}
            error={errors['settings.contactEmail']}
          />
          <TextField
            id="contact-phone"
            label="Contact phone"
            type="tel"
            value={form.contactPhone}
            onChange={(event) => update('contactPhone', event.target.value)}
            error={errors['settings.contactPhone']}
          />
          <TextField
            id="school-address"
            label="Address"
            value={form.address}
            onChange={(event) => update('address', event.target.value)}
            error={errors['settings.address']}
            className="md:col-span-2"
          />
          <TextField
            id="school-motto"
            label="Motto"
            value={form.motto}
            onChange={(event) => update('motto', event.target.value)}
            error={errors['settings.motto']}
            className="md:col-span-2"
          />
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Brand colours</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Theme base used by the school site and student-facing pages. Leave blank to use SAM defaults.
        </p>

        <div className="mt-lg grid grid-cols-1 gap-md sm:grid-cols-2">
          <div className="flex flex-col gap-xs">
            <label htmlFor="primary-color" className="font-label text-label-md text-on-surface">
              Primary colour
            </label>
            <div className="flex items-center gap-sm">
              <input
                type="color"
                aria-label="Pick primary colour"
                value={hexColorPattern.test(form.primaryColor) ? form.primaryColor : '#181e4b'}
                onChange={(event) => update('primaryColor', event.target.value.toUpperCase())}
                className="h-12 w-14 cursor-pointer rounded-xl border border-outline-variant bg-surface p-1"
              />
              <input
                id="primary-color"
                value={form.primaryColor}
                onChange={(event) => update('primaryColor', event.target.value)}
                placeholder="#0F766E"
                aria-invalid={errors['settings.primaryColor'] ? true : undefined}
                className="h-12 w-full rounded-xl border border-outline-variant bg-surface px-md font-mono text-mono-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            {errors['settings.primaryColor'] && (
              <p className="font-body text-body-sm text-error">{errors['settings.primaryColor']}</p>
            )}
          </div>

          <div className="flex flex-col gap-xs">
            <label htmlFor="secondary-color" className="font-label text-label-md text-on-surface">
              Secondary colour
            </label>
            <div className="flex items-center gap-sm">
              <input
                type="color"
                aria-label="Pick secondary colour"
                value={hexColorPattern.test(form.secondaryColor) ? form.secondaryColor : '#f1a501'}
                onChange={(event) => update('secondaryColor', event.target.value.toUpperCase())}
                className="h-12 w-14 cursor-pointer rounded-xl border border-outline-variant bg-surface p-1"
              />
              <input
                id="secondary-color"
                value={form.secondaryColor}
                onChange={(event) => update('secondaryColor', event.target.value)}
                placeholder="#F59E0B"
                aria-invalid={errors['settings.secondaryColor'] ? true : undefined}
                className="h-12 w-full rounded-xl border border-outline-variant bg-surface px-md font-mono text-mono-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            {errors['settings.secondaryColor'] && (
              <p className="font-body text-body-sm text-error">{errors['settings.secondaryColor']}</p>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Management notifications</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Management team emails that receive copies of announcements and oversight notices.
        </p>
        <div className="mt-md flex flex-col gap-xs">
          <label htmlFor="mgt-emails" className="font-label text-label-md text-on-surface">
            MGT emails
          </label>
          <textarea
            id="mgt-emails"
            rows={3}
            value={form.mgtEmails}
            onChange={(event) => update('mgtEmails', event.target.value)}
            placeholder="owner@school.edu, principal@school.edu"
            aria-invalid={mgtEmailsError ? true : undefined}
            className="w-full rounded-xl border border-outline-variant bg-surface px-md py-sm font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <p className="font-body text-body-sm text-on-surface-variant">
            Separate multiple emails with commas or new lines. Up to 10 addresses.
          </p>
          {mgtEmailsError && (
            <p className="font-body text-body-sm text-error">{mgtEmailsError}</p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Paystack payments</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Connect your school&apos;s Paystack subaccount so online fee payments settle directly to
          the school. Leave blank to collect into the platform account.
        </p>
        <div className="mt-lg grid grid-cols-1 gap-md md:grid-cols-2">
          <TextField
            id="paystack-subaccount-code"
            label="Paystack subaccount code"
            placeholder="ACCT_xxxxxxxx"
            value={form.paystackSubaccountCode}
            onChange={(event) => update('paystackSubaccountCode', event.target.value)}
            error={errors['settings.paystackSubaccountCode']}
          />
          <TextField
            id="paystack-subaccount-name"
            label="Subaccount business name"
            value={form.paystackSubaccountName}
            onChange={(event) => update('paystackSubaccountName', event.target.value)}
            error={errors['settings.paystackSubaccountName']}
          />
          <TextField
            id="paystack-bank-name"
            label="Bank name"
            value={form.paystackBankName}
            onChange={(event) => update('paystackBankName', event.target.value)}
            error={errors['settings.paystackBankName']}
          />
          <TextField
            id="paystack-account-number"
            label="Account number"
            value={form.paystackAccountNumber}
            onChange={(event) => update('paystackAccountNumber', event.target.value)}
            error={errors['settings.paystackAccountNumber']}
          />
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Results access</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Control whether students must clear outstanding fees for a term before viewing that
          term&apos;s published results.
        </p>
        <label className="mt-md flex cursor-pointer items-start justify-between gap-md rounded-xl border border-outline-variant/60 p-md">
          <span className="min-w-0">
            <span className="block font-label text-label-md text-on-surface">
              Require fees cleared to view results
            </span>
            <span className="mt-[2px] block font-body text-body-sm text-on-surface-variant">
              When on, students with an outstanding balance for a term are blocked from opening
              that term&apos;s published results. Default off.
            </span>
          </span>
          <input
            type="checkbox"
            checked={form.resultsFeeGating}
            onChange={(event) => update('resultsFeeGating', event.target.checked)}
            className="mt-[2px] h-5 w-5 shrink-0 accent-primary"
          />
        </label>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Modules</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Turn school modules on or off. Disabled modules stay hidden for your school.
        </p>
        <div className="mt-lg grid grid-cols-1 gap-sm sm:grid-cols-2">
          {MODULE_OPTIONS.map((option) => {
            const enabled = form.modules[option.key]
            return (
              <label
                key={option.key}
                className={`flex cursor-pointer items-start justify-between gap-md rounded-xl border p-md transition-colors ${
                  enabled
                    ? 'border-primary/40 bg-surface-container-low'
                    : 'border-outline-variant/60 bg-surface'
                }`}
              >
                <span className="min-w-0">
                  <span className="block font-label text-label-md text-on-surface">{option.label}</span>
                  <span className="mt-[2px] block font-body text-body-sm text-on-surface-variant">
                    {option.description}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(event) =>
                    update('modules', { ...form.modules, [option.key]: event.target.checked })
                  }
                  className="mt-[2px] h-5 w-5 shrink-0 accent-primary"
                />
              </label>
            )
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Data export</h2>
        <p className="mt-xs max-w-2xl font-body text-body-sm text-on-surface-variant">
          Download a full copy of this school&apos;s data — profile, academic setup, students,
          staff, results, fees, announcements and website content — as a JSON file for backup or
          migration.
        </p>
        <div className="mt-md">
          <button
            type="button"
            onClick={() => void handleExportData()}
            disabled={exporting}
            className="inline-flex h-10 items-center justify-center gap-sm rounded-full border border-outline-variant bg-surface px-md font-label text-label-md text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {exporting ? 'Exporting…' : 'Download all school data (JSON)'}
          </button>
        </div>
      </section>

      <div className="flex justify-end">
        <button type="submit" disabled={mutation.isPending} className={primaryButtonClass}>
          {mutation.isPending ? 'Saving…' : 'Save settings'}
        </button>
      </div>
    </form>
  )
}

export function SettingsPage() {
  const { activeSchool } = useAuth()
  const schoolQuery = useQuery({
    queryKey: ['school', activeSchool?.id],
    queryFn: () => apiFetch<SchoolDetail>(`/schools/${activeSchool!.id}`),
    enabled: Boolean(activeSchool?.id),
  })

  if (!activeSchool) return null

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Setup</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          School settings
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Update your school profile, brand colours, management emails and module toggles.
        </p>
      </div>

      {schoolQuery.isPending && (
        <div className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
          <div className="animate-pulse space-y-sm">
            <div className="h-4 w-32 rounded bg-surface-container-high" />
            <div className="h-11 w-full rounded-xl bg-surface-container-low" />
            <div className="h-11 w-full rounded-xl bg-surface-container-low" />
          </div>
        </div>
      )}

      {schoolQuery.isError && (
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
      )}

      {schoolQuery.data && <SettingsForm school={schoolQuery.data} />}
    </div>
  )
}
