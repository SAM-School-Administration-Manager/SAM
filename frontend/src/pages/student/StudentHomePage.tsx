import { ChannelManager } from '../../components/ChannelManager'
import { PortalShell } from '../../layouts/PortalLayout'
import { useAuth } from '../../lib/useAuth'

export function StudentHomePage() {
  const { activeSchool, user } = useAuth()
  if (!activeSchool) return null

  return (
    <PortalShell>
      <div className="flex flex-col gap-lg">
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <p className="font-label text-label-sm uppercase text-accent">Student portal</p>
          <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
            Welcome, {user?.name?.split(' ')[0] || 'there'}
          </h1>
          <p className="mt-sm font-body text-body-md text-on-surface-variant">
            You&apos;re signed in at {activeSchool.name}.
            {user?.username ? ` Admission number: ${user.username}.` : ''}
          </p>
          <p className="mt-sm font-body text-body-sm text-on-surface-variant">
            Announcements, results and fees will appear here as your school enables them.
          </p>
        </section>
        <ChannelManager schoolId={activeSchool.id} />
      </div>
    </PortalShell>
  )
}
