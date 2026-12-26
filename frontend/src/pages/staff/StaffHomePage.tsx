import { schoolHostname } from '../../lib/slug'
import { useAuth } from '../../lib/useAuth'

export function StaffHomePage() {
  const { activeSchool, user } = useAuth()
  if (!activeSchool) return null

  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Staff portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Welcome, {user?.name?.split(' ')[0] || 'teacher'}
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          You&apos;re signed in to the staff workspace for {activeSchool.name} at{' '}
          {schoolHostname(activeSchool.slug)}.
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
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">Email</dt>
              <dd className="break-all font-body text-body-md text-on-surface">{user?.email}</dd>
            </div>
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-variant">School</dt>
              <dd className="font-body text-body-md text-on-surface">{activeSchool.name}</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
          <h2 className="font-title text-title-lg text-on-surface">Your workspace</h2>
          <p className="mt-sm font-body text-body-sm text-on-surface-variant">
            Your school administrator assigns your classes and subjects. Attendance, results entry
            and class notices open up in later phases of SAM.
          </p>
        </section>
      </div>
    </div>
  )
}
