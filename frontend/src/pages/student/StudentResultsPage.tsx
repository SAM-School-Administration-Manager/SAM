import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ReportCard } from '../../components/results/ReportCard'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch, feeGatingBalance } from '../../lib/api'
import { formatDateOnly } from '../../lib/dates'
import type { ReportCard as ReportCardData, StudentTermsResponse } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { inputClass, secondaryButtonClass } from '../admin/academics/styles'

function formatBalance(value: number): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 2,
  }).format(value)
}

export function StudentResultsPage() {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''
  const [selectedTermId, setSelectedTermId] = useState('')

  const termsQuery = useQuery({
    queryKey: ['student-result-terms', schoolId],
    queryFn: () => apiFetch<StudentTermsResponse>(`/schools/${schoolId}/results/me/terms`),
    enabled: Boolean(schoolId),
  })

  const terms = termsQuery.data?.terms ?? []

  useEffect(() => {
    if (terms.length === 0) return
    if (!selectedTermId || !terms.some((term) => term.termId === selectedTermId)) {
      setSelectedTermId(terms[0]!.termId)
    }
  }, [terms, selectedTermId])

  const resultQuery = useQuery({
    queryKey: ['student-result', schoolId, selectedTermId],
    queryFn: () =>
      apiFetch<ReportCardData>(
        `/schools/${schoolId}/results/me/${encodeURIComponent(selectedTermId)}`,
      ),
    enabled: Boolean(schoolId && selectedTermId),
    retry: false,
  })

  if (!activeSchool) return null

  const error = resultQuery.error
  const isFeeGated = error instanceof ApiError && error.code === 'FEE_GATING'
  const balance = feeGatingBalance(error)
  const isNotPublished = error instanceof ApiError && error.code === 'RESULT_NOT_PUBLISHED'

  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Student portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Results
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          View your published term results and print your report card.
        </p>
      </div>

      {termsQuery.isPending && (
        <p className="font-body text-body-sm text-on-surface-variant">Loading published terms…</p>
      )}
      {termsQuery.isError && <Alert>We couldn&apos;t load your published results.</Alert>}

      {!termsQuery.isPending && !termsQuery.isError && terms.length === 0 && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h2 className="font-title text-title-lg text-on-surface">No published results yet</h2>
          <p className="mt-xs font-body text-body-md text-on-surface-variant">
            Your school will publish term results here once they are ready.
          </p>
        </section>
      )}

      {terms.length > 0 && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <div className="flex flex-col gap-xs sm:max-w-md">
            <label htmlFor="published-term" className="font-label text-label-md text-on-surface">
              Published term
            </label>
            <select
              id="published-term"
              value={selectedTermId}
              onChange={(event) => setSelectedTermId(event.target.value)}
              className={inputClass}
            >
              {terms.map((term) => (
                <option key={term.termId} value={term.termId}>
                  {term.sessionName} — {term.termName}
                </option>
              ))}
            </select>
          </div>
          <ul className="mt-md flex flex-col gap-xs">
            {terms.map((term) => (
              <li key={term.termId} className="font-body text-body-sm text-on-surface-variant">
                {term.sessionName} — {term.termName} · {term.classLabel} · Published{' '}
                {formatDateOnly(term.publishedAt)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {resultQuery.isPending && selectedTermId && (
        <p className="font-body text-body-sm text-on-surface-variant">Loading your result…</p>
      )}

      {isFeeGated && (
        <section className="rounded-2xl border border-error/30 bg-error/5 p-lg">
          <h2 className="font-title text-title-lg text-error">Results are fee-gated</h2>
          <p className="mt-xs font-body text-body-md text-on-surface">
            Your results for this term are published, but access is blocked until outstanding fees
            for this term are cleared.
          </p>
          {balance !== null && (
            <p className="mt-sm font-label text-label-md text-error">
              Outstanding balance: {formatBalance(balance)}
            </p>
          )}
          <Link
            to="/student/fees"
            className="mt-md inline-flex h-10 items-center justify-center rounded-full bg-primary px-md font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            Go to fees
          </Link>
        </section>
      )}

      {error && !isFeeGated && (
        <Alert>
          {isNotPublished
            ? 'These results are not available yet.'
            : error instanceof ApiError
              ? error.message
              : 'We couldn\u2019t load your result. Try again.'}
        </Alert>
      )}

      {resultQuery.data && !isFeeGated && (
        <div className="flex flex-col gap-md">
          <div className="print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className={secondaryButtonClass}
            >
              Print report card
            </button>
          </div>
          <ReportCard reportCard={resultQuery.data} />
        </div>
      )}
    </div>
  )
}
