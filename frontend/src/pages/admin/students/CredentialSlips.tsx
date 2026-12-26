import { useState } from 'react'
import { Alert } from '../../../components/ui/Alert'
import { ApiError, apiFetchBlob, saveBlob } from '../../../lib/api'
import { schoolHostname } from '../../../lib/slug'
import type { CredentialRow } from '../../../lib/types'
import { useAuth } from '../../../lib/useAuth'
import { primaryButtonClass, secondaryButtonClass } from './styles'

export function CredentialSlips({
  schoolId,
  credentials,
  jobId,
  title,
  onClose,
}: {
  schoolId: string
  credentials: CredentialRow[]
  jobId?: string
  title: string
  onClose?: () => void
}) {
  const { activeSchool } = useAuth()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  async function handleExport() {
    setExportError(null)
    setExporting(true)
    try {
      const query = jobId ? `?jobId=${encodeURIComponent(jobId)}` : ''
      const download = await apiFetchBlob(
        `/schools/${schoolId}/students/credentials/export${query}`,
      )
      saveBlob(download, 'student-credentials.xlsx')
    } catch (error) {
      setExportError(
        error instanceof ApiError ? error.message : 'Could not export credentials. Try again.',
      )
    } finally {
      setExporting(false)
    }
  }

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <div className="no-print flex flex-wrap items-start justify-between gap-md">
        <div>
          <h2 className="font-title text-title-lg text-on-surface">{title}</h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            {credentials.length} {credentials.length === 1 ? 'slip' : 'slips'}. Print and hand each
            slip to its student — treat these passwords as sensitive.
          </p>
        </div>
        <div className="flex flex-wrap gap-sm">
          <button
            type="button"
            onClick={() => window.print()}
            disabled={credentials.length === 0}
            className={primaryButtonClass}
          >
            Print slips
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting || credentials.length === 0}
            className={secondaryButtonClass}
          >
            {exporting ? 'Exporting…' : 'Export Excel'}
          </button>
          {onClose && (
            <button type="button" onClick={onClose} className={secondaryButtonClass}>
              Close
            </button>
          )}
        </div>
      </div>

      {exportError && (
        <div className="no-print mt-md">
          <Alert>{exportError}</Alert>
        </div>
      )}

      <div id="credential-slips" className="mt-lg grid grid-cols-1 gap-md md:grid-cols-2">
        {credentials.map((credential) => (
          <article
            key={credential.studentId}
            className="credential-slip rounded-2xl border border-primary/25 bg-surface p-lg"
          >
            <div className="flex items-start justify-between gap-md border-b border-dashed border-outline-variant pb-sm">
              <div>
                <p className="font-label text-label-sm uppercase tracking-wide text-accent">
                  Student login slip
                </p>
                <p className="mt-[2px] font-title text-title-md text-on-surface">
                  {activeSchool?.name ?? 'Your school'}
                </p>
              </div>
              <p className="text-right font-mono text-mono-sm text-on-surface-variant">
                {activeSchool ? schoolHostname(activeSchool.slug) : ''}
              </p>
            </div>

            <dl className="mt-md grid grid-cols-[auto_1fr] gap-x-md gap-y-xs text-body-sm">
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">Student</dt>
              <dd className="font-label text-label-md text-on-surface">{credential.fullName}</dd>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                Admission no
              </dt>
              <dd className="font-mono text-mono-sm text-on-surface">{credential.admissionNo}</dd>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">Class</dt>
              <dd className="font-body text-body-sm text-on-surface">
                {credential.classLabel ?? 'Unassigned'}
              </dd>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                Initial password
              </dt>
              <dd className="break-all rounded-lg border border-secondary/40 bg-surface-container-high px-sm py-xs font-mono text-mono-sm font-semibold text-on-surface">
                {credential.initialPassword}
              </dd>
            </dl>

            <p className="mt-md border-t border-dashed border-outline-variant pt-sm font-body text-[11px] leading-[1.45] text-on-surface-variant">
              Log in with your admission number and this initial password. On first login you&apos;ll
              choose your own password and verify an announcement channel.
            </p>
          </article>
        ))}
      </div>
    </section>
  )
}
