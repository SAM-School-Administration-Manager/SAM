import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetch } from '../../../lib/api'
import { formatDateOnly, toDateInputValue } from '../../../lib/dates'
import { formatNaira } from '../../../lib/money'
import type { FeeItem, FeeItemListResponse } from '../../../lib/types'
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from '../academics/styles'
import { useAcademicOptions } from './useAcademicOptions'

type FeeItemForm = {
  name: string
  amount: string
  termId: string
  classArmId: string
  dueDate: string
}

const emptyForm: FeeItemForm = {
  name: '',
  amount: '',
  termId: '',
  classArmId: '',
  dueDate: '',
}

export function FeeItemsPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const { terms, classes } = useAcademicOptions(schoolId)
  const [form, setForm] = useState<FeeItemForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const itemsQuery = useQuery({
    queryKey: ['fees-items', schoolId],
    queryFn: () => apiFetch<FeeItemListResponse>(`/schools/${schoolId}/fees/items`),
  })

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['fees-items', schoolId] })

  const saveMutation = useMutation({
    mutationFn: (input: { id: string | null; payload: Record<string, unknown> }) =>
      input.id
        ? apiFetch<{ item: FeeItem }>(`/schools/${schoolId}/fees/items/${input.id}`, {
            method: 'PATCH',
            body: input.payload,
          })
        : apiFetch<{ item: FeeItem }>(`/schools/${schoolId}/fees/items`, {
            method: 'POST',
            body: input.payload,
          }),
    onSuccess: (result, variables) => {
      setError(null)
      setMessage(variables.id ? `Fee item "${result.item.name}" updated.` : `Fee item "${result.item.name}" created.`)
      setForm(emptyForm)
      setEditingId(null)
      void invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not save the fee item.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/schools/${schoolId}/fees/items/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setError(null)
      setMessage('Fee item deleted.')
      void invalidate()
    },
    onError: (err) => {
      setMessage(null)
      setError(err instanceof ApiError ? err.message : 'Could not delete the fee item.')
    },
  })

  function update<K extends keyof FeeItemForm>(key: K, value: FeeItemForm[K]) {
    setMessage(null)
    setForm((current) => ({ ...current, [key]: value }))
  }

  function startEdit(item: FeeItem) {
    setMessage(null)
    setError(null)
    setEditingId(item.id)
    setForm({
      name: item.name,
      amount: String(item.amount),
      termId: item.termId ?? '',
      classArmId: item.classArmId ?? '',
      dueDate: toDateInputValue(item.dueDate),
    })
  }

  function cancelEdit() {
    setEditingId(null)
    setForm(emptyForm)
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage(null)
    const name = form.name.trim()
    if (!name) {
      setError('Fee item name is required.')
      return
    }
    const amount = Number(form.amount)
    if (!Number.isInteger(amount) || amount <= 0) {
      setError('Amount must be a whole number of Naira greater than 0.')
      return
    }
    setError(null)
    saveMutation.mutate({
      id: editingId,
      payload: {
        name,
        amount,
        termId: form.termId || null,
        classArmId: form.classArmId || null,
        dueDate: form.dueDate || null,
      },
    })
  }

  function handleDelete(item: FeeItem) {
    if (!window.confirm(`Delete fee item "${item.name}"? This cannot be undone.`)) return
    deleteMutation.mutate(item.id)
  }

  const items = itemsQuery.data?.items ?? []

  return (
    <div className="flex flex-col gap-lg">
      {error && <Alert>{error}</Alert>}
      {message && !error && <Alert tone="success">{message}</Alert>}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">
          {editingId ? 'Edit fee item' : 'Add fee item'}
        </h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Fee items apply to all students in the term, or only the selected class when a class is
          chosen.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-2 lg:grid-cols-3"
          noValidate
        >
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Fee item name</span>
            <input
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Tuition"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Amount (NGN)</span>
            <input
              type="number"
              min="1"
              step="1"
              value={form.amount}
              onChange={(event) => update('amount', event.target.value)}
              placeholder="50000"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Term (optional)</span>
            <select
              value={form.termId}
              onChange={(event) => update('termId', event.target.value)}
              className={inputClass}
            >
              <option value="">All terms</option>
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
              value={form.classArmId}
              onChange={(event) => update('classArmId', event.target.value)}
              className={inputClass}
            >
              <option value="">All classes</option>
              {classes.map((classArm) => (
                <option key={classArm.id} value={classArm.id}>
                  {classArm.level} {classArm.arm}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Due date (optional)</span>
            <input
              type="date"
              value={form.dueDate}
              onChange={(event) => update('dueDate', event.target.value)}
              className={inputClass}
            />
          </label>
          <div className="flex flex-wrap gap-sm">
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className={primaryButtonClass}
            >
              {saveMutation.isPending
                ? 'Saving…'
                : editingId
                  ? 'Save fee item'
                  : 'Add fee item'}
            </button>
            {editingId && (
              <button type="button" onClick={cancelEdit} className={secondaryButtonClass}>
                Cancel edit
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Fee items</h2>
        {itemsQuery.isPending && (
          <p className="mt-md font-body text-body-sm text-on-surface-variant">Loading fee items…</p>
        )}
        {itemsQuery.isError && (
          <div className="mt-md">
            <Alert>We couldn&apos;t load fee items.</Alert>
          </div>
        )}
        {!itemsQuery.isPending && !itemsQuery.isError && items.length === 0 && (
          <p className="mt-md font-body text-body-md text-on-surface-variant">
            No fee items yet. Add your first fee item above.
          </p>
        )}
        {items.length > 0 && (
          <div className="mt-md overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
                  <th className="py-sm pr-sm">Name</th>
                  <th className="py-sm pr-sm">Amount</th>
                  <th className="py-sm pr-sm">Term</th>
                  <th className="py-sm pr-sm">Class</th>
                  <th className="py-sm pr-sm">Due date</th>
                  <th className="py-sm text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b border-outline-variant/40">
                    <td className="py-sm pr-sm font-label text-label-md text-on-surface">
                      {item.name}
                    </td>
                    <td className="py-sm pr-sm font-body text-body-md text-on-surface">
                      {formatNaira(item.amount)}
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                      {item.term ? `${item.term.sessionName} — ${item.term.name}` : 'All terms'}
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                      {item.classLabel ?? 'All classes'}
                    </td>
                    <td className="py-sm pr-sm font-body text-body-sm text-on-surface-variant">
                      {formatDateOnly(item.dueDate)}
                    </td>
                    <td className="py-sm text-right">
                      <div className="inline-flex gap-xs">
                        <button
                          type="button"
                          aria-label={`Edit ${item.name}`}
                          onClick={() => startEdit(item)}
                          className={`${smallButtonClass} bg-surface-container-high text-on-surface hover:bg-surface-container-high/80`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${item.name}`}
                          onClick={() => handleDelete(item)}
                          disabled={deleteMutation.isPending}
                          className={`${smallButtonClass} bg-error/10 text-error hover:bg-error/15`}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
