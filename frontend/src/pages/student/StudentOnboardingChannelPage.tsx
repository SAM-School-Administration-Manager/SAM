import { useState } from 'react'
import { ChannelManager } from '../../components/channels/ChannelManager'
import { useAuth } from '../../lib/useAuth'
import { AuthLayout, authActionLinkClass } from '../../layouts/AuthLayout'

export function StudentOnboardingChannelPage() {
  const { user, activeSchool, logout } = useAuth()
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logout()
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <AuthLayout
      width="max-w-2xl"
      action={
        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={loggingOut}
          className={authActionLinkClass}
        >
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      }
    >
      <p className="font-label text-label-sm uppercase text-accent">Step 2 of 2</p>
      <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
        Verify an announcement channel
      </h1>
      <p className="mt-sm font-body text-body-md text-on-surface-variant">
        {user?.name}, verify at least one channel for {activeSchool?.name ?? 'your school'} so
        announcements and recovery codes can reach you. Request a code and enter it below.
      </p>

      <div className="mt-lg">
        <ChannelManager />
      </div>
    </AuthLayout>
  )
}
