import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../ui/Alert'
import { TextField } from '../ui/TextField'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import type {
  AcademicSession,
  Announcement,
  AnnouncementScope,
  AnnouncementStatus,
  AssignedClass,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

const inputClass =
  'h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary'

const primaryButtonClass =
  'inline-flex h-11 items-center justify-center gap-sm rounded-full bg-primary px-lg font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

const secondaryButtonClass =
  'inline-flex h-11 items-center justify-center gap-sm rounded-full border border-outline-variant bg-surface px-lg font-label text-label-md text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

export function AnnouncementComposer({ mode }: { mode: 'admin' | 'staff' }) {
  const { activeSchool } = useAuth()
  const schoolId = activeSchool?.id
  const queryClient = useQueryClient()

  const classesQuery = useQuery({
    queryKey: ['announcements', schoolId, 'assigned-classes'],
    queryFn: () =>
      apiFetch<{ classes: AssignedClass[] }>(
        `/schools/${schoolId}/announcements/assigned-classes`,
      ),
    enabled: Boolean(schoolId),
    retry: false,
  })

  const classes = classesQuery.data?.classes ?? []
  const sessionsQuery = useQuery({
    queryKey: ['announcements', schoolId, 'academic-sessions'],
    queryFn: () =>
      apiFetch<{ sessions: AcademicSession[] }>(`/schools/${schoolId}/academic/sessions`),
    enabled: Boolean(schoolId),
    retry: false,
  })
  const sessions = sessionsQuery.data?.sessions ?? []
  const [scope, setScope] = useState<AnnouncementScope>(mode === 'admin' ? 'SCHOOL' : 'CLASS')
  const [sessionId, setSessionId] = useState('')
  const [classArmId, setClassArmId] = useState('')
  const [subject, setSubject] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const createMutation = useMutation({
    mutationFn: (variables: { status: AnnouncementStatus }) => {
      const targetScope = mode === 'staff' ? 'CLASS' : scope
      const payload = {
        scope: targetScope,
        sessionId: targetScope === 'STAFF' ? null : sessionId || null,
        classArmId: targetScope === 'CLASS' ? classArmId || null : null,
        subject: subject.trim() || null,
        title: title.trim(),
        body: body.trim(),
        ...(mode === 'admin' ? { isPublic } : {}),
        status: variables.status,
      }
      return apiFetch<Announcement>(`/schools/${schoolId}/announcements`, {
        method: 'POST',
        body: payload,
      })
    },
    onSuccess: (announcement) => {
      setSubject('')
      setTitle('')
      setBody('')
      setFormError(null)
      setFieldErrors({})
      setSuccessMessage(
        announcement.status === 'PUBLISHED'
          ? 'Announcement published.'
          : 'Announcement saved as a draft.',
      )
      void queryClient.invalidateQueries({ queryKey: ['announcements', schoolId] })
      void queryClient.invalidateQueries({ queryKey: ['notifications', schoolId] })
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setFieldErrors(fieldErrorsFrom(error))
        setFormError(error.message)
      } else {
        setFormError('Could not save the announcement. Try again.')
      }
    },
  })

  function submitWithStatus(status: AnnouncementStatus, event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    setFormError(null)
    setSuccessMessage(null)
    setFieldErrors({})

    const effectiveScope = mode === 'staff' ? 'CLASS' : scope
    const errors: Record<string, string> = {}
    if (title.trim().length < 2) errors.title = 'Title must be at least 2 characters'
    if (!body.trim()) errors.body = 'Message body is required'
    if (effectiveScope !== 'STAFF' && !sessionId) {
      errors.sessionId = 'Select a session for student announcements'
    }
    if (effectiveScope === 'CLASS' && !classArmId) {
      errors.classArmId = 'Select a class for class announcements'
    }
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    createMutation.mutate({ status })
  }

  const effectiveScope = mode === 'staff' ? 'CLASS' : scope

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <h2 className="font-title text-title-lg text-on-surface">
        {mode === 'admin' ? 'Compose announcement' : 'Post a class announcement'}
      </h2>
      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
        {mode === 'admin'
          ? 'Publish to the whole school, a class or staff. Drafts stay private until published.'
          : 'Choose one of your assigned classes. Students in that class and your channel subscribers are notified.'}
      </p>

      {successMessage && (
        <div className="mt-md">
          <Alert tone="success">{successMessage}</Alert>
        </div>
      )}
      {formError && (
        <div className="mt-md">
          <Alert>{formError}</Alert>
        </div>
      )}

      <form
        onSubmit={(event) => submitWithStatus('PUBLISHED', event)}
        noValidate
        className="mt-md flex flex-col gap-md"
      >
        <div className="grid grid-cols-1 gap-md md:grid-cols-2">
          {mode === 'admin' && (
            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-on-surface">Audience</span>
              <select
                value={scope}
                onChange={(event) => setScope(event.target.value as AnnouncementScope)}
                className={inputClass}
              >
                <option value="SCHOOL">Whole school (students)</option>
                <option value="CLASS">One class</option>
                <option value="STAFF">Staff</option>
              </select>
            </label>
          )}
          {effectiveScope !== 'STAFF' && (
            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-on-surface">Session</span>
              <select
                value={sessionId}
                onChange={(event) => {
                  setSessionId(event.target.value)
                  setClassArmId('')
                }}
                aria-invalid={fieldErrors.sessionId ? true : undefined}
                className={`${inputClass} ${fieldErrors.sessionId ? 'border-error' : ''}`}
              >
                <option value="">Select a session</option>
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.name} ({session.type === 'LESSON' ? 'Lesson' : 'Main'})
                  </option>
                ))}
              </select>
              {sessionsQuery.isPending && (
                <span className="font-body text-body-sm text-on-surface-variant">
                  Loading sessions…
                </span>
              )}
              {!sessionsQuery.isPending && !sessionsQuery.isError && sessions.length === 0 && (
                <span className="font-body text-body-sm text-on-surface-variant">
                  Create an academic session first.
                </span>
              )}
              {fieldErrors.sessionId && (
                <span className="font-body text-body-sm text-error">{fieldErrors.sessionId}</span>
              )}
            </label>
          )}
          {effectiveScope === 'CLASS' && (
            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-on-surface">Class</span>
              <select
                value={classArmId}
                onChange={(event) => setClassArmId(event.target.value)}
                aria-invalid={fieldErrors.classArmId ? true : undefined}
                className={`${inputClass} ${fieldErrors.classArmId ? 'border-error' : ''}`}
                disabled={!sessionId}
              >
                <option value="">{sessionId ? 'Select a class' : 'Select a session first'}</option>
                {classes
                  .filter((classArm) => !sessionId || classArm.sessionId === sessionId)
                  .map((classArm) => (
                    <option key={classArm.id} value={classArm.id}>
                      {classArm.label}
                    </option>
                  ))}
              </select>
              {classesQuery.isPending && (
                <span className="font-body text-body-sm text-on-surface-variant">
                  Loading classes…
                </span>
              )}
              {!classesQuery.isPending && !classesQuery.isError && classes.length === 0 && (
                <span className="font-body text-body-sm text-on-surface-variant">
                  {mode === 'staff'
                    ? 'No classes are assigned to you yet.'
                    : 'Create classes in academic setup first.'}
                </span>
              )}
              {fieldErrors.classArmId && (
                <span className="font-body text-body-sm text-error">{fieldErrors.classArmId}</span>
              )}
            </label>
          )}
          <TextField
            id="announcement-subject"
            label="Subject (optional)"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            error={fieldErrors.subject}
            placeholder="e.g. Excursion, Fees, Sports day"
          />
        </div>

        <TextField
          id="announcement-title"
          label="Title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={fieldErrors.title}
          placeholder="Announcement title"
        />

        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">Message</span>
          <textarea
            rows={5}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            aria-invalid={fieldErrors.body ? true : undefined}
            placeholder="Write the announcement message"
            className={`w-full rounded-xl border bg-surface px-md py-sm font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary ${
              fieldErrors.body ? 'border-error' : 'border-outline-variant'
            }`}
          />
          {fieldErrors.body && (
            <span className="font-body text-body-sm text-error">{fieldErrors.body}</span>
          )}
        </label>

        {mode === 'admin' && (
          <label className="flex items-center gap-sm font-body text-body-sm text-on-surface">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(event) => setIsPublic(event.target.checked)}
              className="h-4 w-4 rounded border-outline-variant"
            />
            Mark as public (for the public school site)
          </label>
        )}

        <div className="flex flex-wrap items-center gap-sm">
          <button
            type="submit"
            disabled={createMutation.isPending}
            className={primaryButtonClass}
          >
            {createMutation.isPending ? 'Publishing…' : 'Publish now'}
          </button>
          <button
            type="button"
            onClick={() => submitWithStatus('DRAFT')}
            disabled={createMutation.isPending}
            className={secondaryButtonClass}
          >
            {createMutation.isPending ? 'Saving…' : 'Save draft'}
          </button>
        </div>
      </form>
    </section>
  )
}
