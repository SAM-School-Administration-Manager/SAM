export function LandingHowItWorks() {
  return (
    <section
      id="how-it-works"
      className="mx-auto w-full max-w-6xl px-lg py-2xl md:px-xl md:py-3xl"
    >
      <div className="mb-2xl flex flex-col justify-between gap-lg md:flex-row md:items-end">
        <div className="flex max-w-xl flex-col gap-sm">
          <h2 className="font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-lg">
            Launch your school portal in three steps
          </h2>
        </div>
        <p className="max-w-sm text-pretty font-body text-body-md text-on-surface-variant">
          From choosing your layout to managing daily operations from the front office—no
          technical setup required.
        </p>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-lg md:grid-cols-3">
        {/* Step 1 */}
        <article className="flex flex-col gap-lg rounded-2xl border border-outline-variant bg-surface-container-low p-xl">
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-secondary/30 bg-surface-container-high">
              {/* Bespoke SVG: crest & color swatch */}
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 3L19 6V11.5C19 16.2 15.9 19.9 12 21C8.1 19.9 5 16.2 5 11.5V6L12 3Z"
                  fill="#F1A501"
                  fillOpacity="0.3"
                  stroke="#181E4B"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="11.5" r="2.5" fill="#181E4B" />
              </svg>
            </div>
            <span className="font-mono text-mono-sm text-on-surface-variant">Step 1</span>
          </div>
          <div className="flex flex-col gap-xs">
            <h3 className="font-title text-title-lg text-on-surface">
              Pick a layout for your design
            </h3>
            <p className="text-pretty font-body text-body-sm text-on-surface-variant">
              Choose a layout tailored for your school, upload your crest, and apply your house
              colors to generate your personalized school portal.
            </p>
          </div>
        </article>

        {/* Step 2 */}
        <article className="flex flex-col gap-lg rounded-2xl border border-outline-variant bg-surface p-xl shadow-lg shadow-primary/5">
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-coral-decor/30 bg-surface-container-high">
              {/* Bespoke SVG: domain globe */}
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle
                  cx="12"
                  cy="12"
                  r="8.5"
                  fill="#DF6951"
                  fillOpacity="0.2"
                  stroke="#181E4B"
                  strokeWidth="1.8"
                />
                <ellipse cx="12" cy="12" rx="3.8" ry="8.5" stroke="#181E4B" strokeWidth="1.8" />
                <path d="M4 12H20" stroke="#181E4B" strokeWidth="1.8" />
              </svg>
            </div>
            <span className="font-mono text-mono-sm text-on-surface-variant">Step 2</span>
          </div>
          <div className="flex flex-col gap-xs">
            <h3 className="font-title text-title-lg text-on-surface">Connect your school domain</h3>
            <p className="text-pretty font-body text-body-sm text-on-surface-variant">
              Link your custom school domain directly to your portal—or if you don&apos;t have one
              yet, SAM creates a dedicated subdomain for you automatically.
            </p>
          </div>
        </article>

        {/* Step 3 */}
        <article className="flex flex-col gap-lg rounded-2xl border border-outline-variant bg-surface-container-low p-xl">
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-surface-container-high">
              {/* Bespoke SVG: office workspace */}
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect
                  x="4"
                  y="6"
                  width="16"
                  height="12"
                  rx="3"
                  fill="#181E4B"
                  fillOpacity="0.1"
                  stroke="#181E4B"
                  strokeWidth="1.8"
                />
                <circle cx="9.5" cy="12" r="2" fill="#F1A501" stroke="#181E4B" strokeWidth="1.5" />
                <path
                  d="M13.5 10.5H17M13.5 13.5H16"
                  stroke="#181E4B"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <span className="font-mono text-mono-sm text-on-surface-variant">Step 3</span>
          </div>
          <div className="flex flex-col gap-xs">
            <h3 className="font-title text-title-lg text-on-surface">
              Manage your school from your office
            </h3>
            <p className="text-pretty font-body text-body-sm text-on-surface-variant">
              Update admissions forms, term calendars, staff directories, and parent notices right
              from your front-office workspace.
            </p>
          </div>
        </article>
      </div>
    </section>
  )
}
