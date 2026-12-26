import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import type {
  ClassArm,
  InviteCreatedResult,
  StaffInvite,
  StaffMember,
  Subject,
  TeachingAssignment,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import {
  formatDateOnly,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from './students/styles'

function staffBase(schoolId: string): string {
  return `/schools/${schoolId}/staff`
}

function inviteStatusClass(status: StaffInvite['status']): string {
  switch (status) {
    case 'ACCEPTED':
      return 'bg-success/10 text-success'
    case 'PENDING':
      return 'bg-secondary/15 text-on-secondary'
    case 'REVOKED':
      return 'bg-error/10 text-error'
    case 'EXPIRED':
      return 'bg-surface-container-high text-on-surface-variant'
  }
}

function DevInviteLink({ result }: { result: InviteCreatedResult }) {
  const [copied, setCopied] = useState(false)
  if (!result.inviteUrl) return null

  async function copy() {
    try {
      await navigator.clipboard.writeText(result.inviteUrl!)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="mt-md rounded-xl border border-secondary/50 bg-surface-container-high p-md">
      <p className="font-label text-label-sm uppercase text-on-surface">
        Development mode — invite link for {result.invite.email}
      </p>
      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
        Email delivery isn&apos;t wired to a live provider yet. Share this single-use link with your
        staff member; it is only shown now.
      </p>
      <div className="mt-sm flex flex-wrap items-center gap-sm">
        <input
          readOnly
          aria-label="Invite link"
          value={result.inviteUrl}
          onFocus={(event) => event.currentTarget.select()}
          className="h-10 min-w-[220px] flex-1 rounded-xl border border-outline-variant bg-surface px-md font-mono text-mono-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <button type="button" onClick={() => void copy()} className={secondaryButtonClass}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
    </div>
  )
}

function InvitesSection({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const base = staffBase(schoolId)

  const [email, setEmail] = useState('')
  const [expiresInDays, setExpiresInDays] = useState('7')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [registrationError, setRegistrationError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [latest, setLatest] = useState<InviteCreatedResult | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const invitesQuery = useQuery({
    queryKey: ['staff', schoolId, 'invites'],
    queryFn: () => apiFetch<{ invites: StaffInvite[] }>(`${base}/invites`),
  })

  async function invalidateInvites() {
    await queryClient.invalidateQueries({ queryKey: ['staff', schoolId, 'invites'] })
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setRegistrationError(null)
    setNotice(null)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setRegistrationError('Enter a valid email address')
      return
    }
    setCreating(true)
    try {
      const result = await apiFetch<InviteCreatedResult>(`${base}/invites`, {
        method: 'POST',
        body: { email: email.trim(), expiresInDays: Number(expiresInDays) },
      })
      setLatest(result)
      setNotice(`Invitation sent to ${result.invite.email}.`)
      setEmail('')
      await invalidateInvites()
    } catch (err) {
      if (err instanceof ApiError) {
        const details = fieldErrorsFrom(err)
        if (details.email) setRegistrationError(details.email)
        else setError(err.message)
      } else {
        setError('Could not send the invitation. Try again.')
      }
    } finally {
      setCreating(false)
    }
  }

  async function resendInvite(invite: StaffInvite) {
    setError(null)
    setNotice(null)
    setBusyId(invite.id)
    try {
      const result = await apiFetch<InviteCreatedResult>(
        `${base}/invites/${invite.id}/resend`,
        { method: 'POST' },
      )
      setLatest(result)
      setNotice(`Invitation resent to ${invite.email}.`)
      await invalidateInvites()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not resend the invitation.')
    } finally {
      setBusyId(null)
    }
  }

  async function revokeInvite(invite: StaffInvite) {
    if (!window.confirm(`Revoke the invitation for ${invite.email}?`)) return
    setError(null)
    setNotice(null)
    setBusyId(invite.id)
    try {
      await apiFetch(`${base}/invites/${invite.id}/revoke`, { method: 'POST' })
      setNotice(`Invitation for ${invite.email} revoked.`)
      if (latest?.invite.id === invite.id) setLatest(null)
      await invalidateInvites()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not revoke the invitation.')
    } finally {
      setBusyId(null)
    }
  }

  const invites = invitesQuery.data?.invites ?? []

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <p className="font-label text-label-sm uppercase text-accent">Step 1</p>
      <h2 className="mt-xs font-title text-title-lg text-on-surface">Invite staff</h2>
      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
        Invite teachers by email. They set their own name and password when accepting, and join this
        school as staff.
      </p>

      {error && (
        <div className="mt-md">
          <Alert>{error}</Alert>
        </div>
      )}
      {notice && (
        <div className="mt-md">
          <Alert tone="success">{notice}</Alert>
        </div>
      )}

      <form
        onSubmit={handleCreate}
        noValidate
        className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-[1fr_160px_auto]"
      >
        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">Staff email address</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="teacher@example.com"
            aria-invalid={registrationError ? true : undefined}
            className={`${inputClass} ${registrationError ? 'border-error' : ''}`}
          />
          {registrationError && (
            <span className="font-body text-body-sm text-error">{registrationError}</span>
          )}
        </label>
        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">Expires in</span>
          <select
            value={expiresInDays}
            onChange={(event) => setExpiresInDays(event.target.value)}
            className={inputClass}
          >
            <option value="1">1 day</option>
            <option value="3">3 days</option>
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
          </select>
        </label>
        <button type="submit" disabled={creating} className={primaryButtonClass}>
          {creating ? 'Sending…' : 'Send invite'}
        </button>
      </form>

      {latest && <DevInviteLink result={latest} />}

      {invitesQuery.isError && (
        <div className="mt-md">
          <Alert>We couldn&apos;t load staff invitations.</Alert>
        </div>
      )}

      {!invitesQuery.isPending && !invitesQuery.isError && (
        <div className="mt-lg">
          <h3 className="font-label text-label-md text-on-surface">
            {invites.length} {invites.length === 1 ? 'invitation' : 'invitations'}
          </h3>
          {invites.length === 0 ? (
            <p className="mt-sm font-body text-body-sm text-on-surface-variant">
              No invitations yet. Invite a teacher to get started.
            </p>
          ) : (
            <ul className="mt-md flex flex-col gap-sm">
              {invites.map((invite) => {
                const actionable = invite.status === 'PENDING' || invite.status === 'EXPIRED'
                return (
                  <li
                    key={invite.id}
                    className="flex flex-wrap items-center justify-between gap-sm rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-sm">
                        <p className="break-all font-label text-label-md text-on-surface">
                          {invite.email}
                        </p>
                        <span
                          className={`rounded-full px-sm py-[2px] font-label text-label-sm ${inviteStatusClass(invite.status)}`}
                        >
                          {invite.status}
                        </span>
                        {invite.resendCount > 0 && (
                          <span className="font-body text-body-sm text-on-surface-variant">
                            Resent {invite.resendCount}×
                          </span>
                        )}
                      </div>
                      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                        Expires {formatDateOnly(invite.expiresAt)}
                        {invite.acceptedAt && ` · Accepted ${formatDateOnly(invite.acceptedAt)}`}
                        {invite.revokedAt && ` · Revoked ${formatDateOnly(invite.revokedAt)}`}
                      </p>
                    </div>
                    {actionable && (
                      <div className="flex flex-wrap gap-xs">
                        <button
                          type="button"
                          onClick={() => void resendInvite(invite)}
                          disabled={busyId === invite.id}
                          className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`}
                        >
                          Resend
                        </button>
                        <button
                          type="button"
                          onClick={() => void revokeInvite(invite)}
                          disabled={busyId === invite.id}
                          className={`${smallButtonClass} border border-error/40 text-error hover:bg-error/5`}
                        >
                          Revoke
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

function StaffRosterSection({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const base = staffBase(schoolId)

  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [phoneDraft, setPhoneDraft] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const staffQuery = useQuery({
    queryKey: ['staff', schoolId],
    queryFn: () => apiFetch<{ staff: StaffMember[] }>(base),
  })

  async function invalidateStaff() {
    await queryClient.invalidateQueries({ queryKey: ['staff', schoolId] })
  }

  function startEditPhone(member: StaffMember) {
    setError(null)
    setNotice(null)
    setEditingId(member.userId)
    setPhoneDraft(member.phone ?? '')
  }

  async function savePhone(event: FormEvent<HTMLFormElement>, member: StaffMember) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    setBusyId(member.userId)
    try {
      await apiFetch(`${base}/${member.userId}`, {
        method: 'PATCH',
        body: { phone: phoneDraft.trim() },
      })
      setNotice(`Phone updated for ${member.name}.`)
      setEditingId(null)
      await invalidateStaff()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the phone number.')
    } finally {
      setBusyId(null)
    }
  }

  async function toggleStatus(member: StaffMember) {
    const nextStatus = member.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
    if (
      nextStatus === 'SUSPENDED' &&
      !window.confirm(`Suspend ${member.name}? They will be signed out and can't access the staff portal.`)
    ) {
      return
    }
    setError(null)
    setNotice(null)
    setBusyId(member.userId)
    try {
      await apiFetch(`${base}/${member.userId}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      })
      setNotice(
        nextStatus === 'ACTIVE'
          ? `${member.name} reactivated.`
          : `${member.name} suspended.`,
      )
      await invalidateStaff()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the staff status.')
    } finally {
      setBusyId(null)
    }
  }

  const staff = staffQuery.data?.staff ?? []

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <h2 className="font-title text-title-lg text-on-surface">Staff members</h2>
      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
        Teachers who accepted their invitation for this school. Update contact numbers or suspend
        access.
      </p>

      {error && (
        <div className="mt-md">
          <Alert>{error}</Alert>
        </div>
      )}
      {notice && (
        <div className="mt-md">
          <Alert tone="success">{notice}</Alert>
        </div>
      )}

      {staffQuery.isError && (
        <div className="mt-md">
          <Alert>
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <span>We couldn&apos;t load your staff list.</span>
              <button
                type="button"
                onClick={() => void staffQuery.refetch()}
                className="font-label text-label-md underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </Alert>
        </div>
      )}

      {!staffQuery.isPending && !staffQuery.isError && (
        <div className="mt-lg">
          <h3 className="font-label text-label-md text-on-surface">
            {staff.length} {staff.length === 1 ? 'staff member' : 'staff members'}
          </h3>
          {staff.length === 0 ? (
            <p className="mt-sm font-body text-body-sm text-on-surface-variant">
              No staff members yet. Send an invite above to add your first teacher.
            </p>
          ) : (
            <ul className="mt-md flex flex-col gap-sm">
              {staff.map((member) => (
                <li
                  key={member.userId}
                  className="rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                >
                  <div className="flex flex-wrap items-start justify-between gap-sm">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-sm">
                        <p className="font-label text-label-md text-on-surface">{member.name}</p>
                        <span
                          className={`rounded-full px-sm py-[2px] font-label text-label-sm ${
                            member.status === 'ACTIVE'
                              ? 'bg-success/10 text-success'
                              : 'bg-error/10 text-error'
                          }`}
                        >
                          {member.status === 'ACTIVE' ? 'Active' : 'Suspended'}
                        </span>
                        <span className="font-body text-body-sm text-on-surface-variant">
                          {member.assignmentCount}{' '}
                          {member.assignmentCount === 1 ? 'assignment' : 'assignments'}
                        </span>
                      </div>
                      <p className="mt-xs break-all font-body text-body-sm text-on-surface-variant">
                        {member.email} · Phone: {member.phone ?? 'Not set'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-xs">
                      <button
                        type="button"
                        onClick={() => startEditPhone(member)}
                        className={`${smallButtonClass} border border-outline-variant text-on-surface hover:bg-surface-container-low`}
                      >
                        Edit phone
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleStatus(member)}
                        disabled={busyId === member.userId}
                        className={`${smallButtonClass} border ${
                          member.status === 'ACTIVE'
                            ? 'border-error/40 text-error hover:bg-error/5'
                            : 'border-success/40 text-success hover:bg-success/5'
                        }`}
                      >
                        {member.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                      </button>
                    </div>
                  </div>

                  {editingId === member.userId && (
                    <form
                      onSubmit={(event) => void savePhone(event, member)}
                      className="mt-md flex flex-wrap items-end gap-sm border-t border-outline-variant/60 pt-md"
                    >
                      <label className="flex min-w-[200px] flex-1 flex-col gap-xs">
                        <span className="font-label text-label-sm text-on-surface-variant">
                          Phone number
                        </span>
                        <input
                          type="tel"
                          aria-label="Staff phone"
                          placeholder="08012345678"
                          value={phoneDraft}
                          onChange={(event) => setPhoneDraft(event.target.value)}
                          className={inputClass}
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={busyId === member.userId}
                        className={primaryButtonClass}
                      >
                        {busyId === member.userId ? 'Saving…' : 'Save phone'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className={secondaryButtonClass}
                      >
                        Cancel
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

function classLabelOf(item: ClassArm): string {
  return item.arm ? `${item.level} ${item.arm}` : item.level
}

function AssignmentsSection({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const base = staffBase(schoolId)
  const academicBase = `/schools/${schoolId}/academic`

  const [staffUserId, setStaffUserId] = useState('')
  const [classArmId, setClassArmId] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const assignmentsQuery = useQuery({
    queryKey: ['staff', schoolId, 'assignments'],
    queryFn: () => apiFetch<{ assignments: TeachingAssignment[] }>(`${base}/assignments`),
  })
  const staffQuery = useQuery({
    queryKey: ['staff', schoolId],
    queryFn: () => apiFetch<{ staff: StaffMember[] }>(base),
  })
  const classesQuery = useQuery({
    queryKey: ['academic', 'classes', schoolId],
    queryFn: () => apiFetch<{ classes: ClassArm[] }>(`${academicBase}/classes`),
  })
  const subjectsQuery = useQuery({
    queryKey: ['academic', 'subjects', schoolId],
    queryFn: () => apiFetch<{ subjects: Subject[] }>(`${academicBase}/subjects`),
  })

  async function invalidateAssignments() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['staff', schoolId, 'assignments'] }),
      queryClient.invalidateQueries({ queryKey: ['staff', schoolId] }),
    ])
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    if (!staffUserId || !classArmId || !subjectId) {
      setError('Select a staff member, class and subject for the assignment.')
      return
    }
    setCreating(true)
    try {
      const assignment = await apiFetch<TeachingAssignment>(`${base}/assignments`, {
        method: 'POST',
        body: { staffUserId, classArmId, subjectId },
      })
      setNotice(
        `Assigned ${assignment.staffName} to ${assignment.subjectName} in ${assignment.classLabel}.`,
      )
      await invalidateAssignments()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the assignment. Try again.')
    } finally {
      setCreating(false)
    }
  }

  async function removeAssignment(assignment: TeachingAssignment) {
    if (
      !window.confirm(
        `Remove ${assignment.staffName} from ${assignment.subjectName} in ${assignment.classLabel}?`,
      )
    ) {
      return
    }
    setError(null)
    setNotice(null)
    setBusyId(assignment.id)
    try {
      await apiFetch(`${base}/assignments/${assignment.id}`, { method: 'DELETE' })
      setNotice(
        `Removed ${assignment.staffName} from ${assignment.subjectName} in ${assignment.classLabel}.`,
      )
      await invalidateAssignments()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove the assignment.')
    } finally {
      setBusyId(null)
    }
  }

  const assignments = assignmentsQuery.data?.assignments ?? []
  const activeStaff = (staffQuery.data?.staff ?? []).filter((member) => member.status === 'ACTIVE')
  const classes = classesQuery.data?.classes ?? []
  const subjects = subjectsQuery.data?.subjects ?? []
  const ready = activeStaff.length > 0 && classes.length > 0 && subjects.length > 0

  return (
    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
      <p className="font-label text-label-sm uppercase text-accent">Step 2</p>
      <h2 className="mt-xs font-title text-title-lg text-on-surface">
        Teaching assignments
      </h2>
      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
        Link each active staff member to the classes and subjects they teach.
      </p>

      {error && (
        <div className="mt-md">
          <Alert>{error}</Alert>
        </div>
      )}
      {notice && (
        <div className="mt-md">
          <Alert tone="success">{notice}</Alert>
        </div>
      )}

      {!ready && !staffQuery.isPending && !classesQuery.isPending && !subjectsQuery.isPending && (
        <div className="mt-md rounded-xl border border-outline-variant/60 bg-surface-container-low/60 p-md font-body text-body-sm text-on-surface-variant">
          {activeStaff.length === 0 && <p>Invite and activate at least one staff member first.</p>}
          {classes.length === 0 && (
            <p>
              Add classes in{' '}
              <Link
                to="/admin/academics"
                className="font-label text-primary underline underline-offset-2"
              >
                Academic setup
              </Link>
              .
            </p>
          )}
          {subjects.length === 0 && (
            <p>
              Add subjects in{' '}
              <Link
                to="/admin/academics"
                className="font-label text-primary underline underline-offset-2"
              >
                Academic setup
              </Link>
              .
            </p>
          )}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        noValidate
        className="mt-lg grid grid-cols-1 items-end gap-md sm:grid-cols-2 lg:grid-cols-4"
      >
        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">Staff member</span>
          <select
            value={staffUserId}
            onChange={(event) => setStaffUserId(event.target.value)}
            disabled={activeStaff.length === 0}
            className={inputClass}
          >
            <option value="">Select staff</option>
            {activeStaff.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">Class</span>
          <select
            value={classArmId}
            onChange={(event) => setClassArmId(event.target.value)}
            disabled={classes.length === 0}
            className={inputClass}
          >
            <option value="">Select class</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {classLabelOf(item)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-on-surface">Subject</span>
          <select
            value={subjectId}
            onChange={(event) => setSubjectId(event.target.value)}
            disabled={subjects.length === 0}
            className={inputClass}
          >
            <option value="">Select subject</option>
            {subjects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.code ? ` (${item.code})` : ''}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={creating || !ready}
          className={primaryButtonClass}
        >
          {creating ? 'Assigning…' : 'Assign class'}
        </button>
      </form>

      {assignmentsQuery.isError && (
        <div className="mt-md">
          <Alert>
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <span>We couldn&apos;t load teaching assignments.</span>
              <button
                type="button"
                onClick={() => void assignmentsQuery.refetch()}
                className="font-label text-label-md underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </Alert>
        </div>
      )}

      {!assignmentsQuery.isPending && !assignmentsQuery.isError && (
        <div className="mt-lg">
          <h3 className="font-label text-label-md text-on-surface">
            {assignments.length} {assignments.length === 1 ? 'assignment' : 'assignments'}
          </h3>
          {assignments.length === 0 ? (
            <p className="mt-sm font-body text-body-sm text-on-surface-variant">
              No teaching assignments yet.
            </p>
          ) : (
            <ul className="mt-md flex flex-col gap-sm">
              {assignments.map((assignment) => (
                <li
                  key={assignment.id}
                  className="flex flex-wrap items-center justify-between gap-sm rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                >
                  <div className="min-w-0">
                    <p className="font-label text-label-md text-on-surface">
                      {assignment.staffName}{' '}
                      <span className="font-body text-body-sm text-on-surface-variant">
                        · {assignment.staffEmail}
                      </span>
                    </p>
                    <p className="mt-xs flex flex-wrap items-center gap-sm font-body text-body-sm text-on-surface-variant">
                      <span className="rounded-full bg-surface-container px-sm py-[2px] font-mono text-mono-sm">
                        {assignment.subjectCode ?? assignment.subjectName}
                      </span>
                      {assignment.subjectName} · {assignment.classLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeAssignment(assignment)}
                    disabled={busyId === assignment.id}
                    className={`${smallButtonClass} border border-error/40 text-error hover:bg-error/5`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

export function StaffPage() {
  const { activeSchool } = useAuth()
  if (!activeSchool) return null

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Records</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Staff &amp; teaching assignments
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Invite teachers, manage staff access and assign them to classes and subjects.
        </p>
      </div>

      <InvitesSection schoolId={activeSchool.id} />
      <StaffRosterSection schoolId={activeSchool.id} />
      <AssignmentsSection schoolId={activeSchool.id} />
    </div>
  )
}
