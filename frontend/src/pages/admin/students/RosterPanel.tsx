import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../../components/ui/Alert'
import {
  ApiError,
  apiFetch,
  errorDetails as apiErrorDetails,
  fieldErrorsFrom,
} from '../../../lib/api'
import type {
  AcademicSession,
  ClassArm,
  CredentialRow,
  PasswordRecipeField,
  Student,
} from '../../../lib/types'
import { CredentialSlips } from './CredentialSlips'
import { PasswordRecipePicker } from './PasswordRecipePicker'
import {
  formatDateOnly,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from './styles'

type StudentFormState = {
  admissionNo: string
  fullName: string
  classArmId: string
  email: string
  phone: string
  gender: string
  dateOfBirth: string
  guardianName: string
  guardianPhone: string
}

const EMPTY_FORM: StudentFormState = {
  admissionNo: '',
  fullName: '',
  classArmId: '',
  email: '',
  phone: '',
  gender: '',
  dateOfBirth: '',
  guardianName: '',
  guardianPhone: '',
}

function classLabelOf(classArm: ClassArm): string {
  const label = classArm.arm ? `${classArm.level} ${classArm.arm}` : classArm.level
  return classArm.session?.name ? `${classArm.session.name} · ${label}` : label
}

function formFromStudent(student: Student): StudentFormState {
  return {
    admissionNo: student.admissionNo,
    fullName: student.fullName,
    classArmId: student.classArmId ?? '',
    email: student.email ?? '',
    phone: student.phone ?? '',
    gender: student.gender ?? '',
    dateOfBirth: student.dateOfBirth ?? '',
    guardianName: student.guardianName ?? '',
    guardianPhone: student.guardianPhone ?? '',
  }
}

function StudentFields({
  idPrefix,
  form,
  errors,
  classes,
  onChange,
  mode = 'create',
}: {
  idPrefix: string
  form: StudentFormState
  errors: Record<string, string>
  classes: ClassArm[]
  onChange: (next: StudentFormState) => void
  mode?: 'create' | 'edit'
}) {
  const field = (key: keyof StudentFormState) => ({
    id: `${idPrefix}-${key}`,
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      onChange({ ...form, [key]: event.target.value }),
  })

  const fieldClass = (key: keyof StudentFormState) =>
    `${inputClass} ${errors[key] ? 'border-error' : ''}`

  return (
    <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
      <label className="flex flex-col gap-xs">
        <span className="font-label text-label-md text-on-surface">Admission number</span>
        <input {...field('admissionNo')} placeholder="ADM001" className={fieldClass('admissionNo')} />
        {errors.admissionNo && (
          <span className="font-body text-body-sm text-error">{errors.admissionNo}</span>
        )}
      </label>
      <label className="flex flex-col gap-xs">
        <span className="font-label text-label-md text-on-surface">Full name</span>
        <input {...field('fullName')} placeholder="Ada Obi" className={fieldClass('fullName')} />
        {errors.fullName && (
          <span className="font-body text-body-sm text-error">{errors.fullName}</span>
        )}
      </label>
      <label className="flex flex-col gap-xs">
        <span className="font-label text-label-md text-on-surface">Email</span>
        <input
          {...field('email')}
          type="email"
          placeholder="student@example.com"
          className={fieldClass('email')}
        />
        {errors.email && <span className="font-body text-body-sm text-error">{errors.email}</span>}
      </label>
      {mode === 'create' && (
        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">Class arm (session enrollment)</span>
          <select {...field('classArmId')} className={fieldClass('classArmId')}>
            <option value="">Select class arm</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {classLabelOf(item)}
              </option>
            ))}
          </select>
          {errors.classArmId && (
            <span className="font-body text-body-sm text-error">{errors.classArmId}</span>
          )}
        </label>
      )}
      <label className="flex flex-col gap-xs">
        <span className="font-label text-label-md text-on-surface">Phone number</span>
        <input
          {...field('phone')}
          type="tel"
          placeholder="08012345678"
          className={fieldClass('phone')}
        />
        {errors.phone && <span className="font-body text-body-sm text-error">{errors.phone}</span>}
      </label>
      <label className="flex flex-col gap-xs">
        <span className="font-label text-label-md text-on-surface">Gender</span>
        <input {...field('gender')} placeholder="Female" className={fieldClass('gender')} />
        {errors.gender && (
          <span className="font-body text-body-sm text-error">{errors.gender}</span>
        )}
      </label>
      <label className="flex flex-col gap-xs">
        <span className="font-label text-label-md text-on-surface">Date of birth</span>
        <input
          {...field('dateOfBirth')}
          type="date"
          className={fieldClass('dateOfBirth')}
        />
        {errors.dateOfBirth && (
          <span className="font-body text-body-sm text-error">{errors.dateOfBirth}</span>
        )}
      </label>
      <label className="flex flex-col gap-xs">
        <span className="font-label text-label-md text-on-surface">Guardian name</span>
        <input
          {...field('guardianName')}
          placeholder="Mr Obi"
          className={fieldClass('guardianName')}
        />
        {errors.guardianName && (
          <span className="font-body text-body-sm text-error">{errors.guardianName}</span>
        )}
      </label>
      <label className="flex flex-col gap-xs">
        <span className="font-label text-label-md text-on-surface">Guardian phone</span>
        <input
          {...field('guardianPhone')}
          type="tel"
          placeholder="08087654321"
          className={fieldClass('guardianPhone')}
        />
        {errors.guardianPhone && (
          <span className="font-body text-body-sm text-error">{errors.guardianPhone}</span>
        )}
      </label>
    </div>
  )
}

export function RosterPanel({ schoolId, classes }: { schoolId: string; classes: ClassArm[] }) {
  const queryClient = useQueryClient()
  const base = `/schools/${schoolId}/students`

  const [searchDraft, setSearchDraft] = useState('')
  const [search, setSearch] = useState('')
  const [classFilter, setClassFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const [showCreate, setShowCreate] = useState(false)
  const [createForm, setCreateForm] = useState<StudentFormState>(EMPTY_FORM)
  const [passwordFields, setPasswordFields] = useState<PasswordRecipeField[]>([
    'admissionNo',
    'fullName',
  ])
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({})
  const [creating, setCreating] = useState(false)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<StudentFormState>(EMPTY_FORM)
  const [editErrors, setEditErrors] = useState<Record<string, string>>({})
  const [savingEdit, setSavingEdit] = useState(false)

  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [errorDetails, setErrorDetails] = useState<string[]>([])

  const [slips, setSlips] = useState<{
    title: string
    jobId?: string
    credentials: CredentialRow[]
  } | null>(null)
  const [loadingSlips, setLoadingSlips] = useState<string | null>(null)
  const [enrollingFor, setEnrollingFor] = useState<string | null>(null)
  const [enrollSessionId, setEnrollSessionId] = useState('')
  const [enrollClassArmId, setEnrollClassArmId] = useState('')
  const [enrollBusy, setEnrollBusy] = useState(false)

  const sessionsQuery = useQuery({
    queryKey: ['academic', 'sessions', schoolId],
    queryFn: () =>
      apiFetch<{ sessions: AcademicSession[] }>(`/schools/${schoolId}/academic/sessions`),
  })
  const sessions = sessionsQuery.data?.sessions ?? []

  const params = new URLSearchParams()
  if (search) params.set('search', search)
  if (classFilter) params.set('classArmId', classFilter)
  if (statusFilter) params.set('status', statusFilter)
  const queryString = params.toString()

  const studentsQuery = useQuery({
    queryKey: ['students', schoolId, search, classFilter, statusFilter],
    queryFn: () => apiFetch<{ students: Student[] }>(`${base}${queryString ? `?${queryString}` : ''}`),
  })

  const students = studentsQuery.data?.students ?? []

  function resetMessages() {
    setError(null)
    setNotice(null)
    setErrorDetails([])
  }

  function handleApiError(err: unknown, fallback: string, setFields?: (value: Record<string, string>) => void) {
    if (err instanceof ApiError) {
      const details = fieldErrorsFrom(err)
      if (setFields && Object.keys(details).length > 0) {
        setFields(details)
      } else {
        setError(err.message)
      }
      const detailList = apiErrorDetails(err)
      if (detailList.length) {
        setErrorDetails(detailList.map((detail) => `${detail.path}: ${detail.message}`))
      }
    } else {
      setError(fallback)
    }
  }

  async function invalidateStudents() {
    await queryClient.invalidateQueries({ queryKey: ['students', schoolId] })
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSearch(searchDraft.trim())
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    resetMessages()
    if (passwordFields.length === 0) {
      setCreateErrors({ passwordFields: 'Choose at least one field for the initial password' })
      return
    }
    setCreating(true)
    setCreateErrors({})
    try {
      const result = await apiFetch<{ student: Student; initialPassword: string }>(base, {
        method: 'POST',
        body: {
          admissionNo: createForm.admissionNo.trim(),
          fullName: createForm.fullName.trim(),
          classArmId: createForm.classArmId,
          email: createForm.email.trim(),
          phone: createForm.phone.trim(),
          gender: createForm.gender.trim() || undefined,
          dateOfBirth: createForm.dateOfBirth.trim() || undefined,
          guardianName: createForm.guardianName.trim() || undefined,
          guardianPhone: createForm.guardianPhone.trim() || undefined,
          passwordFields,
        },
      })
      setNotice(
        `Added ${result.student.fullName} (${result.student.admissionNo}). Initial password: ${result.initialPassword}`,
      )
      setCreateForm(EMPTY_FORM)
      setShowCreate(false)
      await invalidateStudents()
    } catch (err) {
      handleApiError(err, 'Could not add the student. Try again.', setCreateErrors)
    } finally {
      setCreating(false)
    }
  }

  function startEdit(student: Student) {
    resetMessages()
    setEditingId(student.id)
    setEditForm(formFromStudent(student))
    setEditErrors({})
    setSlips(null)
  }

  async function handleEdit(event: FormEvent<HTMLFormElement>, studentId: string) {
    event.preventDefault()
    resetMessages()
    setSavingEdit(true)
    setEditErrors({})
    try {
      await apiFetch(`${base}/${studentId}`, {
        method: 'PATCH',
        body: {
          admissionNo: editForm.admissionNo.trim(),
          fullName: editForm.fullName.trim(),
          email: editForm.email.trim(),
          phone: editForm.phone.trim(),
          gender: editForm.gender.trim(),
          dateOfBirth: editForm.dateOfBirth.trim(),
          guardianName: editForm.guardianName.trim(),
          guardianPhone: editForm.guardianPhone.trim(),
        },
      })
      setNotice('Student details updated.')
      setEditingId(null)
      await invalidateStudents()
    } catch (err) {
      handleApiError(err, 'Could not update the student. Try again.', setEditErrors)
    } finally {
      setSavingEdit(false)
    }
  }

  async function toggleStatus(student: Student) {
    const nextStatus = student.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    if (
      nextStatus === 'INACTIVE' &&
      !window.confirm(
        `Deactivate ${student.fullName}? They won't be able to log in until reactivated.`,
      )
    ) {
      return
    }
    resetMessages()
    setBusyId(student.id)
    try {
      await apiFetch(`${base}/${student.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      })
      setNotice(
        nextStatus === 'ACTIVE'
          ? `${student.fullName} reactivated.`
          : `${student.fullName} deactivated.`,
      )
      await invalidateStudents()
    } catch (err) {
      handleApiError(err, 'Could not change the student status. Try again.')
    } finally {
      setBusyId(null)
    }
  }

  async function resetPassword(student: Student) {
    if (
      !window.confirm(
        `Reset ${student.fullName}'s password back to the initial password recipe? Their active sessions will be signed out.`,
      )
    ) {
      return
    }
    resetMessages()
    setBusyId(student.id)
    try {
      const result = await apiFetch<{ message: string; temporaryPassword: string }>(
        `${base}/${student.id}/reset-password`,
        { method: 'POST' },
      )
      setNotice(
        `${result.message}. ${student.fullName} (${student.admissionNo}) temporary password: ${result.temporaryPassword}`,
      )
    } catch (err) {
      handleApiError(err, 'Could not reset the password. Try again.')
    } finally {
      setBusyId(null)
    }
  }

  async function loadCredentials(student: Student) {
    resetMessages()
    setLoadingSlips(student.id)
    try {
      const result = await apiFetch<CredentialRow>(`${base}/${student.id}/credentials`)
      setSlips({
        title: `Credentials — ${student.fullName}`,
        credentials: [result],
      })
    } catch (err) {
      handleApiError(err, 'Could not load the credentials. Try again.')
    } finally {
      setLoadingSlips(null)
    }
  }

  async function loadAllCredentials() {
    resetMessages()
    setLoadingSlips('all')
    try {
      const result = await apiFetch<{ credentials: CredentialRow[] }>(`${base}/credentials`)
      setSlips({
        title: 'Student credentials',
        credentials: result.credentials,
      })
    } catch (err) {
      handleApiError(err, 'Could not load the credentials. Try again.')
    } finally {
      setLoadingSlips(null)
    }
  }

  async function handleEnroll(event: FormEvent<HTMLFormElement>, student: Student) {
    event.preventDefault()
    resetMessages()
    if (!enrollSessionId || !enrollClassArmId) {
      setError('Choose a session and class arm to enroll this student.')
      return
    }
    setEnrollBusy(true)
    try {
      await apiFetch(`${base}/${student.id}/enroll`, {
        method: 'PATCH',
        body: { sessionId: enrollSessionId, classArmId: enrollClassArmId },
      })
      setNotice(`${student.fullName} enrolled in the selected session.`)
      setEnrollingFor(null)
      setEnrollSessionId('')
      setEnrollClassArmId('')
      await invalidateStudents()
    } catch (err) {
      handleApiError(err, 'Could not enroll the student.')
    } finally {
      setEnrollBusy(false)
    }
  }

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

      {slips && (
        <CredentialSlips
          schoolId={schoolId}
          credentials={slips.credentials}
          jobId={slips.jobId}
          title={slips.title}
          onClose={() => setSlips(null)}
        />
      )}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-start justify-between gap-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Student roster</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Add students individually or import a class list from Excel.
            </p>
          </div>
          <div className="flex flex-wrap gap-sm">
            <button
              type="button"
              onClick={() => void loadAllCredentials()}
              disabled={loadingSlips === 'all' || students.length === 0}
              className={secondaryButtonClass}
            >
              {loadingSlips === 'all' ? 'Loading…' : 'Print all slips'}
            </button>
            <button
              type="button"
              onClick={() => {
                resetMessages()
                setShowCreate((open) => !open)
              }}
              className={primaryButtonClass}
            >
              {showCreate ? 'Close' : 'Add student'}
            </button>
          </div>
        </div>

        {showCreate && (
          <form
            onSubmit={handleCreate}
            noValidate
            className="mt-lg flex flex-col gap-md rounded-xl border border-primary/25 bg-surface-container-low p-lg"
          >
            <h3 className="font-title text-title-md text-on-surface">Add a student</h3>
            <StudentFields
              idPrefix="create-student"
              form={createForm}
              errors={createErrors}
              classes={classes}
              onChange={setCreateForm}
            />
            <PasswordRecipePicker
              idPrefix="create-recipe"
              value={passwordFields}
              onChange={setPasswordFields}
              error={createErrors.passwordFields}
            />
            <div>
              <button type="submit" disabled={creating} className={primaryButtonClass}>
                {creating ? 'Adding…' : 'Add student'}
              </button>
            </div>
          </form>
        )}

        <form
          onSubmit={handleSearch}
          className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="flex flex-col gap-xs lg:col-span-2">
            <span className="font-label text-label-sm text-on-surface-variant">Search students</span>
            <input
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Name or admission number"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Filter by class</span>
            <select
              value={classFilter}
              onChange={(event) => setClassFilter(event.target.value)}
              className={inputClass}
            >
              <option value="">All classes</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {classLabelOf(item)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-sm">
            <label className="flex flex-1 flex-col gap-xs">
              <span className="font-label text-label-sm text-on-surface-variant">Status</span>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className={inputClass}
              >
                <option value="">All</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </label>
            <button type="submit" className={primaryButtonClass}>
              Search
            </button>
          </div>
        </form>
      </section>

      {studentsQuery.isPending && (
        <div className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
          <div className="animate-pulse space-y-sm">
            <div className="h-5 w-48 rounded bg-surface-container-high" />
            <div className="h-11 w-full rounded-xl bg-surface-container-low" />
            <div className="h-11 w-full rounded-xl bg-surface-container-low" />
          </div>
        </div>
      )}

      {studentsQuery.isError && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>We couldn&apos;t load the student roster.</span>
            <button
              type="button"
              onClick={() => void studentsQuery.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      )}

      {!studentsQuery.isPending && !studentsQuery.isError && (
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h3 className="font-label text-label-md text-on-surface">
            {students.length} {students.length === 1 ? 'student' : 'students'}
          </h3>

          {students.length === 0 ? (
            <p className="mt-sm font-body text-body-sm text-on-surface-variant">
              No students match these filters. Add a student or import an Excel list.
            </p>
          ) : (
            <ul className="mt-md flex flex-col gap-sm">
              {students.map((student) =>
                editingId === student.id ? (
                  <li key={student.id}>
                    <form
                      onSubmit={(event) => void handleEdit(event, student.id)}
                      noValidate
                      className="rounded-xl border border-primary/30 bg-surface-container-low p-md"
                    >
                      <StudentFields
                        idPrefix={`edit-student-${student.id}`}
                        mode="edit"
                        form={editForm}
                        errors={editErrors}
                        classes={classes}
                        onChange={setEditForm}
                      />
                      <div className="mt-md flex flex-wrap gap-sm">
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className={primaryButtonClass}
                        >
                          {savingEdit ? 'Saving…' : 'Save student'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className={secondaryButtonClass}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  </li>
                ) : (
                  <li
                    key={student.id}
                    className="rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-md">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-sm">
                          <p className="font-label text-label-md text-on-surface">
                            {student.fullName}
                          </p>
                          <span className="rounded-full bg-surface-container px-sm py-[2px] font-mono text-mono-sm text-on-surface-variant">
                            {student.admissionNo}
                          </span>
                          <span
                            className={`rounded-full px-sm py-[2px] font-label text-label-sm ${
                              student.status === 'ACTIVE'
                                ? 'bg-success/10 text-success'
                                : 'bg-error/10 text-error'
                            }`}
                          >
                            {student.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <p className="mt-xs flex flex-wrap gap-x-md gap-y-xs font-body text-body-sm text-on-surface-variant">
                          <span>Email: {student.email ?? '—'}</span>
                          <span>Phone: {student.phone ?? '—'}</span>
                          <span>Guardian: {student.guardianName ?? '—'}</span>
                          {student.guardianPhone && <span>{student.guardianPhone}</span>}
                          {student.dateOfBirth && (
                            <span>Born: {formatDateOnly(student.dateOfBirth)}</span>
                          )}
                        </p>
                        <p className="mt-xs flex flex-wrap gap-x-md gap-y-xs font-body text-body-sm text-on-surface-variant">
                          <span>Enrollments:</span>
                          {(student.enrollments ?? []).length === 0 ? (
                            <span>None yet</span>
                          ) : (
                            (student.enrollments ?? []).map((enrollment) => (
                              <span key={enrollment.id}>
                                {enrollment.session.name}: {enrollment.classLabel ?? '—'}
                              </span>
                            ))
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-xs">
                        <button
                          type="button"
                          onClick={() => {
                            resetMessages()
                            setEnrollingFor(enrollingFor === student.id ? null : student.id)
                            setEnrollSessionId('')
                            setEnrollClassArmId('')
                          }}
                          className={`${smallButtonClass} border border-primary/50 text-primary hover:bg-surface-container-low`}
                        >
                          {enrollingFor === student.id ? 'Close enroll' : 'Enroll in session'}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(student)}
                          className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void loadCredentials(student)}
                          disabled={loadingSlips === student.id}
                          className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`}
                        >
                          {loadingSlips === student.id ? 'Loading…' : 'Credentials'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void resetPassword(student)}
                          disabled={busyId === student.id}
                          className={`${smallButtonClass} border border-secondary/60 text-on-surface hover:bg-surface-container-low`}
                        >
                          Reset password
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleStatus(student)}
                          disabled={busyId === student.id}
                          className={`${smallButtonClass} border ${
                            student.status === 'ACTIVE'
                              ? 'border-error/40 text-error hover:bg-error/5'
                              : 'border-success/40 text-success hover:bg-success/5'
                          }`}
                        >
                          {student.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </div>
                    </div>
                    {enrollingFor === student.id && (
                      <form
                        onSubmit={(event) => void handleEnroll(event, student)}
                        className="mt-md flex flex-wrap items-end gap-sm border-t border-outline-variant/60 pt-md"
                      >
                        <label className="flex min-w-[180px] flex-1 flex-col gap-xs">
                          <span className="font-label text-label-sm text-on-surface-variant">Session</span>
                          <select
                            value={enrollSessionId}
                            onChange={(event) => {
                              setEnrollSessionId(event.target.value)
                              setEnrollClassArmId('')
                            }}
                            className={inputClass}
                          >
                            <option value="">Select session</option>
                            {sessions.map((session) => (
                              <option key={session.id} value={session.id}>
                                {session.name} ({session.type === 'LESSON' ? 'Lesson' : 'Main'})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex min-w-[180px] flex-1 flex-col gap-xs">
                          <span className="font-label text-label-sm text-on-surface-variant">Class arm</span>
                          <select
                            value={enrollClassArmId}
                            onChange={(event) => setEnrollClassArmId(event.target.value)}
                            className={inputClass}
                            disabled={!enrollSessionId}
                          >
                            <option value="">Select class arm</option>
                            {classes
                              .filter((item) => item.sessionId === enrollSessionId)
                              .map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.level} {item.arm}
                                </option>
                              ))}
                          </select>
                        </label>
                        <button type="submit" disabled={enrollBusy} className={primaryButtonClass}>
                          {enrollBusy ? 'Enrolling…' : 'Enroll'}
                        </button>
                      </form>
                    )}
                  </li>
                ),
              )}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
