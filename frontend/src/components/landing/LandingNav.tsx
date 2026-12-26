import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../Brand'
import { IconClose, IconMenu } from '../icons'

const NAV_LINKS = [
  { href: '#capabilities', label: 'Capabilities' },
  { href: '#school-sites', label: 'School Sites' },
  { href: '#how-it-works', label: 'How it Works' },
]

export function LandingNav() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="mx-auto flex w-full max-w-6xl flex-col gap-md px-lg py-lg md:px-xl">
      <div className="flex items-center justify-between gap-sm md:gap-md">
        <Link
          to="/"
          className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label="SAM — School Administration Manager"
        >
          <Logo compact />
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-xl md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="font-label text-label-md text-on-surface transition-colors duration-150 hover:text-accent"
            >
              {link.label}
            </a>
          ))}
          <Link
            to="/pricing"
            className="font-label text-label-md text-on-surface transition-colors duration-150 hover:text-accent"
          >
            Pricing
          </Link>
        </nav>

        <div className="flex items-center gap-sm md:gap-md">
          <Link
            to="/login"
            className="hidden font-label text-label-md text-on-surface transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:inline-flex"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="hidden items-center justify-center rounded-full border border-primary/80 bg-surface px-lg py-sm font-label text-label-md text-primary transition-colors duration-150 hover:bg-primary hover:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:inline-flex"
          >
            Get started
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-outline-variant text-primary transition-colors duration-150 hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 md:hidden"
          >
            {menuOpen ? <IconClose className="h-5 w-5" /> : <IconMenu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          id="mobile-nav"
          aria-label="Mobile navigation"
          className="flex flex-col gap-xs rounded-xl border border-outline-variant bg-surface p-md shadow-xl shadow-primary/5 md:hidden"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className="rounded-md px-md py-sm font-label text-label-md text-on-surface transition-colors duration-150 hover:bg-surface-container-low hover:text-accent"
            >
              {link.label}
            </a>
          ))}
          <Link
            to="/pricing"
            onClick={() => setMenuOpen(false)}
            className="rounded-md px-md py-sm font-label text-label-md text-on-surface transition-colors duration-150 hover:bg-surface-container-low hover:text-accent"
          >
            Pricing
          </Link>
          <Link
            to="/login"
            onClick={() => setMenuOpen(false)}
            className="rounded-md px-md py-sm font-label text-label-md text-on-surface transition-colors duration-150 hover:bg-surface-container-low hover:text-accent"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            onClick={() => setMenuOpen(false)}
            className="mt-xs inline-flex items-center justify-center rounded-full bg-secondary px-lg py-sm font-label text-label-md text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:hidden"
          >
            Get started
          </Link>
        </nav>
      )}
    </header>
  )
}
