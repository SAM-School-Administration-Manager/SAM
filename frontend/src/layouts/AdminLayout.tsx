import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand'
import {
  IconAdmissions,
  IconCalendar,
  IconClose,
  IconFees,
  IconMail,
  IconMenu,
  IconNotices,
  IconOverview,
  IconResults,
  IconSettings,
  IconShield,
  IconSite,
  IconStaff,
  IconUsers,
} from '../components/icons'
import { NotificationBell } from '../components/notifications/NotificationBell'
import { schoolHostname } from '../lib/slug'
import { useAuth } from '../lib/useAuth'

type ModuleLink = {
  label: string
  icon: (props: { className?: string }) => React.JSX.Element
  to: string
  module?: 'admissions' | 'sessionsFees' | 'results' | 'announcements'
}

const CORE_LINKS: ModuleLink[] = [
  { label: 'Students', icon: IconUsers, to: '/admin/students' },
  { label: 'Staff', icon: IconStaff, to: '/admin/staff' },
  { label: 'School site', icon: IconSite, to: '/admin/website' },
]

const PAID_MODULE_LINKS: ModuleLink[] = [
  { label: 'Admissions', icon: IconAdmissions, to: '/admin/admissions', module: 'admissions' },
  { label: 'Sessions & School Fees', icon: IconFees, to: '/admin/fees', module: 'sessionsFees' },
  { label: 'Results', icon: IconResults, to: '/admin/results', module: 'results' },
  { label: 'Notices', icon: IconNotices, to: '/admin/announcements', module: 'announcements' },
]

const SETUP_LINKS: Array<{
  label: string
  to: string
  icon: (props: { className?: string }) => React.JSX.Element
}> = [
  { label: 'School settings', to: '/admin/settings', icon: IconSettings },
  { label: 'Modules', to: '/admin/modules', icon: IconShield },
  { label: 'Academic setup', to: '/admin/academics', icon: IconCalendar },
  { label: 'Billing', to: '/admin/billing', icon: IconShield },
  { label: 'Channels', to: '/admin/channels', icon: IconMail },
]

function pageLabelFor(pathname: string): string {
  if (pathname.startsWith('/admin/billing')) return 'Billing'
  if (pathname.startsWith('/admin/channels')) return 'Channels'
  if (pathname.startsWith('/admin/modules')) return 'Modules'
  if (pathname.startsWith('/admin/settings')) return 'School settings'
  if (pathname.startsWith('/admin/academics')) return 'Academic setup'
  if (pathname.startsWith('/admin/students')) return 'Students'
  if (pathname.startsWith('/admin/staff')) return 'Staff'
  if (pathname.startsWith('/admin/fees')) return 'Sessions & School Fees'
  if (pathname.startsWith('/admin/announcements')) return 'Announcements'
  if (pathname.startsWith('/admin/results')) return 'Results'
  if (pathname.startsWith('/admin/admissions')) return 'Admissions'
  if (pathname.startsWith('/admin/timetable')) return 'Timetable'
  if (pathname.startsWith('/admin/website')) return 'School site'
  return 'Overview'
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('')
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { activeSchool, user } = useAuth()
  if (!activeSchool) return null

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-lg py-lg">
        <Link
          to="/"
          className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label="SAM — School Administration Manager"
        >
          <Logo compact />
        </Link>
      </div>

      <div className="mx-md mb-md rounded-xl border border-outline-variant/70 bg-surface-container-low p-md">
        <p className="font-label text-label-sm uppercase text-on-surface-variant">School workspace</p>
        <p className="mt-xs truncate font-title text-title-md text-on-surface">{activeSchool.name}</p>
        <p className="mt-[2px] truncate font-mono text-mono-sm text-on-surface-variant">
          {schoolHostname(activeSchool.slug)}
        </p>
      </div>

      <nav aria-label="Admin navigation" className="flex flex-1 flex-col gap-xs overflow-y-auto px-md pb-md">
        <p className="px-sm pb-xs pt-sm font-label text-label-sm uppercase text-on-surface-variant">
          Workspace
        </p>
        <NavLink
          to="/admin"
          end
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-sm rounded-xl px-md py-sm font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isActive
                ? 'bg-primary text-on-primary shadow-md shadow-primary/15'
                : 'text-on-surface hover:bg-surface-container-low'
            }`
          }
        >
          <IconOverview className="h-[18px] w-[18px]" />
          Overview
        </NavLink>

        <p className="px-sm pb-xs pt-lg font-label text-label-sm uppercase text-on-surface-variant">
          Setup
        </p>
        {SETUP_LINKS.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-sm rounded-xl px-md py-sm font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive
                    ? 'bg-primary text-on-primary shadow-md shadow-primary/15'
                    : 'text-on-surface hover:bg-surface-container-low'
                }`
              }
            >
              <Icon className="h-[18px] w-[18px]" />
              {item.label}
            </NavLink>
          )
        })}

        <p className="px-sm pb-xs pt-lg font-label text-label-sm uppercase text-on-surface-variant">
          School
        </p>
        {CORE_LINKS.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-sm rounded-xl px-md py-sm font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive
                    ? 'bg-primary text-on-primary shadow-md shadow-primary/15'
                    : 'text-on-surface hover:bg-surface-container-low'
                }`
              }
            >
              <Icon className="h-[18px] w-[18px]" />
              {item.label}
            </NavLink>
          )
        })}

        {PAID_MODULE_LINKS.filter(
          (item) => item.module && activeSchool.modules?.[item.module],
        ).map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-sm rounded-xl px-md py-sm font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive
                    ? 'bg-primary text-on-primary shadow-md shadow-primary/15'
                    : 'text-on-surface hover:bg-surface-container-low'
                }`
              }
            >
              <Icon className="h-[18px] w-[18px]" />
              {item.label}
            </NavLink>
          )
        })}
      </nav>

      <div className="border-t border-outline-variant/70 p-md">
        <div className="flex items-center gap-sm">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-container-high font-label text-label-sm text-primary"
            aria-hidden="true"
          >
            {initialsOf(user?.name ?? '')}
          </span>
          <div className="min-w-0">
            <p className="truncate font-label text-label-md text-on-surface">{user?.name}</p>
            <p className="truncate font-body text-body-sm text-on-surface-variant">{user?.email}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export function AdminLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { activeSchool, user, logout } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  useEffect(() => {
    if (!mobileOpen) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [mobileOpen])

  useEffect(() => {
    if (!userMenuOpen) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setUserMenuOpen(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [userMenuOpen])

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } finally {
      setLoggingOut(false)
    }
  }

  if (!activeSchool) return null

  return (
    <div className="flex min-h-screen bg-surface-container-low/60 selection:bg-surface-container-high selection:text-primary">
      {/* Desktop sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-outline-variant/70 bg-surface lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 bg-primary/40 backdrop-blur-[2px]"
          />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface shadow-2xl shadow-primary/20">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-md top-lg z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border border-outline-variant text-primary hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <IconClose className="h-4 w-4" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-md border-b border-outline-variant/70 bg-surface/95 px-md backdrop-blur-sm md:px-xl">
          <div className="flex min-w-0 items-center gap-sm md:gap-md">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-outline-variant text-primary hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden"
            >
              <IconMenu className="h-5 w-5" />
            </button>
            <Link
              to="/"
              className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden"
              aria-label="SAM — School Administration Manager"
            >
              <Logo compact />
            </Link>
            <p className="hidden min-w-0 items-center gap-sm font-label text-label-md text-on-surface-variant lg:flex">
              <span className="truncate text-on-surface">{activeSchool.name}</span>
              <span aria-hidden="true" className="text-outline">
                /
              </span>
              <span className="text-on-surface-variant">{pageLabelFor(location.pathname)}</span>
            </p>
          </div>

          <div className="flex items-center gap-sm">
            <NotificationBell />
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((open) => !open)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-sm rounded-full border border-outline-variant bg-surface py-[5px] pl-[5px] pr-md transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
              <span
                className="flex h-8 w-8 items-center justify-center rounded-full bg-primary font-label text-label-sm text-on-primary"
                aria-hidden="true"
              >
                {initialsOf(user?.name ?? '')}
              </span>
              <span className="hidden max-w-[140px] truncate font-label text-label-md text-on-surface sm:block">
                {user?.name}
              </span>
            </button>

            {userMenuOpen && (
              <>
                <button
                  type="button"
                  aria-label="Close user menu"
                  tabIndex={-1}
                  onClick={() => setUserMenuOpen(false)}
                  className="fixed inset-0 z-10 cursor-default"
                />
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-sm w-60 overflow-hidden rounded-xl border border-outline-variant/80 bg-surface p-xs shadow-xl shadow-primary/10"
                >
                  <div className="px-md py-sm">
                    <p className="truncate font-label text-label-md text-on-surface">{user?.name}</p>
                    <p className="truncate font-body text-body-sm text-on-surface-variant">
                      {user?.email}
                    </p>
                  </div>
                  <Link
                    to="/onboarding"
                    role="menuitem"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex w-full items-center gap-sm rounded-lg px-md py-sm font-label text-label-md text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    Onboarding checklist
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    disabled={loggingOut}
                    className="flex w-full items-center gap-sm rounded-lg px-md py-sm text-left font-label text-label-md text-error transition-colors duration-150 hover:bg-error/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                  >
                    {loggingOut ? 'Logging out…' : 'Log out'}
                  </button>
                </div>
              </>
            )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-md py-lg md:px-xl md:py-xl">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
