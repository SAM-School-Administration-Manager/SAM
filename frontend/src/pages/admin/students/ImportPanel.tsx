import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import {
  ApiError,
  apiFetch,
  apiFetchBlob,
  apiUpload,
  errorDetails,
  saveBlob,
} from '../../../lib/api'
import type {
  AcademicSession,
  CredentialRow,
  ImportValidation,
  PasswordRecipeField,
} from '../../../lib/types'
import { CredentialSlips } from './CredentialSlips'
import { PasswordRecipePicker } from './PasswordRecipePicker'
import {
  formatDateOnly,
  primaryButtonClass,
  secondaryButtonClass,
} from './styles'

function errorDetailsOf(error: unknown): string[] {
  if (error instanceof ApiError) {
    const details = errorDetails(error)
    if (details.length) return details.map((detail) => `${detail.path}: ${detail.message}`)
  }
  return []
}

export function ImportPanel({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const base = `/schools/${schoolId}/students`

  const [passwordFields, setPasswordFields] = useState<PasswordRecipeField[]>([
    'admissionNo',
    'fullName',
  ])
  const [file, setFile] = useState<File | null>(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const [validation, setValidation] = useState<ImportValidation | null>(null)
  const [validatedFileName, setValidatedFileName] = useState<string | null>(null)

  const [downloading, setDownloading] = useState(false)
  const [validating, setValidating] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorDetails, setErrorDetails] = useState<string[]>([])
  const [notice, setNotice] = useState<string | null>(null)

  const [credentials, setCredentials] = useState<{
    title: string
    jobId: string
    rows: CredentialRow[]
  } | null>(null)
  const [sessionId, setSessionId] = useState('')

  const sessionsQuery = useQuery({
    queryKey: ['academic', 'sessions', schoolId],
    queryFn: () =>
      apiFetch<{ sessions: AcademicSession[] }>(`/schools/${schoolId}/academic/sessions`),
  })
  const sessions = sessionsQuery.data?.sessions ?? []
  const effectiveSessionId = sessionId || sessions[0]?.id || ''

  function resetMessages() {
    setError(null)
    setErrorDetails([])
    setNotice(null)
  }

  function handleFieldsChange(next: PasswordRecipeField[]) {
    setPasswordFields(next)
    setValidation(null)
    setValidatedFileName(null)
  }

  function handleFileChange(next: File | null) {
    setFile(next)
    setValidation(null)
    setValidatedFileName(null)
    resetMessages()
  }

  async function downloadTemplate() {
    resetMessages()
    setDownloading(true)
    try {
      const download = await apiFetchBlob(`${base}/import/template`)
      saveBlob(download, 'student-import-template.xlsx')
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Could not download the template. Try again.')
      }
    } finally {
      setDownloading(false)
    }
  }

  async function handleValidate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    resetMessages()
    if (passwordFields.length === 0) {
      setError('Choose at least one field for the initial password recipe.')
      return
    }
    if (!effectiveSessionId) {
      setError('Choose the session the students should be enrolled into.')
      return
    }
    if (!file) {
      setError('Choose the completed Excel file to validate.')
      return
    }

    setValidating(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('sessionId', effectiveSessionId)
      formData.append('passwordFields', JSON.stringify(passwordFields))
      const result = await apiUpload<ImportValidation>(`${base}/import/validate`, formData)
      setValidation(result)
      setValidatedFileName(file.name)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        setErrorDetails(errorDetailsOf(err))
      } else {
        setError('Could not validate the file. Try again.')
      }
    } finally {
      setValidating(false)
    }
  }

  async function handleCommit() {
    if (!validation || !validatedFileName) return
    resetMessages()
    setCommitting(true)
    try {
      const result = await apiFetch<{ jobId: string; importedCount: number }>(
        `${base}/import/commit`,
        {
          method: 'POST',
          body: {
            sessionId: effectiveSessionId,
            fileName: validatedFileName,
            passwordFields,
            rows: validation.rows.map((row) => ({
              rowNumber: row.rowNumber,
              admissionNo: row.admissionNo,
              fullName: row.fullName,
              className: row.className,
              email: row.email ?? '',
              phone: row.phone ?? '',
              gender: row.gender ?? '',
              dateOfBirth: row.dateOfBirth ?? '',
              guardianName: row.guardianName ?? '',
              guardianPhone: row.guardianPhone ?? '',
            })),
          },
        },
      )

      await queryClient.invalidateQueries({ queryKey: ['students', schoolId] })

      const credentialResult = await apiFetch<{ credentials: CredentialRow[] }>(
        `${base}/credentials?jobId=${encodeURIComponent(result.jobId)}`,
      )
      setCredentials({
        title: `Imported student credentials — ${validatedFileName}`,
        jobId: result.jobId,
        rows: credentialResult.credentials,
      })
      setNotice(
        `Imported ${result.importedCount} ${result.importedCount === 1 ? 'student' : 'students'} from ${validatedFileName}. Print or export their credential slips below.`,
      )
      setValidation(null)
      setValidatedFileName(null)
      setFile(null)
      setFileInputKey((current) => current + 1)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        setErrorDetails(errorDetailsOf(err))
      } else {
        setError('Could not import the students. Try again.')
      }
    } finally {
      setCommitting(false)
    }
  }

  const canCommit =
    validation !== null &&
    validation.summary.invalid === 0 &&
    validation.summary.valid > 0 &&
    !committing

  return (
    <div className="flex flex-col gap-lg">
      {error && (
        <Alert>
          <p>{error}</p>
          {errorDetails.length > 0 && (
            <ul className="mt-xs list-disc pl-md">
              {errorDetails.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </Alert>
      )}
      {notice && <Alert tone="success">{notice}</Alert>}

      {credentials && (
        <CredentialSlips
          schoolId={schoolId}
          credentials={credentials.rows}
          jobId={credentials.jobId}
          title={credentials.title}
          onClose={() => setCredentials(null)}
        />
      )}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-start justify-between gap-md">
          <div>
            <p className="font-label text-label-sm uppercase text-accent">Step 1</p>
            <h2 className="mt-xs font-title text-title-lg text-on-surface">
              Download the Excel template
            </h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Columns: Admission No, Full Name, Class, Email, Phone, Gender, Date of Birth,
              Guardian Name, Guardian Phone. Uploads are enrolled into one selected session; an
              existing student can be added to another session without duplicating their identity.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void downloadTemplate()}
            disabled={downloading}
            className={secondaryButtonClass}
          >
            {downloading ? 'Downloading…' : 'Download template'}
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <p className="font-label text-label-sm uppercase text-accent">Step 2</p>
        <h2 className="mt-xs font-title text-title-lg text-on-surface">
          Validate the student file
        </h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Choose the fields that compose each student&apos;s initial password, then upload the
          completed workbook. Nothing is saved until you commit.
        </p>

        <label className="mt-lg flex max-w-md flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">Import session</span>
          <select
            value={effectiveSessionId}
            onChange={(event) => {
              setSessionId(event.target.value)
              setValidation(null)
              setValidatedFileName(null)
            }}
            className="h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {sessions.length === 0 && <option value="">No sessions yet</option>}
            {sessions.map((session) => (
              <option key={session.id} value={session.id}>
                {session.name} ({session.type === 'LESSON' ? 'Lesson' : 'Main'})
              </option>
            ))}
          </select>
          <span className="font-body text-body-sm text-on-surface-variant">
            Every imported row is enrolled into this session. Classes must exist in this session.
          </span>
        </label>

        <div className="mt-lg">
          <PasswordRecipePicker
            idPrefix="import-recipe"
            value={passwordFields}
            onChange={handleFieldsChange}
          />
        </div>

        <form onSubmit={handleValidate} noValidate className="mt-lg flex flex-col gap-md">
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">Completed Excel file</span>
            <input
              key={fileInputKey}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
              className="block w-full cursor-pointer rounded-xl border border-outline-variant bg-surface font-body text-body-sm text-on-surface file:mr-md file:cursor-pointer file:border-0 file:border-r file:border-outline-variant file:bg-surface-container-low file:px-md file:py-sm file:font-label file:text-label-md file:text-primary"
            />
            <span className="font-body text-body-sm text-on-surface-variant">
              .xlsx only, up to 5 MB and 2,000 student rows.
            </span>
          </label>

          <div>
            <button
              type="submit"
              disabled={validating || !file}
              className={primaryButtonClass}
            >
              {validating ? 'Validating…' : 'Validate file'}
            </button>
          </div>
        </form>
      </section>

      {validation && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <div className="flex flex-wrap items-start justify-between gap-md">
            <div>
              <p className="font-label text-label-sm uppercase text-accent">Step 3</p>
              <h2 className="mt-xs font-title text-title-lg text-on-surface">
                Review & commit
              </h2>
              <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                {validatedFileName} — check the results before importing.
              </p>
            </div>
            <div className="flex flex-wrap gap-sm">
              <span className="rounded-full bg-surface-container-low px-md py-xs font-label text-label-sm text-on-surface">
                {validation.summary.total} total
              </span>
              <span className="rounded-full bg-success/10 px-md py-xs font-label text-label-sm text-success">
                {validation.summary.valid} valid
              </span>
              <span
                className={`rounded-full px-md py-xs font-label text-label-sm ${
                  validation.summary.invalid > 0
                    ? 'bg-error/10 text-error'
                    : 'bg-surface-container-low text-on-surface-variant'
                }`}
              >
                {validation.summary.invalid} invalid
              </span>
            </div>
          </div>

          <ul className="mt-lg flex flex-col gap-sm">
            {validation.rows.map((row) => (
              <li
                key={`${row.rowNumber}-${row.admissionNo}`}
                className={`rounded-xl border p-md ${
                  row.valid
                    ? 'border-success/30 bg-success/5'
                    : 'border-error/30 bg-error/5'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-sm">
                  <div className="flex flex-wrap items-center gap-sm">
                    <span className="font-mono text-mono-sm text-on-surface-variant">
                      Row {row.rowNumber}
                    </span>
                    <span className="font-label text-label-md text-on-surface">
                      {row.fullName || 'Unnamed student'}
                    </span>
                    <span className="rounded-full bg-surface-container px-sm py-[2px] font-mono text-mono-sm text-on-surface-variant">
                      {row.admissionNo || 'No admission no'}
                    </span>
                    <span className="font-body text-body-sm text-on-surface-variant">
                      {row.classLabel ?? row.className ?? 'No class'}
                    </span>
                    {row.email && (
                      <span className="font-body text-body-sm text-on-surface-variant">
                        {row.email}
                      </span>
                    )}
                    {row.dateOfBirth && (
                      <span className="font-body text-body-sm text-on-surface-variant">
                        DOB {formatDateOnly(row.dateOfBirth)}
                      </span>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-sm py-[2px] font-label text-label-sm ${
                      row.valid ? 'bg-success/10 text-success' : 'bg-error/10 text-error'
                    }`}
                  >
                    {row.valid ? 'Valid' : 'Fix needed'}
                  </span>
                </div>
                {row.errors.length > 0 && (
                  <ul className="mt-sm list-disc pl-lg font-body text-body-sm text-error">
                    {row.errors.map((issue, index) => (
                      <li key={`${issue.field}-${index}`}>
                        <span className="font-mono text-mono-sm">{issue.field}</span>:{' '}
                        {issue.message}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-lg flex flex-wrap items-center gap-md border-t border-outline-variant/70 pt-lg">
            <button
              type="button"
              onClick={() => void handleCommit()}
              disabled={!canCommit}
              className={primaryButtonClass}
            >
              {committing
                ? 'Importing…'
                : `Import ${validation.summary.valid} ${validation.summary.valid === 1 ? 'student' : 'students'}`}
            </button>
            {validation.summary.invalid > 0 && (
              <p className="font-body text-body-sm text-error">
                Fix the invalid rows in your workbook and validate again before importing.
              </p>
            )}
            {validation.summary.valid === 0 && validation.summary.invalid === 0 && (
              <p className="font-body text-body-sm text-on-surface-variant">
                The workbook has no student rows.
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
