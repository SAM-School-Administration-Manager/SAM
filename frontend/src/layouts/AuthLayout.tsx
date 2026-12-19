import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../components/Brand'

export const authActionLinkClass =
  'inline-flex items-center justify-center gap-xs rounded-full border border-primary/80 bg-surface px-lg py-sm font-label text-label-md text-primary transition-colors duration-150 hover:bg-primary hover:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2'

type AuthLayoutProps = {
  children: ReactNode
  action?: ReactNode
  width?: string
}

export function AuthLayout({ children, action, width = 'max-w-lg' }: AuthLayoutProps) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip selection:bg-surface-container-high selection:text-primary">
      {/* Warm organic cream backdrop on top-right */}
      <div
        className="pointer-events-none absolute right-0 top-0 -z-10 h-[700px] w-full max-w-3xl overflow-hidden"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 760 720"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full object-cover object-right-top"
        >
          <path
            d="M126.5 0H760V690.5C642 706 541 642 479 583C406 513.5 349 524 261 487.5C157.5 444.5 144 328 119 231C97.5 147.5 42 54 126.5 0Z"
            fill="#FFF1DA"
          />
        </svg>
      </div>

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-md px-lg py-lg md:px-xl">
        <Link
          to="/"
          className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label="SAM — School Administration Manager"
        >
          <Logo compact />
        </Link>
        {action}
      </header>

      <main className="flex flex-1 items-center justify-center px-lg py-2xl md:px-xl">
        <div className={`relative w-full ${width}`}>
          {/* Subtle marigold offset corner frame */}
          <div
            className="absolute -right-sm -top-sm -z-10 hidden h-full w-full rounded-2xl border-2 border-secondary/40 sm:block"
            aria-hidden="true"
          />

          <div className="rounded-2xl border border-outline-variant/70 bg-surface p-xl shadow-xl shadow-primary/10 md:p-2xl">
            {children}
          </div>
        </div>
      </main>

      <footer className="px-lg py-lg text-center font-body text-body-sm text-on-surface-variant md:px-xl">
        © 2026 SAM — School Administration Manager
      </footer>
    </div>
  )
}

export function BackToHomeLink() {
  return (
    <Link to="/" className={authActionLinkClass}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M10 3.5L5.5 8L10 12.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      Back to home
    </Link>
  )
}
