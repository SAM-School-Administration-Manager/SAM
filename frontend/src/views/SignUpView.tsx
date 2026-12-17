import { Logo } from '../components/Brand'

export function SignUpView() {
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
        <a
          href="#/"
          className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label="SAM — School Administration Manager"
        >
          <Logo compact />
        </a>

        <a
          href="#/"
          className="inline-flex items-center justify-center gap-xs rounded-full border border-primary/80 bg-surface px-lg py-sm font-label text-label-md text-primary transition-colors duration-150 hover:bg-primary hover:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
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
        </a>
      </header>

      <main className="flex flex-1 items-center justify-center px-lg py-2xl md:px-xl">
        <div className="relative w-full max-w-lg">
          {/* Subtle marigold offset corner frame */}
          <div
            className="absolute -right-sm -top-sm -z-10 hidden h-full w-full rounded-2xl border-2 border-secondary/40 sm:block"
            aria-hidden="true"
          />

          <div className="rounded-2xl border border-outline-variant/70 bg-surface p-xl shadow-xl shadow-primary/10 md:p-2xl">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-container-high">
              {/* Bespoke SVG: school house */}
              <svg width="32" height="32" viewBox="0 0 40 40" fill="none" aria-hidden="true">
                <path
                  d="M20 6L34 13V34H6V13L20 6Z"
                  fill="#FFFDF9"
                  stroke="#181E4B"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                <path
                  d="M14 34V23H26V34"
                  stroke="#181E4B"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                <circle cx="20" cy="16" r="2.4" fill="#F1A501" />
              </svg>
            </div>

            <p className="mt-lg font-label text-label-sm uppercase text-accent">Sign up</p>
            <h1 className="mt-xs font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-md">
              Create your school&apos;s SAM account
            </h1>
            <p className="mt-sm text-pretty font-body text-body-md text-on-surface-variant">
              Sign up isn&apos;t implemented yet. Soon you&apos;ll be able to choose a layout,
              connect your school domain, and launch your school portal in minutes.
            </p>

            <p className="mt-lg flex items-center gap-sm rounded-xl border border-outline-variant/80 bg-surface-container-low px-md py-sm font-body text-body-sm text-on-surface-variant">
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-full bg-secondary"
                aria-hidden="true"
              />
              Sign up — coming soon
            </p>

            <div className="mt-xl flex flex-wrap items-center gap-md">
              <a
                href="#/"
                className="inline-flex h-12 items-center justify-center gap-sm rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                Back to home
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <path
                    d="M3.75 9H14.25M14.25 9L9.75 4.5M14.25 9L9.75 13.5"
                    stroke="#181E4B"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </a>
            </div>
          </div>
        </div>
      </main>

      <footer className="px-lg py-lg text-center font-body text-body-sm text-on-surface-variant md:px-xl">
        © 2026 SAM — School Administration Manager
      </footer>
    </div>
  )
}
