import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand'
import { useAuth } from '../lib/useAuth'

export function PortalShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const { activeSchool, user, logout } = useAuth()
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface-container-low/60 selection:bg-surface-container-high selection:text-primary">
      <header className="sticky top-0 z-30 border-b border-outline-variant/70 bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-md px-md md:px-lg">
          <div className="flex min-w-0 items-center gap-md">
            <Link
              to="/"
              className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="SAM — School Administration Manager"
            >
              <Logo compact />
            </Link>
            <div className="min-w-0">
              <p className="truncate font-label text-label-md text-on-surface">{activeSchool?.name}</p>
              <p className="truncate font-body text-body-sm text-on-surface-variant">
                {user?.name}
                {activeSchool ? ` · ${activeSchool.role === 'STUDENT' ? 'Student' : 'Teacher'}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-outline-variant px-md font-label text-label-md text-primary transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
          >
            {loggingOut ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-md py-lg md:px-lg md:py-xl">{children}</main>
    </div>
  )
}
