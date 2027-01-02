import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import type { PublicFeeSlip } from '../../lib/types'

const statusTones: Record<string, string> = {
  ACTIVE: 'bg-secondary/15 text-on-secondary',
  PAID: 'bg-success/10 text-success',
  EXPIRED: 'bg-error/10 text-error',
  CANCELLED: 'bg-surface-container-high text-on-surface-variant',
  REPLACED: 'bg-surface-container-high text-on-surface-variant',
}

export function PublicFeeSlipPage() {
  const { slipToken = '' } = useParams<{ slipToken: string }>()
  const queryClient = useQueryClient()

  const slipQuery = useQuery<PublicFeeSlip>({
    queryKey: ['public-fee-slip', slipToken],
    queryFn: () =>
      apiFetch<PublicFeeSlip>(`/public/fees/slips/${encodeURIComponent(slipToken)}`, {
        auth: false,
      }),
    enabled: Boolean(slipToken),
    retry: false,
  })

  const mockPayMutation = useMutation({
    mutationFn: () =>
      apiFetch<PublicFeeSlip>(
        `/public/fees/slips/${encodeURIComponent(slipToken)}/mock-pay`,
        { method: 'POST', auth: false, body: {} },
      ),
    onSuccess: (slip) => {
      queryClient.setQueryData(['public-fee-slip', slipToken], slip)
    },
  })

  if (slipQuery.isPending) {
    return (
      <div className="mx-auto w-full max-w-2xl px-md py-2xl">
        <p className="font-body text-body-md text-on-surface-variant">Loading fee slip…</p>
      </div>
    )
  }

  if (slipQuery.isError || !slipQuery.data) {
    return (
      <div className="mx-auto w-full max-w-2xl px-md py-2xl">
        <Alert>
          {slipQuery.error instanceof ApiError
            ? slipQuery.error.message
            : 'We could not find this fee slip.'}
        </Alert>
      </div>
    )
  }

  const slip = slipQuery.data

  return (
    <div className="mx-auto w-full max-w-2xl px-md py-xl md:px-xl">
      <section
        aria-label={`Fee slip ${slip.rrr}`}
        className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5 print:border-0 print:p-0 print:shadow-none"
      >
        <div className="flex flex-wrap items-start justify-between gap-md border-b border-outline-variant/70 pb-md">
          <div>
            <p className="font-label text-label-sm uppercase text-accent">School fee RRR slip</p>
            <h1 className="mt-xs font-title text-title-lg text-on-surface">{slip.school.name}</h1>
            {slip.school.address && (
              <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
                {slip.school.address}
              </p>
            )}
            {slip.school.motto && (
              <p className="font-body text-body-sm text-on-surface-variant">{slip.school.motto}</p>
            )}
          </div>
          <span
            className={`rounded-full px-sm py-[2px] font-label text-label-sm ${
              statusTones[slip.status] ?? 'bg-surface-container-high text-on-surface-variant'
            }`}
          >
            {slip.status}
          </span>
        </div>

        <div className="mt-lg grid grid-cols-1 gap-md sm:grid-cols-2">
          <div className="rounded-xl border border-outline-variant/60 bg-surface-container-low/60 p-md">
            <p className="font-label text-label-sm uppercase text-on-surface-variant">Remita RRR</p>
            <p className="mt-xs font-mono text-title-lg text-on-surface">{slip.rrr}</p>
            <p className="mt-xs font-label text-label-sm uppercase text-on-surface-variant">Amount</p>
            <p className="font-title text-title-lg text-on-surface">{formatNaira(slip.amount)}</p>
          </div>
          <div className="rounded-xl border border-outline-variant/60 bg-surface-container-low/60 p-md">
            <p className="font-label text-label-sm uppercase text-on-surface-variant">Student</p>
            <p className="mt-xs font-label text-label-md text-on-surface">{slip.student.fullName}</p>
            <p className="font-body text-body-sm text-on-surface-variant">{slip.student.admissionNo}</p>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">{slip.classArm.label}</p>
          </div>
        </div>

        <dl className="mt-md grid grid-cols-1 gap-sm sm:grid-cols-2">
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Session</dt>
            <dd className="font-body text-body-md text-on-surface">
              {slip.session.name} ({slip.session.type === 'LESSON' ? 'Lesson' : 'Main'})
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Term</dt>
            <dd className="font-body text-body-md text-on-surface">{slip.term.name}</dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Expires</dt>
            <dd className="font-body text-body-md text-on-surface">
              {formatDateOnly(slip.expiresAt)}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm uppercase text-on-surface-variant">Provider</dt>
            <dd className="font-body text-body-md text-on-surface">
              {slip.provider === 'MOCK' ? 'Remita mock (testing)' : 'Remita'}
            </dd>
          </div>
        </dl>

        {slip.payment && (
          <div className="mt-md rounded-xl border border-success/30 bg-success/5 p-md">
            <p className="font-label text-label-sm uppercase text-success">Payment confirmed</p>
            <p className="mt-xs font-body text-body-md text-on-surface">
              Receipt {slip.payment.receiptNo} · {formatNaira(slip.payment.amount)} ·{' '}
              {formatDateOnly(slip.payment.paidAt)}
            </p>
          </div>
        )}

        {slip.provider === 'MOCK' && slip.status === 'ACTIVE' && (
          <p className="mt-md rounded-xl border border-secondary/30 bg-secondary/10 px-md py-sm font-body text-body-sm text-on-surface">
            Mock Remita mode is active for this school. No real money will be collected.
          </p>
        )}

        {mockPayMutation.isError && (
          <div className="mt-md">
            <Alert>
              {mockPayMutation.error instanceof ApiError
                ? mockPayMutation.error.message
                : 'Could not simulate the payment.'}
            </Alert>
          </div>
        )}

        <div className="mt-lg flex flex-wrap justify-end gap-sm print:hidden">
          {slip.canMockPay && (
            <button
              type="button"
              disabled={mockPayMutation.isPending}
              onClick={() => mockPayMutation.mutate()}
              className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-md font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              {mockPayMutation.isPending ? 'Processing…' : 'Simulate mock payment'}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center justify-center rounded-full border border-outline-variant bg-surface px-md font-label text-label-md text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Print slip
          </button>
        </div>
      </section>
    </div>
  )
}
