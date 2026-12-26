import { useQuery } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { apiFetch } from '../../../lib/api'
import { formatNaira } from '../../../lib/money'
import type { FeesSummary } from '../../../lib/types'

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-outline-variant/70 bg-surface p-md shadow-sm shadow-primary/5">
      <p className="font-label text-label-sm uppercase text-on-surface-variant">{label}</p>
      <p className="mt-xs font-title text-title-lg text-on-surface">{value}</p>
    </div>
  )
}

export function FeesOverviewPanel({ schoolId }: { schoolId: string }) {
  const summaryQuery = useQuery({
    queryKey: ['fees-summary', schoolId],
    queryFn: () => apiFetch<FeesSummary>(`/schools/${schoolId}/fees/summary`),
  })

  if (summaryQuery.isPending) {
    return (
      <div className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
        <div className="animate-pulse space-y-sm">
          <div className="h-4 w-32 rounded bg-surface-container-high" />
          <div className="h-10 w-full rounded-xl bg-surface-container-low" />
        </div>
      </div>
    )
  }

  if (summaryQuery.isError) {
    return (
      <Alert>
        <div className="flex flex-wrap items-center justify-between gap-sm">
          <span>We couldn&apos;t load the fees overview.</span>
          <button
            type="button"
            onClick={() => void summaryQuery.refetch()}
            className="font-label text-label-md underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      </Alert>
    )
  }

  const { counts, totals } = summaryQuery.data

  return (
    <div className="flex flex-col gap-md">
      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Fees overview</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Totals across all invoices for this school.
        </p>
        <div className="mt-lg grid grid-cols-1 gap-md sm:grid-cols-3">
          <StatCard label="Total billed" value={formatNaira(totals.billed)} />
          <StatCard label="Collected" value={formatNaira(totals.collected)} />
          <StatCard label="Outstanding" value={formatNaira(totals.outstanding)} />
        </div>
        <div className="mt-md grid grid-cols-2 gap-sm sm:grid-cols-4">
          <div className="rounded-xl border border-outline-variant/60 p-sm">
            <p className="font-label text-label-sm text-on-surface-variant">Unpaid invoices</p>
            <p className="mt-[2px] font-title text-title-md text-on-surface">{counts.UNPAID}</p>
          </div>
          <div className="rounded-xl border border-outline-variant/60 p-sm">
            <p className="font-label text-label-sm text-on-surface-variant">Partial invoices</p>
            <p className="mt-[2px] font-title text-title-md text-on-surface">{counts.PARTIAL}</p>
          </div>
          <div className="rounded-xl border border-outline-variant/60 p-sm">
            <p className="font-label text-label-sm text-on-surface-variant">Paid invoices</p>
            <p className="mt-[2px] font-title text-title-md text-on-surface">{counts.PAID}</p>
          </div>
          <div className="rounded-xl border border-outline-variant/60 p-sm">
            <p className="font-label text-label-sm text-on-surface-variant">Total invoices</p>
            <p className="mt-[2px] font-title text-title-md text-on-surface">{counts.total}</p>
          </div>
        </div>
      </section>
    </div>
  )
}
