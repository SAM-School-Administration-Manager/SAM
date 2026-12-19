import { Link } from 'react-router-dom'
import heroImg from '../../assets/hero.jpg'
import { BrandMark } from '../Brand'

export function LandingHero() {
  return (
    <section className="mx-auto w-full max-w-6xl px-lg pb-3xl pt-lg md:px-xl md:pb-section md:pt-xl">
      <div className="grid grid-cols-1 items-center gap-2xl lg:grid-cols-12 lg:gap-xl">
        {/* Left column: display copy & CTA */}
        <div className="flex flex-col items-start gap-lg lg:col-span-6">
          <h1 className="font-display text-display-lg-mobile text-balance text-on-surface md:text-display-lg">
            Give your school a <span className="text-accent">digital home</span> families trust.
          </h1>

          <p className="max-w-prose text-pretty font-body text-body-lg text-on-surface-variant">
            SAM lets any school publish a welcoming website, manage admissions forms, and share
            term updates from one calm workspace—no web agency required.
          </p>

          <div className="flex flex-wrap items-center gap-xl pt-sm">
            <Link
              to="/signup"
              className="inline-flex h-12 items-center justify-center gap-sm rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <span>Launch your school portal</span>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path
                  d="M3.75 9H14.25M14.25 9L9.75 4.5M14.25 9L9.75 13.5"
                  stroke="#181E4B"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
          </div>
        </div>

        {/* Right column: framed portrait & status card */}
        <div className="relative flex justify-center lg:col-span-6 lg:justify-end">
          <div className="relative w-full max-w-md">
            {/* Subtle marigold offset corner frame */}
            <div
              className="absolute -right-md -top-md -z-10 hidden h-full w-full rounded-2xl border-2 border-secondary/40 sm:block"
              aria-hidden="true"
            />

            <div className="aspect-[3/4] overflow-hidden rounded-2xl bg-surface-container-high shadow-2xl shadow-primary/10">
              <img
                src={heroImg}
                alt="School administrator holding an orange admissions folder"
                className="h-full w-full object-cover object-top"
              />
            </div>

            {/* Anchored school preview pill */}
            <div className="absolute -bottom-md -left-lg hidden max-w-xs items-center gap-md rounded-2xl border border-outline-variant/70 bg-surface p-md shadow-xl shadow-primary/10 sm:flex">
              <BrandMark className="h-11 w-11" />
              <div className="flex flex-col">
                <div className="flex items-center gap-xs">
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-full bg-success"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-mono-sm text-on-surface">
                    oakridgeprep.edu
                  </span>
                </div>
                <span className="font-body text-body-sm tabular-nums text-on-surface-variant">
                  Fall admissions open • 142 inquiries
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
