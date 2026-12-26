import { useEffect, type ReactNode } from 'react'
import { IconClose } from '../../components/icons'
import type { Pagination, SchoolModules } from '../../lib/types'

export const platformCardClass =
  'rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5'

export const platformButtonClass =
  'inline-flex h-10 items-center justify-center gap-sm rounded-full bg-primary px-md font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

export const platformSecondaryButtonClass =
  'inline-flex h-10 items-center justify-center gap-sm rounded-full border border-outline-variant bg-surface px-md font-label text-label-md text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

export const platformSmallButtonClass =
  'inline-flex h-8 items-center justify-center gap-xs rounded-full border border-outline-variant bg-surface px-sm font-label text-label-sm text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

export const platformDangerButtonClass =
  'inline-flex h-10 items-center justify-center gap-sm rounded-full border border-error/30 bg-surface px-md font-label text-label-md text-error transition-colors duration-150 hover:bg-error/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

export const platformInputClass =
  'h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary'

export const platformLabelClass = 'font-label text-label-md text-on-surface'

export const MODULE_OPTIONS: Array<{
  key: keyof SchoolModules
  label: string
  description: string
}> = [
  {
    key: 'results',
    label: 'Results & report cards',
    description: 'Term results, broadsheets and report cards.',
  },
  {
    key: 'fees',
    label: 'Fees & payments',
    description: 'Fee schedules, invoices and payment records.',
  },
  {
    key: 'announcements',
    label: 'Announcements',
    description: 'School, class and staff notices with notifications.',
  },
  {
    key: 'admissions',
    label: 'Admissions',
    description: 'Applications and applicant intake.',
  },
  {
    key: 'timetable',
    label: 'Timetable',
    description: 'Class and exam timetables.',
  },
  {
    key: 'website',
    label: 'Public school website',
    description: 'The public facing school site and pages.',
  },
]

export const DEFAULT_MODULES: SchoolModules = {
  results: true,
  fees: true,
  announcements: true,
  admissions: true,
  timetable: true,
  website: true,
}

export function ModuleCheckboxes({
  modules,
  onChange,
  disabled = false,
}: {
  modules: SchoolModules
  onChange: (next: SchoolModules) => void
  disabled?: boolean
}) {
  return (
    <div className="grid grid-cols-1 gap-sm sm:grid-cols-2">
      {MODULE_OPTIONS.map((option) => {
        const enabled = Boolean(modules[option.key])
        return (
          <label
            key={option.key}
            className={`flex cursor-pointer items-start justify-between gap-md rounded-xl border p-md transition-colors ${
              enabled
                ? 'border-primary/40 bg-surface-container-low'
                : 'border-outline-variant/60 bg-surface'
            }`}
          >
            <span className="min-w-0">
              <span className="block font-label text-label-md text-on-surface">{option.label}</span>
              <span className="mt-[2px] block font-body text-body-sm text-on-surface-variant">
                {option.description}
              </span>
            </span>
            <input
              type="checkbox"
              checked={enabled}
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...modules, [option.key]: event.target.checked })
              }
              className="mt-[2px] h-5 w-5 shrink-0 accent-primary"
            />
          </label>
        )
      })}
    </div>
  )
}

export function PlatformStatusBadge({
  status,
}: {
  status: 'ACTIVE' | 'SUSPENDED' | string
}) {
  const tone =
    status === 'ACTIVE'
      ? 'border-success/30 bg-success/10 text-success'
      : status === 'SUSPENDED'
        ? 'border-error/30 bg-error/10 text-error'
        : 'border-outline-variant bg-surface-container text-on-surface-variant'
  const label = status === 'ACTIVE' ? 'Active' : status === 'SUSPENDED' ? 'Suspended' : status
  return (
    <span
      className={`inline-flex items-center rounded-full border px-sm py-[2px] font-mono text-[11px] uppercase ${tone}`}
    >
      {label}
    </span>
  )
}

export function PaginationControls({
  pagination,
  onPageChange,
}: {
  pagination: Pagination
  onPageChange: (page: number) => void
}) {
  const { page, totalPages, total } = pagination
  if (totalPages <= 1 && page <= 1) return null
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-sm border-t border-outline-variant/60 pt-md"
    >
      <p className="font-body text-body-sm text-on-surface-variant">
        Page {page} of {Math.max(1, totalPages)} · {total} total
      </p>
      <div className="flex items-center gap-xs">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className={platformSecondaryButtonClass}
        >
          Previous page
        </button>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className={platformSecondaryButtonClass}
        >
          Next page
        </button>
      </div>
    </nav>
  )
}

export function PlatformDialog({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-md">
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-primary/40 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="platform-dialog-heading"
        className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-2xl shadow-primary/20"
      >
        <div className="flex items-start justify-between gap-sm">
          <h2
            id="platform-dialog-heading"
            className="font-title text-title-lg text-on-surface"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-outline-variant text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <IconClose className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-md">{children}</div>
      </div>
    </div>
  )
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date)
}

export function metadataSummary(metadata: unknown): string {
  if (metadata === null || metadata === undefined) return '—'
  if (typeof metadata === 'object') {
    const keys = Object.keys(metadata as Record<string, unknown>)
    if (keys.length === 0) return '—'
  }
  try {
    const raw = JSON.stringify(metadata)
    if (!raw) return '—'
    return raw.length > 96 ? `${raw.slice(0, 93)}…` : raw
  } catch {
    return String(metadata)
  }
}
