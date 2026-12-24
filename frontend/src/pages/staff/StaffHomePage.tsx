import { useQuery } from '@tanstack/react-query'
import { PortalShell } from '../../layouts/PortalLayout'
import { apiFetch } from '../../lib/api'
import type { StaffHomePayload } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'

export function StaffHomePage() {
  const { activeSchool, user } = useAuth()
  const staffQuery = useQuery({
    queryKey: ['staff-me', activeSchool?.id],
    queryFn: () => apiFetch<StaffHomePayload>(`/schools/${activeSchool!.id}/staff/me`),
    enabled: Boolean(activeSchool?.id),
  })

  if (!activeSchool) return null
  const staff = staffQuery.data

  return (
    <PortalShell>
      <div className="flex flex-col gap-lg">
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <p className="font-label text-label-sm uppercase text-accent">Teacher portal</p>
          <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
            Welcome, {user?.name?.split(' ')[0] || 'there'}
          </h1>
          <p className="mt-sm font-body text-body-md text-on-surface-variant">
            You&apos;re part of the teaching team at {activeSchool.name}.
          </p>
        </section>

        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h2 className="font-title text-title-lg text-on-surface">Your teaching assignments</h2>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Classes and subjects assigned to you by your school administrator.
          </p>
          {staffQuery.isPending ? (
            <div className="mt-lg flex flex-col gap-sm" aria-label="Loading assignments">
              {[0, 1].map((item) => (
                <div key={item} className="h-14 animate-pulse rounded-xl bg-surface-container-low" />
              ))}
            </div>
          ) : staffQuery.isError ? (
            <p className="mt-lg font-body text-body-sm text-error">
              We couldn&apos;t load your assignments right now.
            </p>
          ) : staff && staff.assignments.length > 0 ? (
            <ul className="mt-lg grid grid-cols-1 gap-sm sm:grid-cols-2">
              {staff.assignments.map((assignment) => (
                <li
                  key={assignment.id}
                  className="rounded-xl border border-outline-variant/60 bg-surface-container-low/60 p-md"
                >
                  <p className="font-label text-label-md text-on-surface">{assignment.subject.name}</p>
                  <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                    {assignment.classArm.label}
                    {assignment.subject.code ? ` · ${assignment.subject.code}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-lg font-body text-body-sm text-on-surface-variant">
              No teaching assignments yet. Your school administrator will assign classes and subjects.
            </p>
          )}
        </section>
      </div>
    </PortalShell>
  )
}
