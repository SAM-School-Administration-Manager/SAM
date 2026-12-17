export function LandingCapabilities() {
  return (
    <section
      id="capabilities"
      className="mx-auto w-full max-w-6xl px-lg py-2xl md:px-xl md:py-3xl"
    >
      <div className="mb-2xl flex flex-col justify-between gap-lg md:flex-row md:items-end">
        <div className="flex max-w-xl flex-col gap-sm">
          <h2 className="font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-lg">
            Everything your school office publishes
          </h2>
        </div>
        <p className="max-w-sm text-pretty font-body text-body-md text-on-surface-variant">
          Built for daily registrar and bursar workflows—handle admissions, school fees, and
          family updates in one place.
        </p>
      </div>

      <div className="flex flex-col gap-lg">
        {/* Top row: 2 featured 6-column bento cards */}
        <div className="grid grid-cols-1 items-stretch gap-lg lg:grid-cols-12">
          {/* Featured card 1: Admissions portals */}
          <article className="flex flex-col justify-between gap-xl rounded-2xl border border-secondary/20 bg-surface-container-high p-xl lg:col-span-6">
            <div className="flex flex-col gap-md">
              {/* Bespoke SVG: school admissions folio with wax seal */}
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-surface shadow-sm">
                <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
                  <rect
                    x="7"
                    y="5"
                    width="22"
                    height="30"
                    rx="4"
                    fill="#FFFDF9"
                    stroke="#181E4B"
                    strokeWidth="2.2"
                  />
                  <path
                    d="M13 13H23M13 19H21M13 25H18"
                    stroke="#181E4B"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <circle cx="28" cy="28" r="7" fill="#F1A501" stroke="#181E4B" strokeWidth="2" />
                  <path
                    d="M25.2 28L27.2 30L31 26"
                    stroke="#181E4B"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <h3 className="font-headline text-headline-sm text-on-surface">Admissions Portals</h3>
              <p className="text-pretty font-body text-body-md text-on-surface-variant">
                Collect student applications, guardian contacts, and transfer records in
                structured online forms without PDFs.
              </p>
            </div>

            {/* Live mini-preview */}
            <div className="flex items-center justify-between gap-md rounded-xl border border-outline-variant/80 bg-surface p-md">
              <div className="flex flex-col">
                <span className="font-label text-label-md text-on-surface">
                  Grade 9 Inquiry • Fall 2026
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant">
                  142 submissions
                </span>
              </div>
              <span className="rounded-full bg-surface-container-high px-sm py-xs font-label text-label-sm text-primary">
                Open
              </span>
            </div>
          </article>

          {/* Featured card 2: Tuition & school fees (lifted with terracotta corner accent) */}
          <div className="relative flex lg:col-span-6">
            <div
              className="absolute -bottom-sm -right-sm -z-10 hidden h-20 w-20 rounded-2xl bg-coral-decor sm:block"
              aria-hidden="true"
            />
            <article className="flex w-full flex-col justify-between gap-xl rounded-2xl border border-outline-variant/70 bg-surface p-xl shadow-xl shadow-primary/10">
              <div className="flex flex-col gap-md">
                {/* Bespoke SVG: tuition receipt & payment shield */}
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-container-high">
                  <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
                    <rect
                      x="6"
                      y="10"
                      width="28"
                      height="20"
                      rx="4"
                      fill="#FFFDF9"
                      stroke="#181E4B"
                      strokeWidth="2.2"
                    />
                    <path d="M6 16H34" stroke="#181E4B" strokeWidth="2.2" />
                    <rect x="11" y="21" width="9" height="4" rx="1.5" fill="#F1A501" />
                    <circle cx="28" cy="23" r="3" fill="#DF6951" />
                  </svg>
                </div>
                <h3 className="font-headline text-headline-sm text-on-surface">
                  Tuition &amp; School Fees
                </h3>
                <p className="text-pretty font-body text-body-md text-on-surface-variant">
                  Handle student school fees, activity dues, and campus payments directly through
                  the platform with automated family receipts.
                </p>
              </div>

              {/* Live mini-preview */}
              <div className="flex items-center justify-between gap-md rounded-xl border border-outline-variant/80 bg-surface-container-low p-md">
                <div className="flex flex-col">
                  <span className="font-label text-label-md text-on-surface">
                    Fall Term Tuition &amp; Fees
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                    96% collected • Auto-receipts
                  </span>
                </div>
                <span className="rounded-full bg-surface-container-high px-sm py-xs font-label text-label-sm text-success">
                  Active
                </span>
              </div>
            </article>
          </div>
        </div>

        {/* Bottom row: 3 equal 4-column cards */}
        <div className="grid grid-cols-1 items-stretch gap-lg md:grid-cols-3">
          {/* Term calendars */}
          <article className="flex flex-col gap-md rounded-2xl border border-outline-variant bg-surface-container-low p-lg">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-surface-container-high">
              <svg width="36" height="36" viewBox="0 0 40 40" fill="none" aria-hidden="true">
                <rect
                  x="6"
                  y="9"
                  width="28"
                  height="25"
                  rx="5"
                  fill="#FFFDF9"
                  stroke="#181E4B"
                  strokeWidth="2.2"
                />
                <path d="M6 16H34" stroke="#181E4B" strokeWidth="2.2" />
                <path
                  d="M13 6V11M27 6V11"
                  stroke="#181E4B"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <rect x="22" y="20" width="7" height="7" rx="2" fill="#DF6951" />
                <circle cx="14" cy="23.5" r="2.2" fill="#F1A501" />
              </svg>
            </div>
            <h3 className="font-title text-title-lg text-on-surface">Term Calendars</h3>
            <p className="text-pretty font-body text-body-sm text-on-surface-variant">
              Publish exam schedules, parent-teacher evenings, and term breaks that sync straight
              to family calendars.
            </p>
          </article>

          {/* Staff directories */}
          <article className="flex flex-col gap-md rounded-2xl border border-outline-variant bg-surface-container-low p-lg">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-surface-container-high">
              <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
                <rect
                  x="5"
                  y="8"
                  width="26"
                  height="20"
                  rx="4"
                  fill="#FFFDF9"
                  stroke="#181E4B"
                  strokeWidth="2"
                />
                <circle cx="13" cy="16" r="3.2" fill="#F1A501" stroke="#181E4B" strokeWidth="1.8" />
                <path
                  d="M8.5 24C9.2 21.5 11 20.5 13 20.5C15 20.5 16.8 21.5 17.5 24"
                  stroke="#181E4B"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <path
                  d="M21 14.5H27M21 19H26M21 23.5H24.5"
                  stroke="#181E4B"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <h3 className="font-title text-title-lg text-on-surface">Staff Directories</h3>
            <p className="text-pretty font-body text-body-sm text-on-surface-variant">
              Keep department heads, homeroom teachers, and office hours accurate without editing
              raw HTML.
            </p>
          </article>

          {/* Parent notices */}
          <article className="flex flex-col gap-md rounded-2xl border border-outline-variant bg-surface-container-low p-lg">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-surface-container-high">
              <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
                <path
                  d="M10 22V16C10 11.58 13.58 8 18 8C22.42 8 26 11.58 26 16V22L28.5 25H7.5L10 22Z"
                  fill="#FFFDF9"
                  stroke="#181E4B"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path
                  d="M15.5 26C16 27.4 17 28.2 18 28.2C19 28.2 20 27.4 20.5 26"
                  stroke="#181E4B"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="25.5" cy="10.5" r="3.5" fill="#DF6951" stroke="#FFFDF9" strokeWidth="1.5" />
              </svg>
            </div>
            <h3 className="font-title text-title-lg text-on-surface">Parent Notices</h3>
            <p className="text-pretty font-body text-body-sm text-on-surface-variant">
              Post snow-day alerts, bus route updates, and weekly newsletters to your homepage in
              seconds.
            </p>
          </article>
        </div>
      </div>
    </section>
  )
}
