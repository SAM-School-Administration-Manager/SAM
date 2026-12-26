import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import type { AssessmentComponent } from '../../../lib/types'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../academics/styles'

type ComponentRow = {
  name: string
  maxScore: string
}

type ComponentsResponse = {
  components: AssessmentComponent[]
  totalMaxScore: number
}

function rowsFromComponents(components: AssessmentComponent[] | undefined): ComponentRow[] {
  if (!components || components.length === 0) {
    return [
      { name: 'CA', maxScore: '40' },
      { name: 'Exam', maxScore: '60' },
    ]
  }
  return components.map((component) => ({
    name: component.name,
    maxScore: String(component.maxScore),
  }))
}

export function ComponentsPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const queryKey = ['results-components', schoolId]
  const componentsQuery = useQuery({
    queryKey,
    queryFn: () => apiFetch<ComponentsResponse>(`/schools/${schoolId}/results/components`),
  })

  const [rows, setRows] = useState<ComponentRow[]>(rowsFromComponents(undefined))
  const [clientError, setClientError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (componentsQuery.data) {
      setRows(rowsFromComponents(componentsQuery.data.components))
    }
  }, [componentsQuery.data])

  const mutation = useMutation({
    mutationFn: (payload: { components: Array<{ name: string; maxScore: number; order: number }> }) =>
      apiFetch<ComponentsResponse>(`/schools/${schoolId}/results/components`, {
        method: 'PUT',
        body: payload,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data)
      setSaved(true)
      setClientError(null)
    },
  })

  const totalMaxScore = rows.reduce((sum, row) => {
    const value = Number(row.maxScore)
    return Number.isFinite(value) ? sum + value : sum
  }, 0)

  function updateRow(index: number, patch: Partial<ComponentRow>) {
    setSaved(false)
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  function handleSave() {
    const components: Array<{ name: string; maxScore: number; order: number }> = []
    const seen = new Set<string>()
    for (const [index, row] of rows.entries()) {
      const name = row.name.trim()
      const maxScore = Number(row.maxScore)
      if (!name) {
        setClientError(`Component ${index + 1} needs a name.`)
        return
      }
      if (seen.has(name.toLowerCase())) {
        setClientError('Component names must be unique.')
        return
      }
      seen.add(name.toLowerCase())
      if (!Number.isInteger(maxScore) || maxScore <= 0) {
        setClientError(`Component ${index + 1} max score must be a positive whole number.`)
        return
      }
      components.push({ name, maxScore, order: index + 1 })
    }
    const total = components.reduce((sum, component) => sum + component.maxScore, 0)
    if (total !== 100) {
      setClientError(`Assessment component max scores must sum to 100 (currently ${total}).`)
      return
    }
    setClientError(null)
    mutation.mutate({ components })
  }

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-title text-title-lg text-on-surface">Assessment components</h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            School-level components used for every subject. Max scores must add up to 100.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSaved(false)
            setRows((current) => [...current, { name: '', maxScore: '' }])
          }}
          className={secondaryButtonClass}
        >
          Add component
        </button>
      </div>

      {componentsQuery.isPending && (
        <p className="mt-md font-body text-body-sm text-on-surface-variant">
          Loading assessment components…
        </p>
      )}
      {componentsQuery.isError && (
        <div className="mt-md">
          <Alert>We couldn&apos;t load assessment components.</Alert>
        </div>
      )}

      {!componentsQuery.isPending && !componentsQuery.isError && (
        <>
          <div className="mt-md flex flex-col gap-sm">
            {rows.map((row, index) => (
              <div
                key={index}
                className="grid grid-cols-[1fr_140px_auto] gap-sm rounded-xl border border-outline-variant/60 p-sm"
              >
                <input
                  aria-label={`Component ${index + 1} name`}
                  value={row.name}
                  onChange={(event) => updateRow(index, { name: event.target.value })}
                  placeholder="Component name"
                  className={inputClass}
                />
                <input
                  aria-label={`Component ${index + 1} max score`}
                  type="number"
                  value={row.maxScore}
                  onChange={(event) => updateRow(index, { maxScore: event.target.value })}
                  placeholder="Max score"
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => {
                    setSaved(false)
                    setRows((current) => current.filter((_, i) => i !== index))
                  }}
                  disabled={rows.length <= 1}
                  aria-label={`Remove component ${index + 1}`}
                  className={secondaryButtonClass}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <p
            className={`mt-md font-label text-label-md ${
              totalMaxScore === 100 ? 'text-success' : 'text-error'
            }`}
          >
            Total max score: {totalMaxScore} / 100
          </p>

          {(clientError || mutation.isError) && (
            <div className="mt-md">
              <Alert>
                {clientError ??
                  (mutation.error instanceof ApiError
                    ? mutation.error.message
                    : 'We could not save assessment components.')}
              </Alert>
            </div>
          )}
          {saved && !mutation.isPending && (
            <div className="mt-md">
              <Alert tone="success">Assessment components saved.</Alert>
            </div>
          )}

          <div className="mt-lg flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              disabled={mutation.isPending}
              className={primaryButtonClass}
            >
              {mutation.isPending ? 'Saving…' : 'Save assessment components'}
            </button>
          </div>
        </>
      )}
    </section>
  )
}
