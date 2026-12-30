import { IconCheck } from '../../../components/icons'
import { formatNaira } from '../../../lib/money'
import type { BillingSummary } from '../../../lib/types'

export function PlansPanel({ summary }: { summary: BillingSummary }) {
  const modules = [...summary.modules].sort((a, b) => a.sortOrder - b.sortOrder)
  const isCore = summary.corePlan.id === summary.plan.id

  return (
    <section
      aria-labelledby="billing-modules-heading"
      className="flex flex-col gap-md rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
    >
      <div>
        <h2 id="billing-modules-heading" className="font-title text-title-lg text-on-surface">
          Modules &amp; pricing
        </h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          SAM is priced per module, not by flat school tiers. Module activation and billing are
          managed with SAM during rollout while final per-module pricing is confirmed.
        </p>
      </div>

      <div className="rounded-xl border border-primary/30 bg-surface-container-low p-md">
        <div className="flex flex-wrap items-start justify-between gap-sm">
          <div>
            <p className="font-label text-label-sm uppercase text-on-surface-variant">
              Core workspace
            </p>
            <p className="mt-xs font-label text-label-md text-on-surface">
              {summary.corePlan.name} — active core workspace
            </p>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              {summary.corePlan.studentMax === null
                ? 'Unlimited students'
                : `Up to ${summary.corePlan.studentMax} students`}{' '}
              · No renewal required
            </p>
          </div>
          {isCore ? (
            <span className="rounded-full bg-success/10 px-md py-xs font-label text-label-sm text-success">
              Current workspace
            </span>
          ) : (
            <span className="rounded-full bg-secondary/20 px-md py-xs font-label text-label-sm text-on-surface">
              Legacy plan: {summary.plan.name}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-md md:grid-cols-2 xl:grid-cols-3">
        {modules.map((module) => (
          <article
            key={module.key}
            aria-label={module.name}
            className="flex flex-col gap-sm rounded-2xl border border-outline-variant/70 bg-surface p-md"
          >
            <div className="flex items-start justify-between gap-sm">
              <h3 className="font-title text-title-md text-on-surface">{module.name}</h3>
              {module.isPlaceholder && (
                <span className="shrink-0 rounded-full bg-surface-container-high px-sm py-[2px] font-label text-label-sm text-on-surface-variant">
                  Placeholder price
                </span>
              )}
            </div>
            <p className="text-pretty font-body text-body-sm text-on-surface-variant">
              {module.description}
            </p>
            <div className="flex flex-col gap-[2px]">
              <p className="font-title text-title-md text-on-surface">
                {module.pricePerTerm === 0 ? 'Free' : `${formatNaira(module.pricePerTerm)} / term`}
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                {module.pricePerYear === 0 ? 'Free' : `${formatNaira(module.pricePerYear)} / year`}
              </p>
            </div>
            <ul className="flex flex-1 flex-col gap-[4px]">
              {module.highlights.map((highlight) => (
                <li
                  key={highlight}
                  className="flex items-start gap-xs font-body text-body-sm text-on-surface-variant"
                >
                  <IconCheck className="mt-[3px] h-3.5 w-3.5 shrink-0 text-success" />
                  <span>{highlight}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  )
}
