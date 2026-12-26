import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import type { GradeBand, GradingScheme } from '../../../lib/types'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../academics/styles'

type BandRow = {
  min: string
  max: string
  letter: string
  remark: string
}

const DEFAULT_ROWS: BandRow[] = [
  { min: '0', max: '39', letter: 'F', remark: 'Needs improvement' },
  { min: '40', max: '69', letter: 'C', remark: 'Fair' },
  { min: '70', max: '100', letter: 'A', remark: 'Excellent' },
]

function rowsFromBands(bands: GradeBand[] | undefined): BandRow[] {
  if (!bands || bands.length === 0) return DEFAULT_ROWS
  return [...bands]
    .sort((a, b) => a.min - b.min)
    .map((band) => ({
      min: String(band.min),
      max: String(band.max),
      letter: band.letter,
      remark: band.remark ?? '',
    }))
}

function validateRows(rows: BandRow[]): { bands: GradeBand[] } | { error: string } {
  const bands: GradeBand[] = []
  for (const [index, row] of rows.entries()) {
    const min = Number(row.min)
    const max = Number(row.max)
    const letter = row.letter.trim()
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max > 100 || min > max) {
      return { error: `Band ${index + 1} needs whole-number min/max scores between 0 and 100 with min ≤ max.` }
    }
    if (!letter) return { error: `Band ${index + 1} needs a grade letter.` }
    bands.push({ min, max, letter, remark: row.remark.trim() || undefined })
  }
  const sorted = [...bands].sort((a, b) => a.min - b.min)
  if (sorted[0]!.min !== 0) return { error: 'Grade bands must start at 0.' }
  if (sorted[sorted.length - 1]!.max !== 100) return { error: 'Grade bands must end at 100.' }
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index]!.min !== sorted[index - 1]!.max + 1) {
      return { error: 'Grade bands must be contiguous with no overlaps or gaps.' }
    }
  }
  return { bands: sorted }
}

export function GradingPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const queryKey = ['results-grading', schoolId]
  const gradingQuery = useQuery({
    queryKey,
    queryFn: () => apiFetch<{ scheme: GradingScheme | null }>(`/schools/${schoolId}/results/grading`),
  })

  const [rows, setRows] = useState<BandRow[]>(DEFAULT_ROWS)
  const [clientError, setClientError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (gradingQuery.data) {
      setRows(rowsFromBands(gradingQuery.data.scheme?.bands))
    }
  }, [gradingQuery.data])

  const mutation = useMutation({
    mutationFn: (payload: { name?: string; bands: GradeBand[] }) =>
      apiFetch<{ scheme: GradingScheme }>(`/schools/${schoolId}/results/grading`, {
        method: 'PUT',
        body: payload,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data)
      setSaved(true)
      setClientError(null)
    },
  })

  function updateRow(index: number, patch: Partial<BandRow>) {
    setSaved(false)
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  function handleSave() {
    const result = validateRows(rows)
    if ('error' in result) {
      setClientError(result.error)
      return
    }
    setClientError(null)
    mutation.mutate({
      ...(gradingQuery.data?.scheme?.name ? { name: gradingQuery.data.scheme.name } : {}),
      bands: result.bands,
    })
  }

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-title text-title-lg text-on-surface">Grading scheme</h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Bands must cover the full 0–100 range with no overlaps or gaps. Scores are inclusive of
            each band&apos;s min and max.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSaved(false)
            setRows((current) => [...current, { min: '', max: '', letter: '', remark: '' }])
          }}
          className={secondaryButtonClass}
        >
          Add band
        </button>
      </div>

      {gradingQuery.isPending && (
        <p className="mt-md font-body text-body-sm text-on-surface-variant">Loading grading scheme…</p>
      )}
      {gradingQuery.isError && (
        <div className="mt-md">
          <Alert>We couldn&apos;t load the grading scheme.</Alert>
        </div>
      )}

      {!gradingQuery.isPending && !gradingQuery.isError && (
        <>
          <div className="mt-md flex flex-col gap-sm">
            {rows.map((row, index) => (
              <div
                key={index}
                className="grid grid-cols-2 gap-sm rounded-xl border border-outline-variant/60 p-sm md:grid-cols-[100px_100px_100px_1fr_auto]"
              >
                <input
                  aria-label={`Band ${index + 1} min`}
                  type="number"
                  value={row.min}
                  onChange={(event) => updateRow(index, { min: event.target.value })}
                  placeholder="Min"
                  className={inputClass}
                />
                <input
                  aria-label={`Band ${index + 1} max`}
                  type="number"
                  value={row.max}
                  onChange={(event) => updateRow(index, { max: event.target.value })}
                  placeholder="Max"
                  className={inputClass}
                />
                <input
                  aria-label={`Band ${index + 1} letter`}
                  value={row.letter}
                  onChange={(event) => updateRow(index, { letter: event.target.value })}
                  placeholder="Grade"
                  className={inputClass}
                />
                <input
                  aria-label={`Band ${index + 1} remark`}
                  value={row.remark}
                  onChange={(event) => updateRow(index, { remark: event.target.value })}
                  placeholder="Remark (optional)"
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => {
                    setSaved(false)
                    setRows((current) => current.filter((_, i) => i !== index))
                  }}
                  disabled={rows.length <= 1}
                  aria-label={`Remove band ${index + 1}`}
                  className={secondaryButtonClass}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          {(clientError || mutation.isError) && (
            <div className="mt-md">
              <Alert>
                {clientError ??
                  (mutation.error instanceof ApiError
                    ? mutation.error.message
                    : 'We could not save the grading scheme.')}
              </Alert>
            </div>
          )}
          {saved && !mutation.isPending && (
            <div className="mt-md">
              <Alert tone="success">Grading scheme saved.</Alert>
            </div>
          )}

          <div className="mt-lg flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              disabled={mutation.isPending}
              className={primaryButtonClass}
            >
              {mutation.isPending ? 'Saving…' : 'Save grading scheme'}
            </button>
          </div>
        </>
      )}
    </section>
  )
}
