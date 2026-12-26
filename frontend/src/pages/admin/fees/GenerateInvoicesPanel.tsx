import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import type { GenerateInvoicesResult } from '../../../lib/types'
import { inputClass, primaryButtonClass } from '../academics/styles'
import { useAcademicOptions } from './useAcademicOptions'

export function GenerateInvoicesPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const { terms, classes, isLoading } = useAcademicOptions(schoolId)
  const [termId, setTermId] = useState('')
  const [classArmId, setClassArmId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<GenerateInvoicesResult | null>(null)

  const defaultTermId = terms.find((term) => term.isCurrent)?.id ?? terms[0]?.id ?? ''
  const effectiveTermId = termId || defaultTermId

  const generateMutation = useMutation({
    mutationFn: () =>
      apiFetch<GenerateInvoicesResult>(`/schools/${schoolId}/fees/invoices/generate`, {
        method: 'POST',
        body: { termId: effectiveTermId, classArmId: classArmId || null },
      }),
    onSuccess: (data) => {
      setError(null)
      setResult(data)
      void queryClient.invalidateQueries({ queryKey: ['fees-invoices', schoolId] })
      void queryClient.invalidateQueries({ queryKey: ['fees-summary', schoolId] })
    },
    onError: (err) => {
      setResult(null)
      setError(err instanceof ApiError ? err.message : 'Could not generate invoices.')
    },
  })

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!effectiveTermId) {
      setError('Choose a term before generating invoices.')
      return
    }
    setError(null)
    generateMutation.mutate()
  }

  return (
    <div className="flex flex-col gap-lg">
      {error && <Alert>{error}</Alert>}
      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Generate invoices</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Create invoices for active students using the fee items for the selected term. Students
          who already have an invoice for the term are skipped, so it is safe to run again.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-3"
          noValidate
        >
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Term</span>
            <select
              value={effectiveTermId}
              onChange={(event) => {
                setTermId(event.target.value)
                setResult(null)
              }}
              className={inputClass}
              disabled={isLoading}
            >
              <option value="">Select term</option>
              {terms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Class (optional)</span>
            <select
              value={classArmId}
              onChange={(event) => {
                setClassArmId(event.target.value)
                setResult(null)
              }}
              className={inputClass}
              disabled={isLoading}
            >
              <option value="">All classes</option>
              {classes.map((classArm) => (
                <option key={classArm.id} value={classArm.id}>
                  {classArm.level} {classArm.arm}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={generateMutation.isPending || !effectiveTermId}
            className={primaryButtonClass}
          >
            {generateMutation.isPending ? 'Generating…' : 'Generate invoices'}
          </button>
        </form>

        {result && (
          <div className="mt-md">
            <Alert tone="success">
              Generated {result.created} invoice{result.created === 1 ? '' : 's'} for{' '}
              {result.total} student{result.total === 1 ? '' : 's'}. Skipped {result.skipped}{' '}
              ({result.skippedExisting} already invoiced, {result.skippedNoItems} with no matching
              fee items).
            </Alert>
          </div>
        )}
      </section>
    </div>
  )
}
