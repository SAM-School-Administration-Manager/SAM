import { Link } from 'react-router-dom'
import { schoolHostname } from '../../lib/slug'
import { useAuth } from '../../lib/useAuth'

export function StudentHomePage() {
  const { activeSchool, user } = useAuth()
  if (!activeSchool) return null

  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Student portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Welcome, {user?.name?.split(' ')[0] || 'student'}
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          You&apos;re signed in to {activeSchool.name} at {schoolHostname(activeSchool.slug)}.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-lg md:grid-cols-2">
        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h2 className="font-title text-title-lg text-on-surface">Your account</h2>
          <dl className="mt-md flex flex-col gap-sm">
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">Name</dt>
              <dd className="font-body text-body-md text-on-surface">{user?.name}</dd>
            </div>
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">School</dt>
              <dd className="font-body text-body-md text-on-surface">{activeSchool.name}</dd>
            </div>
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">
                Account status
              </dt>
              <dd className="font-body text-body-md text-success">Onboarding complete</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h2 className="font-title text-title-lg text-on-surface">Announcement channels</h2>
          <p className="mt-sm font-body text-body-sm text-on-surface-variant">
            School announcements, notices and recovery codes are delivered to your verified channels.
            Keep at least one channel verified at all times.
          </p>
          <Link
            to="/student/channels"
            className="mt-md inline-flex h-10 items-center justify-center rounded-full bg-primary px-md font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            Manage channels
          </Link>
        </section>
      </div>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Coming up</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Results checking, class announcements and fee records will appear here in later phases of
          SAM.
        </p>
      </section>
    </div>
  )
}
