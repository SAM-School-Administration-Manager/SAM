import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch, fieldErrorsFrom } from '../../lib/api'
import type {
  ClassArm,
  Invite,
  InviteCreateResult,
  StaffMember,
  Subject,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

type Tab = 'staff' | 'invites'

function formatDate(value: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
  } catch {
    return value
  }
}

const inputClass =
  'h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary'

export function StaffPage() {
  const { activeSchool } = useAuth()
  const queryClient = useQueryClient()
  const schoolId = activeSchool?.id ?? ''
  const [tab, setTab] = useState<Tab>('staff')

  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const staffQuery = useQuery({
    queryKey: ['staff', schoolId],
    queryFn: () => apiFetch<StaffMember[]>(`/schools/${schoolId}/staff`),
    enabled: Boolean(schoolId),
  })
  const invitesQuery = useQuery({
    queryKey: ['invites', schoolId],
    queryFn: () => apiFetch<Invite[]>(`/schools/${schoolId}/staff/invites`),
    enabled: Boolean(schoolId),
  })
  const classArmsQuery = useQuery({
    queryKey: ['class-arms', schoolId],
    queryFn: () => apiFetch<ClassArm[]>(`/schools/${schoolId}/academics/class-arms`),
    enabled: Boolean(schoolId),
  })
  const subjectsQuery = useQuery({
    queryKey: ['subjects', schoolId],
    queryFn: () => apiFetch<Subject[]>(`/schools/${schoolId}/academics/subjects`),
    enabled: Boolean(schoolId),
  })

  const classArms = classArmsQuery.data ?? []
  const subjects = subjectsQuery.data ?? []

  const [assignmentDraft, setAssignmentDraft] = useState<
    Record<string, { classArmId: string; subjectId: string }>
  >({})
  const [assignmentErrors, setAssignmentErrors] = useState<Record<string, string>>({})

  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteErrors, setInviteErrors] = useState<Record<string, string>>({})
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  if (!activeSchool) return null

  async function createAssignment(staff: StaffMember) {
    const draft = assignmentDraft[staff.userId]
    if (!draft?.classArmId || !draft?.subjectId) {
      setAssignmentErrors((current) => ({
        ...current,
        [staff.userId]: 'Choose both a class arm and a subject',
      }))
      return
    }
    setError(null)
    setNotice(null)
    setAssignmentErrors((current) => ({ ...current, [staff.userId]: '' }))
    setBusy(true)
    try {
      await apiFetch(`/schools/${schoolId}/staff/${staff.userId}/assignments`, {
        method: 'POST',
        body: { classArmId: draft.classArmId, subjectId: draft.subjectId },
      })
      await queryClient.invalidateQueries({ queryKey: ['staff', schoolId] })
      setAssignmentDraft((current) => ({
        ...current,
        [staff.userId]: { classArmId: '', subjectId: '' },
      }))
      setNotice(`Assignment added for ${staff.name}.`)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to add that assignment.')
    } finally {
      setBusy(false)
    }
  }

  async function removeAssignment(staff: StaffMember, assignmentId: string, label: string) {
    if (!window.confirm(`Remove ${label} from ${staff.name}?`)) return
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      await apiFetch(`/schools/${schoolId}/staff/assignments/${assignmentId}`, { method: 'DELETE' })
      await queryClient.invalidateQueries({ queryKey: ['staff', schoolId] })
      setNotice('Assignment removed.')
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to remove that assignment.')
    } finally {
      setBusy(false)
    }
  }

  async function createInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    setInviteLink(null)
    setCopied(false)
    setInviteErrors({})

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim())) {
      setInviteErrors({ email: 'Enter a valid email address' })
      return
    }

    setBusy(true)
    try {
      const result = await apiFetch<InviteCreateResult>(`/schools/${schoolId}/staff/invites`, {
        method: 'POST',
        body: { email: inviteEmail.trim().toLowerCase() },
      })
      await queryClient.invalidateQueries({ queryKey: ['invites', schoolId] })
      setInviteEmail('')
      setInviteLink(result.devInviteUrl ?? null)
      setNotice(
        result.devInviteUrl
          ? 'Invite created. Share the development invite link below.'
          : 'Invite created and emailed.',
      )
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = fieldErrorsFrom(caught)
        if (Object.keys(details).length > 0) setInviteErrors(details)
        else setError(caught.message)
      } else {
        setError('Unable to create that invite right now.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function resendInvite(invite: Invite) {
    setError(null)
    setNotice(null)
    setInviteLink(null)
    setCopied(false)
    setBusy(true)
    try {
      const result = await apiFetch<InviteCreateResult>(
        `/schools/${schoolId}/staff/invites/${invite.id}/resend`,
        { method: 'POST' },
      )
      await queryClient.invalidateQueries({ queryKey: ['invites', schoolId] })
      setInviteLink(result.devInviteUrl ?? null)
      setNotice(
        result.devInviteUrl
          ? `Invite resent. Share the new development invite link below.`
          : `Invite resent to ${invite.email}.`,
      )
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to resend that invite.')
    } finally {
      setBusy(false)
    }
  }

  async function revokeInvite(invite: Invite) {
    if (!window.confirm(`Revoke the invite for ${invite.email}?`)) return
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      await apiFetch(`/schools/${schoolId}/staff/invites/${invite.id}/revoke`, { method: 'POST' })
      await queryClient.invalidateQueries({ queryKey: ['invites', schoolId] })
      setNotice('Invite revoked.')
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to revoke that invite.')
    } finally {
      setBusy(false)
    }
  }

  async function copyInviteLink() {
    if (!inviteLink) return
    try {
      await navigator.clipboard.writeText(inviteLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
      setNotice('Copy failed — select and copy the link manually.')
    }
  }

  const staff = staffQuery.data ?? []
  const invites = invitesQuery.data ?? []
  const loading = staffQuery.isPending || invitesQuery.isPending

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Staff</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Teachers &amp; invitations
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Invite teachers, track pending invites and assign classes and subjects.
        </p>
      </div>

      <div className="flex flex-wrap gap-xs border-b border-outline-variant/70 pb-xs" role="tablist" aria-label="Staff sections">
        {(
          [
            ['staff', `Teaching staff (${staff.length})`],
            ['invites', `Invites (${invites.length})`],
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

      {loading ? (
        <div className="flex flex-col gap-md" aria-label="Loading staff">
          {[0, 1].map((item) => (
            <div key={item} className="h-36 animate-pulse rounded-2xl bg-surface-container-low" />
          ))}
        </div>
      ) : tab === 'staff' ? (
        staffQuery.isError ? (
          <Alert>We couldn&apos;t load staff records. Refresh the page to try again.</Alert>
        ) : staff.length === 0 ? (
          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <p className="font-body text-body-sm text-on-surface-variant">
              No teachers have joined yet. Send an invite from the Invites tab.
            </p>
            <button
              type="button"
              onClick={() => setTab('invites')}
              className="mt-md inline-flex h-11 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover"
            >
              Create an invite
            </button>
          </section>
        ) : (
          <div className="flex flex-col gap-lg">
            {classArms.length === 0 || subjects.length === 0 ? (
              <Alert tone="info">
                Add class arms and subjects under Academics before assigning teaching loads.
              </Alert>
            ) : null}
            {staff.map((member) => {
              const draft = assignmentDraft[member.userId] ?? { classArmId: '', subjectId: '' }
              const assigned = new Set(
                member.assignments.map(
                  (assignment) => `${assignment.classArm.id}:${assignment.subject.id}`,
                ),
              )
              return (
                <section
                  key={member.userId}
                  className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-md">
                    <div>
                      <div className="flex flex-wrap items-center gap-sm">
                        <h2 className="font-title text-title-lg text-on-surface">{member.name}</h2>
                        <span
                          className={`rounded-full px-sm py-[2px] font-label text-[11px] uppercase ${
                            member.status === 'ACTIVE'
                              ? 'bg-success/10 text-success'
                              : 'bg-surface-container-high text-on-surface-variant'
                          }`}
                        >
                          {member.status === 'ACTIVE' ? 'Active' : 'Suspended'}
                        </span>
                      </div>
                      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                        {member.email ?? 'No email'}
                        {member.phone ? ` · ${member.phone}` : ''}
                      </p>
                    </div>
                    <span className="rounded-full bg-surface-container-low px-md py-xs font-label text-label-sm text-on-surface-variant">
                      {member.assignments.length}{' '}
                      {member.assignments.length === 1 ? 'assignment' : 'assignments'}
                    </span>
                  </div>

                  <div className="mt-md border-t border-outline-variant/60 pt-md">
                    {member.assignments.length === 0 ? (
                      <p className="font-body text-body-sm text-on-surface-variant">
                        No teaching assignments yet.
                      </p>
                    ) : (
                      <ul className="flex flex-wrap gap-sm">
                        {member.assignments.map((assignment) => {
                          const label = `${assignment.subject.name} · ${assignment.classArm.label}`
                          return (
                            <li
                              key={assignment.id}
                              className="inline-flex items-center gap-xs rounded-full bg-surface-container-high px-md py-xs font-label text-label-sm text-on-surface"
                            >
                              {label}
                              <button
                                type="button"
                                onClick={() =>
                                  void removeAssignment(member, assignment.id, label)
                                }
                                disabled={busy}
                                aria-label={`Remove ${label} from ${member.name}`}
                                className="text-on-surface-variant hover:text-error disabled:opacity-60"
                              >
                                ×
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    )}

                    <div className="mt-md flex flex-col gap-sm">
                      <div className="grid grid-cols-1 gap-sm sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                        <div>
                          <label
                            htmlFor={`assign-class-${member.userId}`}
                            className="font-label text-label-sm text-on-surface-variant"
                          >
                            Class arm
                          </label>
                          <select
                            id={`assign-class-${member.userId}`}
                            value={draft.classArmId}
                            onChange={(event) =>
                              setAssignmentDraft((current) => ({
                                ...current,
                                [member.userId]: { ...draft, classArmId: event.target.value },
                              }))
                            }
                            className={`mt-xs ${inputClass}`}
                          >
                            <option value="">Choose class</option>
                            {classArms
                              .filter((item) =>
                                subjects.some(
                                  (subject) =>
                                    !assigned.has(`${item.id}:${subject.id}`) &&
                                    item.subjects.some((entry) => entry.subjectId === subject.id),
                                ),
                              )
                              .map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.level} {item.arm}
                                </option>
                              ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor={`assign-subject-${member.userId}`}
                            className="font-label text-label-sm text-on-surface-variant"
                          >
                            Subject
                          </label>
                          <select
                            id={`assign-subject-${member.userId}`}
                            value={draft.subjectId}
                            onChange={(event) =>
                              setAssignmentDraft((current) => ({
                                ...current,
                                [member.userId]: { ...draft, subjectId: event.target.value },
                              }))
                            }
                            disabled={!draft.classArmId}
                            className={`mt-xs ${inputClass} disabled:opacity-60`}
                          >
                            <option value="">
                              {draft.classArmId ? 'Choose subject' : 'Choose a class first'}
                            </option>
                            {subjects
                              .filter((subject) => {
                                if (!draft.classArmId) return false
                                const classArm = classArms.find((item) => item.id === draft.classArmId)
                                return (
                                  classArm?.subjects.some((entry) => entry.subjectId === subject.id) &&
                                  !assigned.has(`${draft.classArmId}:${subject.id}`)
                                )
                              })
                              .map((subject) => (
                                <option key={subject.id} value={subject.id}>
                                  {subject.name}
                                </option>
                              ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() => void createAssignment(member)}
                          disabled={busy || !draft.classArmId || !draft.subjectId}
                          className="inline-flex h-11 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover disabled:opacity-60"
                        >
                          Assign
                        </button>
                      </div>
                      {assignmentErrors[member.userId] && (
                        <p className="font-body text-body-sm text-error">
                          {assignmentErrors[member.userId]}
                        </p>
                      )}
                    </div>
                  </div>
                </section>
              )
            })}
          </div>
        )
      ) : (
        <div className="flex flex-col gap-lg">
          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <h2 className="font-title text-title-lg text-on-surface">Invite a teacher</h2>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              They&apos;ll set their name and password when accepting the invite. Invites expire
              after 7 days.
            </p>
            <form onSubmit={createInvite} noValidate className="mt-md flex flex-col gap-sm sm:flex-row sm:items-end">
              <div className="flex-1">
                <label htmlFor="invite-email" className="font-label text-label-sm text-on-surface-variant">
                  Email address
                </label>
                <input
                  id="invite-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  placeholder="teacher@school.edu"
                  aria-invalid={inviteErrors.email ? true : undefined}
                  className={`mt-xs ${
                    inviteErrors.email
                      ? inputClass.replace('border-outline-variant', 'border-error')
                      : inputClass
                  }`}
                />
                {inviteErrors.email && (
                  <p className="mt-xs font-body text-body-sm text-error">{inviteErrors.email}</p>
                )}
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary hover:bg-secondary-hover disabled:opacity-60"
              >
                {busy ? 'Sending…' : 'Send invite'}
              </button>
            </form>

            {inviteLink && (
              <div className="mt-md rounded-xl border border-secondary/40 bg-surface-container-low p-md">
                <p className="font-label text-label-sm uppercase text-accent">
                  Development invite link
                </p>
                <div className="mt-xs flex flex-wrap items-center gap-sm">
                  <a
                    href={inviteLink}
                    className="min-w-0 flex-1 break-all font-mono text-mono-sm text-primary underline underline-offset-2"
                  >
                    {inviteLink}
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyInviteLink()}
                    className="inline-flex h-9 items-center justify-center rounded-full border border-outline-variant bg-surface px-md font-label text-label-sm text-primary hover:bg-surface-container"
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
            <h2 className="font-title text-title-lg text-on-surface">Invitations</h2>
            {invitesQuery.isError ? (
              <div className="mt-md">
                <Alert>We couldn&apos;t load invites. Refresh the page to try again.</Alert>
              </div>
            ) : invites.length === 0 ? (
              <p className="mt-md font-body text-body-sm text-on-surface-variant">
                No invites sent yet.
              </p>
            ) : (
              <ul className="mt-md flex flex-col gap-sm">
                {invites.map((invite) => {
                  const pending = invite.status === 'PENDING'
                  const badgeClass =
                    invite.status === 'PENDING'
                      ? 'bg-secondary/15 text-on-secondary'
                      : invite.status === 'ACCEPTED'
                        ? 'bg-success/10 text-success'
                        : 'bg-surface-container-high text-on-surface-variant'
                  return (
                    <li
                      key={invite.id}
                      className="rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-md">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-sm">
                            <p className="break-all font-label text-label-md text-on-surface">
                              {invite.email}
                            </p>
                            <span
                              className={`rounded-full px-sm py-[2px] font-label text-[11px] uppercase ${badgeClass}`}
                            >
                              {invite.status}
                            </span>
                          </div>
                          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                            Sent {formatDate(invite.createdAt)} · Expires{' '}
                            {formatDate(invite.expiresAt)}
                            {invite.invitedBy ? ` · by ${invite.invitedBy.name}` : ''}
                          </p>
                        </div>
                        {pending && (
                          <div className="flex flex-wrap items-center gap-md">
                            <button
                              type="button"
                              onClick={() => void resendInvite(invite)}
                              disabled={busy}
                              className="font-label text-label-sm text-primary hover:underline disabled:opacity-60"
                            >
                              Resend
                            </button>
                            <button
                              type="button"
                              onClick={() => void revokeInvite(invite)}
                              disabled={busy}
                              className="font-label text-label-sm text-error hover:underline disabled:opacity-60"
                            >
                              Revoke
                            </button>
                          </div>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
