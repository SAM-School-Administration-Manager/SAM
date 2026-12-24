import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiDownload, apiFetch, saveBlob } from '../../lib/api'
import type { ClassArm, Student } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

export function CredentialsPanel({ heading = true }: { heading?: boolean }) {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id ?? ''
  const [classArmId, setClassArmId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)

  const classArmsQuery = useQuery({
    queryKey: ['class-arms', schoolId],
    queryFn: () => apiFetch<ClassArm[]>(`/schools/${schoolId}/academics/class-arms`),
    enabled: Boolean(schoolId),
  })

  const queryString = classArmId ? `?classArmId=${encodeURIComponent(classArmId)}` : ''

  const credentialsQuery = useQuery({
    queryKey: ['student-credentials', schoolId, classArmId],
    queryFn: () => apiFetch<Student[]>(`/schools/${schoolId}/students/credentials${queryString}`),
    enabled: Boolean(schoolId),
  })

  if (!activeSchool) return null

  async function handleExport() {
    setError(null)
    setDownloading(true)
    try {
      const result = await apiDownload(
        `/schools/${schoolId}/students/credentials/export${queryString}`,
      )
      saveBlob(result.blob, result.filename)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to export credential slips.')
    } finally {
      setDownloading(false)
    }
  }

  const students = credentialsQuery.data ?? []

  return (
    <div className="flex flex-col gap-lg">
      {heading && (
        <div className="no-print">
          <p className="font-label text-label-sm uppercase text-accent">Student credentials</p>
          <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
            Credential slips
          </h1>
          <p className="mt-xs font-body text-body-md text-on-surface-variant">
            Print or export login slips for active students. The initial password is each
            student&apos;s phone number.
          </p>
        </div>
      )}

      <section className="no-print rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        {error && (
          <div className="mb-md">
            <Alert>{error}</Alert>
          </div>
        )}
        <div className="flex flex-col gap-md sm:flex-row sm:items-end sm:justify-between">
          <div>
            <label htmlFor="credentials-class" className="font-label text-label-md text-on-surface">
              Filter by class arm
            </label>
            <select
              id="credentials-class"
              value={classArmId}
              onChange={(event) => setClassArmId(event.target.value)}
              className="mt-xs h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary sm:w-64"
            >
              <option value="">All class arms</option>
              {(classArmsQuery.data ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.level} {item.arm}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-sm">
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={downloading || students.length === 0}
              className="inline-flex h-11 items-center justify-center rounded-full border border-outline-variant px-lg font-label text-label-md text-primary hover:bg-surface-container-low disabled:opacity-60"
            >
              {downloading ? 'Exporting…' : 'Export Excel'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={students.length === 0}
              className="inline-flex h-11 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover disabled:opacity-60"
            >
              Print slips
            </button>
          </div>
        </div>
      </section>

      {credentialsQuery.isPending ? (
        <div className="grid grid-cols-1 gap-md sm:grid-cols-2" aria-label="Loading credential slips">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="h-44 animate-pulse rounded-2xl bg-surface-container-low" />
          ))}
        </div>
      ) : credentialsQuery.isError ? (
        <Alert>We couldn&apos;t load student credentials. Refresh the page to try again.</Alert>
      ) : students.length === 0 ? (
        <p className="rounded-2xl border border-outline-variant/60 bg-surface-container-low/60 p-lg font-body text-body-sm text-on-surface-variant">
          No active students match this filter. Add students or import them first.
        </p>
      ) : (
        <div className="credential-print-area grid grid-cols-1 gap-md sm:grid-cols-2">
          {students.map((student) => (
            <article
              key={student.id}
              className="credential-slip break-inside-avoid rounded-2xl border border-outline-variant bg-surface p-lg shadow-sm shadow-primary/5"
            >
              <p className="font-label text-label-sm uppercase text-accent">{activeSchool.name}</p>
              <h2 className="mt-xs font-title text-title-lg text-on-surface">{student.name}</h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                {student.classArm.label} · {student.admissionNo}
              </p>
              <dl className="mt-md grid grid-cols-1 gap-xs border-t border-outline-variant/70 pt-md font-body text-body-sm">
                <div className="flex justify-between gap-sm">
                  <dt className="text-on-surface-variant">Admission number</dt>
                  <dd className="font-mono text-mono-sm text-on-surface">{student.admissionNo}</dd>
                </div>
                <div className="flex justify-between gap-sm">
                  <dt className="text-on-surface-variant">School URL</dt>
                  <dd className="font-mono text-mono-sm text-on-surface">{activeSchool.slug}</dd>
                </div>
                <div className="flex justify-between gap-sm">
                  <dt className="text-on-surface-variant">Initial password</dt>
                  <dd className="font-mono text-mono-sm text-on-surface">{student.phone}</dd>
                </div>
              </dl>
              <p className="mt-md font-body text-[11px] leading-4 text-on-surface-variant">
                Log in with your admission number, school URL and phone number. You must choose a
                new password and verify a recovery channel on first login.
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
