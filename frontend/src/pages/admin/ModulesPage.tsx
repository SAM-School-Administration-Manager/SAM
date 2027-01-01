import { useQuery } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { apiFetch } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import type { SchoolModulesOverview } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

const STATUS_TONES: Record<string, string> = {
  ACTIVE: 'border-success/30 bg-success/10 text-success',
  EXPIRED: 'border-accent/30 bg-accent/10 text-on-surface',
  INACTIVE: 'border-outline-variant bg-surface-container text-on-surface-variant',
}

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Active',
  EXPIRED: 'Expired',
  INACTIVE: 'Inactive',
}

const SOURCE_LABELS: Record<string, string> = {
  PAID: 'Paid subscription',
  COMP: 'Complimentary / testing access',
}

export function ModulesPage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? null

  const modulesQuery = useQuery({
    queryKey: ['school-modules', schoolId],
    queryFn: () => apiFetch<SchoolModulesOverview>(`/schools/${schoolId}/modules`),
    enabled: Boolean(schoolId),
  })

  if (!activeSchool || !schoolId) return null

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Setup</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Modules
        </h1>
        <p className="mt-xs max-w-2xl text-pretty font-body text-body-md text-on-surface-variant">
          Your school workspace always includes the website. Add paid modules when your school
          subscribes to them; inactive modules stay hidden until activated.
        </p>
      </div>

      {modulesQuery.isPending && (
        <div className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
          <div className="animate-pulse space-y-sm">
            <div className="h-4 w-32 rounded bg-surface-container-high" />
            <div className="h-4 w-64 rounded bg-surface-container-low" />
            <div className="h-4 w-48 rounded bg-surface-container-low" />
          </div>
        </div>
      )}

      {modulesQuery.isError && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>We couldn&apos;t load your school modules.</span>
            <button
              type="button"
              onClick={() => void modulesQuery.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      )}

      {modulesQuery.data && (
        <>
          <section className="rounded-2xl border border-primary/30 bg-surface-container-low p-lg">
            <div className="flex flex-wrap items-start justify-between gap-sm">
              <div className="min-w-0">
                <span className="inline-flex items-center rounded-full border border-success/30 bg-success/10 px-sm py-[2px] font-mono text-[11px] uppercase text-success">
                  Core
                </span>
                <h2 className="mt-sm font-title text-title-lg text-on-surface">
                  {modulesQuery.data.core.name}
                </h2>
                <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                  {modulesQuery.data.core.description}
                </p>
              </div>
              <span className="inline-flex items-center rounded-full border border-success/30 bg-success/10 px-sm py-[2px] font-mono text-[11px] uppercase text-success">
                Always active
              </span>
            </div>
          </section>

          <section className="flex flex-col gap-md">
            <div>
              <h2 className="font-title text-title-lg text-on-surface">Add-on modules</h2>
              <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                {modulesQuery.data.activation.note} Contact SAM to arrange activation.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-md md:grid-cols-2">
              {modulesQuery.data.modules.map((module) => (
                <article
                  key={module.key}
                  aria-label={module.name}
                  className={`flex flex-col gap-sm rounded-2xl border p-lg shadow-sm shadow-primary/5 ${
                    module.enabled
                      ? 'border-primary/40 bg-surface'
                      : 'border-outline-variant/70 bg-surface'
                  }`}
                >
                  <div className="flex items-start justify-between gap-sm">
                    <div className="min-w-0">
                      <h3 className="font-title text-title-md text-on-surface">{module.name}</h3>
                      <p className="mt-xs text-pretty font-body text-body-sm text-on-surface-variant">
                        {module.description}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center rounded-full border px-sm py-[2px] font-mono text-[11px] uppercase ${
                        STATUS_TONES[module.status] ?? STATUS_TONES.INACTIVE
                      }`}
                    >
                      {STATUS_LABELS[module.status] ?? module.status}
                    </span>
                  </div>

                  {module.enabled && (
                    <dl className="grid grid-cols-1 gap-xs font-body text-body-sm text-on-surface-variant">
                      {module.source && (
                        <div className="flex flex-wrap gap-xs">
                          <dt className="font-label text-label-sm uppercase">Access</dt>
                          <dd>{SOURCE_LABELS[module.source] ?? module.source}</dd>
                        </div>
                      )}
                      {module.startsAt && (
                        <div className="flex flex-wrap gap-xs">
                          <dt className="font-label text-label-sm uppercase">Starts</dt>
                          <dd>{formatDateOnly(module.startsAt)}</dd>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-xs">
                        <dt className="font-label text-label-sm uppercase">Ends</dt>
                        <dd>{module.endsAt ? formatDateOnly(module.endsAt) : 'No end date'}</dd>
                      </div>
                      {module.note && (
                        <div className="flex flex-wrap gap-xs">
                          <dt className="font-label text-label-sm uppercase">Note</dt>
                          <dd>{module.note}</dd>
                        </div>
                      )}
                    </dl>
                  )}
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
