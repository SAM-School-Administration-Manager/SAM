import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { apiFetch } from '../../lib/api'
import { schoolHostname } from '../../lib/slug'
import type { SchoolDetail } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

type SetupStep = {
  title: string
  detail: string
  done: boolean
  to?: string
  action?: string
}

const SETUP_STEPS: SetupStep[] = [
  { title: 'Create account & school', detail: 'Done — your workspace is ready.', done: true },
  {
    title: 'Configure school profile & modules',
    detail: 'Add your logo, brand colours, MGT emails and choose which modules are active.',
    done: false,
    to: '/admin/settings',
    action: 'Open school settings',
  },
  {
    title: 'Set up classes, terms & subjects',
    detail: 'Create academic sessions, mark the current term, and add classes and subjects.',
    done: false,
    to: '/admin/academics',
    action: 'Open academic setup',
  },
  {
    title: 'Import students & print credential slips',
    detail: 'Bulk Excel import, credentials and password resets.',
    done: false,
    to: '/admin/students',
    action: 'Open students',
  },
  {
    title: 'Invite staff & assign classes',
    detail: 'Email invitations and teaching assignments.',
    done: false,
    to: '/admin/staff',
    action: 'Open staff',
  },
  {
    title: 'Publish your school website',
    detail: 'Public site and page builder arrive in Phase 5.',
    done: false,
  },
]

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function DashboardPage() {
  const { activeSchool, user } = useAuth()
  const [showAllSteps, setShowAllSteps] = useState(false)

  const schoolQuery = useQuery({
    queryKey: ['school', activeSchool?.id],
    queryFn: () => apiFetch<SchoolDetail>(`/schools/${activeSchool!.id}`),
    enabled: Boolean(activeSchool?.id),
  })

  if (!activeSchool) return null

  const school = schoolQuery.data
  const visibleSteps = showAllSteps ? SETUP_STEPS : SETUP_STEPS.slice(0, 3)

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
      <div className="flex flex-col justify-between gap-md sm:flex-row sm:items-end">
        <div>
          <p className="font-label text-label-sm uppercase text-accent">Overview</p>
          <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
            Welcome, {user?.name?.split(' ')[0] || 'there'}
          </h1>
          <p className="mt-xs font-body text-body-md text-on-surface-variant">
            This is your school admin shell. Modules unlock as each phase of SAM is built.
          </p>
        </div>
        <Link
          to="/onboarding"
          className="inline-flex h-11 shrink-0 items-center justify-center gap-sm rounded-full border border-primary/80 bg-surface px-lg font-label text-label-md text-primary transition-colors duration-150 hover:bg-primary hover:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          Onboarding checklist
        </Link>
      </div>

      {schoolQuery.isError && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>
              We couldn&apos;t load your school profile. It may have been updated elsewhere.
            </span>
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

      <div className="grid grid-cols-1 gap-lg lg:grid-cols-3">
        {/* School profile */}
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5 lg:col-span-2">
          <div className="flex items-start justify-between gap-md">
            <div>
              <h2 className="font-title text-title-lg text-on-surface">School profile</h2>
              <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                Loaded from your school record.
              </p>
            </div>
            {school && (
              <span className="inline-flex items-center gap-xs rounded-full bg-success/10 px-md py-xs font-label text-label-sm text-success">
                <span className="inline-block h-2 w-2 rounded-full bg-success" aria-hidden="true" />
                {school.status === 'ACTIVE' ? 'Active' : school.status}
              </span>
            )}
          </div>

          {schoolQuery.isPending ? (
            <div className="mt-lg grid grid-cols-1 gap-md sm:grid-cols-2" aria-label="Loading school profile">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="animate-pulse rounded-xl bg-surface-container-low p-md">
                  <div className="h-3 w-20 rounded bg-surface-container-high" />
                  <div className="mt-sm h-4 w-32 rounded bg-surface-container-high" />
                </div>
              ))}
            </div>
          ) : school ? (
            <dl className="mt-lg grid grid-cols-1 gap-md sm:grid-cols-2">
              <div className="rounded-xl border border-outline-variant/60 bg-surface-container-low p-md">
                <dt className="font-label text-label-sm uppercase text-on-surface-variant">Name</dt>
                <dd className="mt-xs font-title text-title-md text-on-surface">{school.name}</dd>
              </div>
              <div className="rounded-xl border border-outline-variant/60 bg-surface-container-low p-md">
                <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                  School URL
                </dt>
                <dd className="mt-xs break-all font-mono text-mono-sm text-on-surface">
                  {schoolHostname(school.slug)}
                </dd>
              </div>
              <div className="rounded-xl border border-outline-variant/60 bg-surface-container-low p-md">
                <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                  Contact email
                </dt>
                <dd className="mt-xs break-all font-body text-body-md text-on-surface">
                  {school.settings.contactEmail ?? 'Not set yet'}
                </dd>
              </div>
              <div className="rounded-xl border border-outline-variant/60 bg-surface-container-low p-md">
                <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                  Created
                </dt>
                <dd className="mt-xs font-body text-body-md text-on-surface">
                  {formatDate(school.createdAt)}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-lg font-body text-body-md text-on-surface-variant">
              School details are unavailable right now.
            </p>
          )}
        </section>

        {/* Plan + account */}
        <div className="flex flex-col gap-lg">
          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <div className="flex items-center justify-between gap-sm">
              <h2 className="font-title text-title-lg text-on-surface">Plan</h2>
              <span className="rounded-full bg-secondary/15 px-md py-xs font-label text-label-sm text-on-secondary">
                Trial
              </span>
            </div>
            <p className="mt-sm font-body text-body-sm text-on-surface-variant">
              Your school starts on the free trial. Plan tiers, invoices and renewal reminders arrive
              with billing in Phase 8.
            </p>
          </section>

          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <h2 className="font-title text-title-lg text-on-surface">Your account</h2>
            <dl className="mt-md flex flex-col gap-sm">
              <div>
                <dt className="font-label text-label-sm uppercase text-on-surface-variant">Name</dt>
                <dd className="font-body text-body-md text-on-surface">{user?.name}</dd>
              </div>
              <div>
                <dt className="font-label text-label-sm uppercase text-on-surface-variant">Email</dt>
                <dd className="break-all font-body text-body-md text-on-surface">{user?.email}</dd>
              </div>
              <div>
                <dt className="font-label text-label-sm uppercase text-on-surface-variant">Role</dt>
                <dd className="font-body text-body-md text-on-surface">School administrator</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      {/* Setup checklist */}
      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-center justify-between gap-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Set up your school</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              The path from a fresh account to a live school portal.
            </p>
          </div>
          <span className="rounded-full bg-surface-container-low px-md py-xs font-label text-label-sm text-on-surface-variant">
            1 of {SETUP_STEPS.length} complete
          </span>
        </div>

        <ol className="mt-lg flex flex-col gap-sm">
          {visibleSteps.map((step, index) => (
            <li
              key={step.title}
              className={`flex items-start gap-md rounded-xl border p-md ${
                step.done
                  ? 'border-success/30 bg-success/5'
                  : 'border-outline-variant/60 bg-surface-container-low/60'
              }`}
            >
              <span
                className={`mt-[2px] flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-label text-label-sm ${
                  step.done
                    ? 'bg-success text-on-success'
                    : 'bg-surface-container-high text-on-surface-variant'
                }`}
                aria-hidden="true"
              >
                {step.done ? '✓' : index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-label text-label-md text-on-surface">{step.title}</p>
                <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
                  {step.detail}
                </p>
              </div>
              {step.to && step.action && (
                <Link
                  to={step.to}
                  className="inline-flex shrink-0 items-center rounded-full border border-primary/70 px-md py-xs font-label text-label-sm text-primary transition-colors duration-150 hover:bg-primary hover:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  {step.action}
                </Link>
              )}
            </li>
          ))}
        </ol>

        {SETUP_STEPS.length > 3 && (
          <button
            type="button"
            onClick={() => setShowAllSteps((open) => !open)}
            className="mt-md font-label text-label-md text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {showAllSteps ? 'Show fewer steps' : `Show all ${SETUP_STEPS.length} steps`}
          </button>
        )}
      </section>
    </div>
  )
}
