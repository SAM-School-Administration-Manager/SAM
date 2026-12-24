import { useDeferredValue, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiDownload, apiFetch, fieldErrorsFrom, saveBlob } from '../../lib/api'
import type {
  ClassArm,
  ImportCommitResult,
  ImportValidationResult,
  Student,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { CredentialsPanel } from './CredentialsPanel'

type Tab = 'roster' | 'import' | 'credentials'

type StudentFormState = {
  name: string
  admissionNo: string
  classArmId: string
  phone: string
  gender: string
  dob: string
  email: string
  guardianName: string
  guardianPhone: string
  guardianEmail: string
}

const EMPTY_STUDENT: StudentFormState = {
  name: '',
  admissionNo: '',
  classArmId: '',
  phone: '',
  gender: '',
  dob: '',
  email: '',
  guardianName: '',
  guardianPhone: '',
  guardianEmail: '',
}

const inputClass =
  'h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary'

export function StudentsPage() {
  const { activeSchool } = useAuth()
  const queryClient = useQueryClient()
  const schoolId = activeSchool?.id ?? ''
  const [tab, setTab] = useState<Tab>('roster')

  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const classArmsQuery = useQuery({
    queryKey: ['class-arms', schoolId],
    queryFn: () => apiFetch<ClassArm[]>(`/schools/${schoolId}/academics/class-arms`),
    enabled: Boolean(schoolId),
  })
  const classArms = classArmsQuery.data ?? []

  const [filterClassArm, setFilterClassArm] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search.trim())

  const studentQuery = useQuery({
    queryKey: ['students', schoolId, filterClassArm, filterStatus, deferredSearch],
    queryFn: () => {
      const params = new URLSearchParams()
      if (filterClassArm) params.set('classArmId', filterClassArm)
      if (filterStatus) params.set('status', filterStatus)
      if (deferredSearch) params.set('search', deferredSearch)
      const qs = params.toString()
      return apiFetch<Student[]>(`/schools/${schoolId}/students${qs ? `?${qs}` : ''}`)
    },
    enabled: Boolean(schoolId),
  })

  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<StudentFormState>(EMPTY_STUDENT)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const [file, setFile] = useState<File | null>(null)
  const [templateBusy, setTemplateBusy] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importDetails, setImportDetails] = useState<string[]>([])
  const [validation, setValidation] = useState<ImportValidationResult | null>(null)
  const [commitResult, setCommitResult] = useState<ImportCommitResult | null>(null)

  if (!activeSchool) return null

  async function refreshStudents() {
    await queryClient.invalidateQueries({ queryKey: ['students', schoolId] })
  }

  function openCreateForm() {
    setEditingId(null)
    setForm({
      ...EMPTY_STUDENT,
      classArmId: filterClassArm || classArms[0]?.id || '',
    })
    setFormErrors({})
    setFormError(null)
    setFormOpen(true)
    setError(null)
    setNotice(null)
  }

  function openEditForm(student: Student) {
    setEditingId(student.id)
    setForm({
      name: student.name,
      admissionNo: student.admissionNo,
      classArmId: student.classArm.id,
      phone: student.phone,
      gender: student.gender ?? '',
      dob: student.dob ?? '',
      email: student.email ?? '',
      guardianName: student.guardianName ?? '',
      guardianPhone: student.guardianPhone ?? '',
      guardianEmail: student.guardianEmail ?? '',
    })
    setFormErrors({})
    setFormError(null)
    setFormOpen(true)
    setError(null)
    setNotice(null)
  }

  function setField<K extends keyof StudentFormState>(key: K, value: StudentFormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleStudentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setFormErrors({})

    const nextErrors: Record<string, string> = {}
    if (form.name.trim().length < 2) nextErrors.name = 'Student name must be at least 2 characters'
    if (!form.admissionNo.trim()) nextErrors.admissionNo = 'Admission number is required'
    if (!form.classArmId) nextErrors.classArmId = 'Choose a class arm'
    if (!form.phone.trim()) nextErrors.phone = 'Phone number is required'
    for (const [key, value] of [
      ['email', form.email],
      ['guardianEmail', form.guardianEmail],
    ] as const) {
      if (value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
        nextErrors[key] = 'Enter a valid email address'
      }
    }
    setFormErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const base = {
      name: form.name.trim(),
      admissionNo: form.admissionNo.trim(),
      classArmId: form.classArmId,
      phone: form.phone.trim(),
      gender: form.gender,
      dob: form.dob,
      email: form.email.trim(),
      guardianName: form.guardianName.trim(),
      guardianPhone: form.guardianPhone.trim(),
      guardianEmail: form.guardianEmail.trim(),
    }

    setBusy(true)
    try {
      if (editingId) {
        await apiFetch(`/schools/${schoolId}/students/${editingId}`, {
          method: 'PATCH',
          body: base,
        })
        setNotice('Student updated.')
      } else {
        await apiFetch(`/schools/${schoolId}/students`, {
          method: 'POST',
          body: {
            name: base.name,
            admissionNo: base.admissionNo,
            classArmId: base.classArmId,
            phone: base.phone,
            ...(base.gender ? { gender: base.gender } : {}),
            ...(base.dob ? { dob: base.dob } : {}),
            ...(base.email ? { email: base.email } : {}),
            ...(base.guardianName ? { guardianName: base.guardianName } : {}),
            ...(base.guardianPhone ? { guardianPhone: base.guardianPhone } : {}),
            ...(base.guardianEmail ? { guardianEmail: base.guardianEmail } : {}),
          },
        })
        setNotice('Student added. Print their credential slip from the Credential slips tab.')
      }
      await refreshStudents()
      setFormOpen(false)
      setEditingId(null)
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = fieldErrorsFrom(caught)
        if (Object.keys(details).length > 0) setFormErrors(details)
        else setFormError(caught.message)
      } else {
        setFormError('Unable to save this student right now.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function toggleStatus(student: Student) {
    const nextStatus = student.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    if (
      nextStatus === 'INACTIVE' &&
      !window.confirm(`Deactivate ${student.name}? They will be signed out and blocked from logging in.`)
    ) {
      return
    }
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      await apiFetch(`/schools/${schoolId}/students/${student.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      })
      await refreshStudents()
      setNotice(nextStatus === 'ACTIVE' ? `${student.name} reactivated.` : `${student.name} deactivated.`)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to update student status.')
    } finally {
      setBusy(false)
    }
  }

  async function resetPassword(student: Student) {
    if (
      !window.confirm(
        `Reset ${student.name}'s password to their phone number (${student.phone})? Their active sessions will be signed out.`,
      )
    ) {
      return
    }
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      await apiFetch(`/schools/${schoolId}/students/${student.id}/reset-password`, {
        method: 'POST',
      })
      await refreshStudents()
      setNotice(`${student.name}'s password was reset to their phone number.`)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to reset password.')
    } finally {
      setBusy(false)
    }
  }

  async function handleTemplateDownload() {
    setImportError(null)
    setTemplateBusy(true)
    try {
      const result = await apiDownload(`/schools/${schoolId}/students/import/template`)
      saveBlob(result.blob, result.filename)
    } catch (caught) {
      setImportError(caught instanceof ApiError ? caught.message : 'Unable to download the template.')
    } finally {
      setTemplateBusy(false)
    }
  }

  async function handleValidate() {
    setImportError(null)
    setImportDetails([])
    setCommitResult(null)
    setValidation(null)
    if (!file) {
      setImportError('Choose an Excel (.xlsx) file first.')
      return
    }
    setImportBusy(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const result = await apiFetch<ImportValidationResult>(
        `/schools/${schoolId}/students/import/validate`,
        { method: 'POST', body: formData },
      )
      setValidation(result)
    } catch (caught) {
      if (caught instanceof ApiError) {
        setImportError(caught.message)
        if (caught.details?.length) setImportDetails(caught.details.map((detail) => detail.message))
      } else {
        setImportError('Unable to validate that file right now.')
      }
    } finally {
      setImportBusy(false)
    }
  }

  async function handleCommit() {
    setImportError(null)
    setImportDetails([])
    if (!file) {
      setImportError('Choose an Excel (.xlsx) file first.')
      return
    }
    setImportBusy(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const result = await apiFetch<ImportCommitResult>(
        `/schools/${schoolId}/students/import/commit`,
        { method: 'POST', body: formData },
      )
      setCommitResult(result)
      setValidation(null)
      setFile(null)
      await refreshStudents()
      setNotice(`${result.created} students imported.`)
    } catch (caught) {
      if (caught instanceof ApiError) {
        setImportError(caught.message)
        if (caught.details?.length) {
          setImportDetails(caught.details.map((detail) => `${detail.path}: ${detail.message}`))
        }
      } else {
        setImportError('Unable to import that file right now.')
      }
    } finally {
      setImportBusy(false)
    }
  }

  const students = studentQuery.data ?? []
  const loading = studentQuery.isPending

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
      <div className="flex flex-col justify-between gap-md sm:flex-row sm:items-end">
        <div>
          <p className="font-label text-label-sm uppercase text-accent">Students</p>
          <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
            Student records
          </h1>
          <p className="mt-xs font-body text-body-md text-on-surface-variant">
            Add or import students, manage their records and print credential slips.
          </p>
        </div>
        <Link
          to="/admin/students/credentials"
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-primary/80 bg-surface px-lg font-label text-label-md text-primary hover:bg-primary hover:text-on-primary"
        >
          Open credential slips
        </Link>
      </div>

      <div className="flex flex-wrap gap-xs border-b border-outline-variant/70 pb-xs" role="tablist" aria-label="Students sections">
        {(
          [
            ['roster', 'Roster'],
            ['import', 'Import'],
            ['credentials', 'Credentials'],
          ] as Array<[Tab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              setTab(key)
              setError(null)
              setNotice(null)
            }}
            className={`h-10 rounded-full px-md font-label text-label-md transition-colors ${
              tab === key
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:bg-surface-container-low'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {tab === 'roster' && (
        <>
          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <div className="flex flex-wrap items-end gap-md">
              <div className="min-w-[180px] flex-1">
                <label htmlFor="student-search" className="font-label text-label-sm text-on-surface-variant">
                  Search
                </label>
                <input
                  id="student-search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Name, admission number or phone"
                  className={`mt-xs ${inputClass}`}
                />
              </div>
              <div>
                <label htmlFor="student-class-filter" className="font-label text-label-sm text-on-surface-variant">
                  Class arm
                </label>
                <select
                  id="student-class-filter"
                  value={filterClassArm}
                  onChange={(event) => setFilterClassArm(event.target.value)}
                  className={`mt-xs sm:w-48 ${inputClass}`}
                >
                  <option value="">All class arms</option>
                  {classArms.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.level} {item.arm}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="student-status-filter" className="font-label text-label-sm text-on-surface-variant">
                  Status
                </label>
                <select
                  id="student-status-filter"
                  value={filterStatus}
                  onChange={(event) => setFilterStatus(event.target.value)}
                  className={`mt-xs sm:w-40 ${inputClass}`}
                >
                  <option value="">All</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
              <button
                type="button"
                onClick={openCreateForm}
                disabled={classArms.length === 0}
                title={classArms.length === 0 ? 'Add a class arm under Academics first' : undefined}
                className="ml-auto inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                Add student
              </button>
            </div>
            {classArms.length === 0 && !classArmsQuery.isPending && (
              <p className="mt-md font-body text-body-sm text-on-surface-variant">
                Add a class arm under{' '}
                <Link to="/admin/academics" className="font-label text-primary underline-offset-4 hover:underline">
                  Academics
                </Link>{' '}
                before adding students.
              </p>
            )}
          </section>

          {formOpen && (
            <section className="rounded-2xl border border-secondary/40 bg-surface p-lg shadow-sm shadow-primary/5">
              <div className="flex items-start justify-between gap-md">
                <div>
                  <h2 className="font-title text-title-lg text-on-surface">
                    {editingId ? 'Edit student' : 'Add student'}
                  </h2>
                  <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                    {editingId
                      ? 'Leave optional fields blank to clear them.'
                      : 'The student phone number becomes their initial password.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="font-label text-label-md text-on-surface-variant hover:underline"
                >
                  Close
                </button>
              </div>

              <form onSubmit={handleStudentSubmit} noValidate className="mt-lg flex flex-col gap-md">
                {formError && <Alert>{formError}</Alert>}
                <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
                  <div>
                    <label htmlFor="student-name" className="font-label text-label-md text-on-surface">
                      Full name
                    </label>
                    <input
                      id="student-name"
                      value={form.name}
                      onChange={(event) => setField('name', event.target.value)}
                      className={`mt-xs ${inputClass}`}
                    />
                    {formErrors.name && (
                      <p className="mt-xs font-body text-body-sm text-error">{formErrors.name}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="student-admission" className="font-label text-label-md text-on-surface">
                      Admission number
                    </label>
                    <input
                      id="student-admission"
                      value={form.admissionNo}
                      onChange={(event) => setField('admissionNo', event.target.value)}
                      placeholder="ADM/2026/001"
                      className={`mt-xs ${inputClass}`}
                    />
                    {formErrors.admissionNo && (
                      <p className="mt-xs font-body text-body-sm text-error">{formErrors.admissionNo}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="student-class" className="font-label text-label-md text-on-surface">
                      Class arm
                    </label>
                    <select
                      id="student-class"
                      value={form.classArmId}
                      onChange={(event) => setField('classArmId', event.target.value)}
                      className={`mt-xs ${inputClass}`}
                    >
                      <option value="">Choose a class arm</option>
                      {classArms.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.level} {item.arm}
                        </option>
                      ))}
                    </select>
                    {formErrors.classArmId && (
                      <p className="mt-xs font-body text-body-sm text-error">{formErrors.classArmId}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="student-phone" className="font-label text-label-md text-on-surface">
                      Phone number
                    </label>
                    <input
                      id="student-phone"
                      type="tel"
                      value={form.phone}
                      onChange={(event) => setField('phone', event.target.value)}
                      placeholder="08031234567"
                      className={`mt-xs ${inputClass}`}
                    />
                    {formErrors.phone && (
                      <p className="mt-xs font-body text-body-sm text-error">{formErrors.phone}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="student-email" className="font-label text-label-md text-on-surface">
                      Email (optional)
                    </label>
                    <input
                      id="student-email"
                      type="email"
                      value={form.email}
                      onChange={(event) => setField('email', event.target.value)}
                      className={`mt-xs ${inputClass}`}
                    />
                    {formErrors.email && (
                      <p className="mt-xs font-body text-body-sm text-error">{formErrors.email}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="student-gender" className="font-label text-label-md text-on-surface">
                      Gender (optional)
                    </label>
                    <select
                      id="student-gender"
                      value={form.gender}
                      onChange={(event) => setField('gender', event.target.value)}
                      className={`mt-xs ${inputClass}`}
                    >
                      <option value="">Not specified</option>
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="student-dob" className="font-label text-label-md text-on-surface">
                      Date of birth (optional)
                    </label>
                    <input
                      id="student-dob"
                      type="date"
                      value={form.dob}
                      onChange={(event) => setField('dob', event.target.value)}
                      className={`mt-xs ${inputClass}`}
                    />
                  </div>
                  <div>
                    <label htmlFor="student-guardian-name" className="font-label text-label-md text-on-surface">
                      Guardian name (optional)
                    </label>
                    <input
                      id="student-guardian-name"
                      value={form.guardianName}
                      onChange={(event) => setField('guardianName', event.target.value)}
                      className={`mt-xs ${inputClass}`}
                    />
                  </div>
                  <div>
                    <label htmlFor="student-guardian-phone" className="font-label text-label-md text-on-surface">
                      Guardian phone (optional)
                    </label>
                    <input
                      id="student-guardian-phone"
                      type="tel"
                      value={form.guardianPhone}
                      onChange={(event) => setField('guardianPhone', event.target.value)}
                      className={`mt-xs ${inputClass}`}
                    />
                  </div>
                  <div>
                    <label htmlFor="student-guardian-email" className="font-label text-label-md text-on-surface">
                      Guardian email (optional)
                    </label>
                    <input
                      id="student-guardian-email"
                      type="email"
                      value={form.guardianEmail}
                      onChange={(event) => setField('guardianEmail', event.target.value)}
                      className={`mt-xs ${inputClass}`}
                    />
                    {formErrors.guardianEmail && (
                      <p className="mt-xs font-body text-body-sm text-error">{formErrors.guardianEmail}</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-sm">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="inline-flex h-11 items-center justify-center rounded-full border border-outline-variant px-lg font-label text-label-md text-on-surface-variant hover:bg-surface-container-low"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex h-11 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover disabled:opacity-60"
                  >
                    {busy ? 'Saving…' : editingId ? 'Save changes' : 'Add student'}
                  </button>
                </div>
              </form>
            </section>
          )}

          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            {loading ? (
              <div className="flex flex-col gap-sm" aria-label="Loading students">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="h-20 animate-pulse rounded-xl bg-surface-container-low" />
                ))}
              </div>
            ) : studentQuery.isError ? (
              <Alert>We couldn&apos;t load students. Refresh the page to try again.</Alert>
            ) : students.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-variant">
                No students match these filters yet.
              </p>
            ) : (
              <ul className="flex flex-col gap-sm">
                {students.map((student) => (
                  <li
                    key={student.id}
                    className="rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-md">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-sm">
                          <p className="font-label text-label-md text-on-surface">{student.name}</p>
                          <span
                            className={`rounded-full px-sm py-[2px] font-label text-[11px] uppercase ${
                              student.status === 'ACTIVE'
                                ? 'bg-success/10 text-success'
                                : 'bg-surface-container-high text-on-surface-variant'
                            }`}
                          >
                            {student.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                          </span>
                          {student.mustChangePassword && (
                            <span className="rounded-full bg-secondary/15 px-sm py-[2px] font-label text-[11px] uppercase text-on-secondary">
                              First login pending
                            </span>
                          )}
                        </div>
                        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                          {student.classArm.label} · {student.admissionNo} · {student.phone}
                        </p>
                        {student.guardianName && (
                          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                            Guardian: {student.guardianName}
                            {student.guardianPhone ? ` · ${student.guardianPhone}` : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-md">
                        <button
                          type="button"
                          onClick={() => openEditForm(student)}
                          className="font-label text-label-sm text-primary hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void resetPassword(student)}
                          disabled={busy}
                          className="font-label text-label-sm text-primary hover:underline disabled:opacity-60"
                        >
                          Reset password
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleStatus(student)}
                          disabled={busy}
                          className={`font-label text-label-sm hover:underline disabled:opacity-60 ${
                            student.status === 'ACTIVE' ? 'text-error' : 'text-success'
                          }`}
                        >
                          {student.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {tab === 'import' && (
        <div className="flex flex-col gap-lg">
          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <h2 className="font-title text-title-lg text-on-surface">Import students from Excel</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Use the template columns. Classes must already exist under Academics. Import at most
              1000 students at a time.
            </p>
            {importError && (
              <div className="mt-md">
                <Alert>
                  <p>{importError}</p>
                  {importDetails.length > 0 && (
                    <ul className="mt-xs list-disc pl-lg">
                      {importDetails.slice(0, 12).map((detail) => (
                        <li key={detail}>{detail}</li>
                      ))}
                      {importDetails.length > 12 && <li>…and {importDetails.length - 12} more</li>}
                    </ul>
                  )}
                </Alert>
              </div>
            )}
            {commitResult && (
              <div className="mt-md">
                <Alert tone="success">
                  Imported {commitResult.created} students from {commitResult.job.fileName}. The
                  import job is marked {commitResult.job.status}.
                </Alert>
              </div>
            )}

            <div className="mt-lg flex flex-wrap items-center gap-sm">
              <button
                type="button"
                onClick={() => void handleTemplateDownload()}
                disabled={templateBusy}
                className="inline-flex h-11 items-center justify-center rounded-full border border-outline-variant px-lg font-label text-label-md text-primary hover:bg-surface-container-low disabled:opacity-60"
              >
                {templateBusy ? 'Downloading…' : 'Download template'}
              </button>
            </div>

            <div className="mt-md flex flex-col gap-md rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md">
              <div>
                <label htmlFor="import-file" className="font-label text-label-md text-on-surface">
                  Excel workbook (.xlsx)
                </label>
                <input
                  id="import-file"
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={(event) => {
                    const nextFile = event.target.files?.[0] ?? null
                    setFile(nextFile)
                    setValidation(null)
                    setCommitResult(null)
                    setImportError(null)
                    setImportDetails([])
                  }}
                  className="mt-xs block w-full cursor-pointer rounded-xl border border-outline-variant bg-surface font-body text-body-sm text-on-surface-variant file:mr-md file:h-11 file:cursor-pointer file:border-0 file:bg-surface-container-high file:px-md file:font-label file:text-label-md file:text-primary"
                />
                {file && (
                  <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                    Selected: {file.name} ({Math.ceil(file.size / 1024)} KB)
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-sm">
                <button
                  type="button"
                  onClick={() => void handleValidate()}
                  disabled={importBusy || !file}
                  className="inline-flex h-11 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover disabled:opacity-60"
                >
                  {importBusy ? 'Working…' : 'Validate file'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCommit()}
                  disabled={importBusy || !file}
                  className="inline-flex h-11 items-center justify-center rounded-full border border-primary/70 px-lg font-label text-label-md text-primary hover:bg-primary hover:text-on-primary disabled:opacity-60"
                >
                  Import valid rows
                </button>
              </div>
            </div>
          </section>

          {validation && (
            <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
              <div className="flex flex-wrap items-center justify-between gap-md">
                <div>
                  <h2 className="font-title text-title-lg text-on-surface">Validation results</h2>
                  <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                    {validation.fileName} · {validation.summary.totalRows} rows
                  </p>
                </div>
                <div className="flex flex-wrap gap-xs">
                  <span className="rounded-full bg-success/10 px-md py-xs font-label text-label-sm text-success">
                    {validation.summary.validRows} valid
                  </span>
                  <span className="rounded-full bg-error/10 px-md py-xs font-label text-label-sm text-error">
                    {validation.summary.invalidRows} invalid
                  </span>
                </div>
              </div>

              {validation.summary.invalidRows > 0 && (
                <p className="mt-md font-body text-body-sm text-on-surface-variant">
                  Fix the errors below and upload the file again. Nothing is imported while the file
                  has invalid rows.
                </p>
              )}

              <div className="mt-lg overflow-x-auto">
                <table className="w-full text-left font-body text-body-sm">
                  <thead>
                    <tr className="border-b border-outline-variant font-label text-label-sm uppercase text-on-surface-variant">
                      <th className="py-sm pr-md">Row</th>
                      <th className="py-sm pr-md">Admission</th>
                      <th className="py-sm pr-md">Name</th>
                      <th className="py-sm pr-md">Class</th>
                      <th className="py-sm pr-md">Phone</th>
                      <th className="py-sm">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validation.rows.slice(0, 100).map((row) => (
                      <tr key={row.rowNumber} className="border-b border-outline-variant/50 align-top">
                        <td className="py-sm pr-md text-on-surface-variant">{row.rowNumber}</td>
                        <td className="py-sm pr-md font-mono text-mono-sm text-on-surface">{row.admissionNo}</td>
                        <td className="py-sm pr-md text-on-surface">{row.name}</td>
                        <td className="py-sm pr-md text-on-surface">{row.className}</td>
                        <td className="py-sm pr-md font-mono text-mono-sm text-on-surface">{row.phone}</td>
                        <td className="py-sm">
                          {row.errors.length === 0 ? (
                            <span className="text-success">Ready</span>
                          ) : (
                            <ul className="list-disc pl-md text-error">
                              {row.errors.map((message) => (
                                <li key={message}>{message}</li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {validation.rows.length > 100 && (
                  <p className="mt-sm font-body text-body-sm text-on-surface-variant">
                    Showing the first 100 of {validation.rows.length} rows.
                  </p>
                )}
              </div>
            </section>
          )}

          {commitResult && (
            <section className="rounded-2xl border border-success/30 bg-surface p-lg shadow-sm shadow-primary/5">
              <div className="flex flex-wrap items-center justify-between gap-md">
                <div>
                  <h2 className="font-title text-title-lg text-on-surface">Imported students</h2>
                  <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                    Initial password is each student&apos;s phone number.
                  </p>
                </div>
                <Link
                  to="/admin/students/credentials"
                  className="inline-flex h-10 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover"
                >
                  Print credential slips
                </Link>
              </div>
              <div className="mt-md overflow-x-auto">
                <table className="w-full text-left font-body text-body-sm">
                  <thead>
                    <tr className="border-b border-outline-variant font-label text-label-sm uppercase text-on-surface-variant">
                      <th className="py-sm pr-md">Admission</th>
                      <th className="py-sm pr-md">Name</th>
                      <th className="py-sm pr-md">Class</th>
                      <th className="py-sm">Initial password</th>
                    </tr>
                  </thead>
                  <tbody>
                    {commitResult.students.slice(0, 100).map((student) => (
                      <tr key={student.admissionNo} className="border-b border-outline-variant/50">
                        <td className="py-sm pr-md font-mono text-mono-sm text-on-surface">{student.admissionNo}</td>
                        <td className="py-sm pr-md text-on-surface">{student.name}</td>
                        <td className="py-sm pr-md text-on-surface">{student.className}</td>
                        <td className="py-sm font-mono text-mono-sm text-on-surface">{student.phone}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {commitResult.students.length > 100 && (
                  <p className="mt-sm font-body text-body-sm text-on-surface-variant">
                    Showing the first 100 of {commitResult.students.length} students.
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {tab === 'credentials' && <CredentialsPanel heading={false} />}
    </div>
  )
}
