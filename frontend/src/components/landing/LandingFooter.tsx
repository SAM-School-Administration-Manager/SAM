import { Link } from 'react-router-dom'
import { Logo } from '../Brand'

const FOOTER_LINKS = [
  { href: '#capabilities', label: 'Capabilities' },
  { href: '#school-sites', label: 'School Sites' },
  { href: '#how-it-works', label: 'How it Works' },
]

export function LandingFooter() {
  return (
    <footer className="mx-auto mt-xl w-full max-w-6xl border-t border-outline-variant/60 px-lg pb-xl pt-2xl md:px-xl">
      <div className="flex flex-col justify-between gap-lg pb-xl md:flex-row md:items-center">
        <div className="flex flex-col gap-sm">
          <div className="inline-flex items-center">
            <Logo />
          </div>
          <p className="max-w-sm font-body text-body-sm text-on-surface-variant">
            Helping schools manage portals, admissions, calendars, and student fees from one calm
            workspace.
          </p>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-xl">
          {FOOTER_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="font-label text-label-md text-on-surface-variant transition-colors duration-150 hover:text-primary"
            >
              {link.label}
            </a>
          ))}
          <Link
            to="/pricing"
            className="font-label text-label-md text-on-surface-variant transition-colors duration-150 hover:text-primary"
          >
            Pricing
          </Link>
          <Link
            to="/login"
            className="font-label text-label-md text-on-surface-variant transition-colors duration-150 hover:text-primary"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="font-label text-label-md text-on-surface-variant transition-colors duration-150 hover:text-primary"
          >
            Get started
          </Link>
        </nav>
      </div>

      <div className="flex flex-col items-center justify-between gap-md border-t border-outline-variant/60 pt-lg sm:flex-row">
        <span className="font-body text-body-sm text-on-surface-variant">
          © 2026 SAM — School Administration Manager
        </span>
        <span className="font-mono text-mono-sm text-on-surface-variant">
          Built for schools, not agencies.
        </span>
      </div>
    </footer>
  )
}
