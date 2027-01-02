import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand'
import { NotificationBell } from '../components/notifications/NotificationBell'
import { useAuth } from '../lib/useAuth'

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('')
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-full px-md py-sm font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
    isActive
      ? 'bg-primary text-on-primary shadow-md shadow-primary/15'
      : 'text-on-surface hover:bg-surface-container-low'
  }`

export function StudentLayout() {
  const navigate = useNavigate()
  const { activeSchool, user, logout } = useAuth()
  const [loggingOut, setLoggingOut] = useState(false)

  if (!activeSchool) return null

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
    <div className="flex min-h-screen flex-col bg-surface-container-low/50">
      <header className="sticky top-0 z-30 border-b border-outline-variant/70 bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-sm px-md py-md md:px-xl">
          <div className="flex min-w-0 items-center gap-md">
            <Link
              to="/student"
              className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="SAM — Student portal"
            >
              <Logo compact />
            </Link>
            <div className="min-w-0">
              <p className="truncate font-label text-label-md text-on-surface">{activeSchool.name}</p>
              <p className="font-label text-label-sm uppercase text-accent">Student portal</p>
            </div>
          </div>

          <nav aria-label="Student navigation" className="flex flex-wrap items-center gap-xs">
            <NavLink to="/student" end className={navLinkClass}>
              Home
            </NavLink>
            {activeSchool.modules?.sessionsFees && (
              <NavLink to="/student/fees" className={navLinkClass}>
                Fees
              </NavLink>
            )}
            {activeSchool.modules?.results && (
              <NavLink to="/student/results" className={navLinkClass}>
                Results
              </NavLink>
            )}
            {activeSchool.modules?.announcements && (
              <NavLink to="/student/announcements" className={navLinkClass}>
                Announcements
              </NavLink>
            )}
            <NavLink to="/student/channels" className={navLinkClass}>
              Channels
            </NavLink>
          </nav>

          <div className="flex items-center gap-sm">
            <NotificationBell />
            <span
              className="flex h-9 w-9 items-center justify-center rounded-full bg-primary font-label text-label-sm text-on-primary"
              aria-hidden="true"
            >
              {initialsOf(user?.name ?? '')}
            </span>
            <div className="hidden min-w-0 sm:block">
              <p className="max-w-[160px] truncate font-label text-label-md text-on-surface">
                {user?.name}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="inline-flex h-9 items-center justify-center rounded-full border border-outline-variant bg-surface px-md font-label text-label-sm text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
            >
              {loggingOut ? 'Logging out…' : 'Log out'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-md py-lg md:px-xl md:py-xl">
        <Outlet />
      </main>
    </div>
  )
}
