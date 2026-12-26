import type { BillingUsage } from '../../../lib/types'

export function UsageCard({ usage }: { usage: BillingUsage }) {
  const percent =
    usage.studentLimit === null
      ? null
      : Math.min(
          100,
          Math.max(
            0,
            usage.studentUsagePercent ??
              (usage.studentLimit > 0
                ? Math.round((usage.activeStudents / usage.studentLimit) * 100)
                : 0),
          ),
        )
  const overLimit = usage.studentLimit !== null && usage.activeStudents > usage.studentLimit

  return (
    <section
      aria-labelledby="billing-usage-heading"
      className="flex flex-col gap-md rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
    >
      <div className="flex flex-wrap items-start justify-between gap-sm">
        <div>
          <h2 id="billing-usage-heading" className="font-title text-title-lg text-on-surface">
            Student usage
          </h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            {usage.studentLimit === null
              ? `Unlimited students — ${usage.activeStudents} active ${usage.activeStudents === 1 ? 'student' : 'students'}.`
              : `${usage.activeStudents} of ${usage.studentLimit} active students.`}
          </p>
        </div>
        {percent !== null && (
          <span className="font-label text-label-md text-on-surface-variant">{percent}% used</span>
        )}
      </div>

      {usage.studentLimit === null ? (
        <p className="font-label text-label-md text-primary">Unlimited</p>
      ) : (
        <div
          role="progressbar"
          aria-label="Student usage"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? 0}
          className="h-2.5 w-full overflow-hidden rounded-full bg-surface-container-high"
        >
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${
              overLimit ? 'bg-error' : percent !== null && percent >= 85 ? 'bg-accent' : 'bg-primary'
            }`}
            style={{ width: `${percent ?? 0}%` }}
          />
        </div>
      )}

      {overLimit && (
        <p className="rounded-xl border border-error/30 bg-error/5 px-md py-sm font-body text-body-sm text-error">
          You have more active students than this plan allows. Existing data is kept, but reduce
          students or upgrade to stay within the limit.
        </p>
      )}
    </section>
  )
}
