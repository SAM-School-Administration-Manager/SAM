import { useState } from 'react'
import maplegroveImg from '../../assets/maplegrove.jpg'
import oakridgeImg from '../../assets/oakridge.jpg'

type SchoolKey = 'oakridge' | 'maple'

const TABS: { key: SchoolKey; label: string }[] = [
  { key: 'oakridge', label: 'Oakridge Prep' },
  { key: 'maple', label: 'Maple Grove K–8' },
]

function LockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect
        x="3"
        y="7"
        width="10"
        height="7"
        rx="2"
        fill="#15803D"
        fillOpacity="0.15"
        stroke="#15803D"
        strokeWidth="1.5"
      />
      <path
        d="M5.5 7V5C5.5 3.62 6.62 2.5 8 2.5C9.38 2.5 10.5 3.62 10.5 5V7"
        stroke="#15803D"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

function SiteAddressBar({ domain }: { domain: string }) {
  return (
    <div className="flex items-center justify-between gap-sm rounded-lg border border-outline-variant bg-surface px-md py-sm">
      <div className="flex min-w-0 items-center gap-sm">
        <LockIcon />
        <span className="truncate font-mono text-mono-sm text-on-surface">https://{domain}</span>
      </div>
      <span className="shrink-0 font-label text-label-sm uppercase tracking-wider text-success">
        Live
      </span>
    </div>
  )
}

function FeatureTag({ children }: { children: string }) {
  return (
    <span className="rounded-full border border-outline-variant bg-surface px-md py-xs font-label text-label-sm text-on-surface-variant">
      {children}
    </span>
  )
}

export function LandingSchoolSites() {
  const [activeSchool, setActiveSchool] = useState<SchoolKey>('oakridge')

  return (
    <section
      id="school-sites"
      className="mx-auto w-full max-w-6xl px-lg py-2xl md:px-xl md:py-3xl"
    >
      <div className="mb-2xl flex flex-col justify-between gap-lg md:flex-row md:items-end">
        <div className="flex max-w-xl flex-col gap-sm">
          <h2 className="font-headline text-headline-lg-mobile text-balance text-on-surface md:text-headline-lg">
            One system, every school&apos;s own identity
          </h2>
        </div>

        <div
          className="inline-flex max-w-full items-center gap-xs self-start overflow-x-auto rounded-full border border-outline-variant bg-surface-container p-xs md:self-auto"
          role="tablist"
          aria-label="Example school websites"
        >
          {TABS.map((tab) => {
            const isActive = activeSchool === tab.key
            return (
              <button
                key={tab.key}
                id={`tab-${tab.key}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`panel-${tab.key}`}
                onClick={() => setActiveSchool(tab.key)}
                className={`whitespace-nowrap rounded-full px-md py-sm font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:px-lg ${
                  isActive
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Panel 1: Oakridge Prep */}
      <div
        id="panel-oakridge"
        role="tabpanel"
        aria-labelledby="tab-oakridge"
        hidden={activeSchool !== 'oakridge'}
        className="rounded-2xl border border-outline-variant bg-surface-container-low p-lg shadow-xl shadow-primary/5 md:p-xl"
      >
        <div className="grid grid-cols-1 items-center gap-xl lg:grid-cols-12">
          <div className="flex flex-col gap-md lg:col-span-7">
            <SiteAddressBar domain="oakridgeprep.edu" />
            <div className="aspect-[4/3] overflow-hidden rounded-xl bg-surface-container">
              <img
                src={oakridgeImg}
                alt="Brick school campus building with a green lawn"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="flex flex-col gap-lg lg:col-span-5">
            <div className="flex flex-col gap-xs">
              <span className="font-label text-label-sm uppercase text-accent">
                HIGH SCHOOL • 680 STUDENTS
              </span>
              <h3 className="font-headline text-headline-md text-on-surface">
                Oakridge Preparatory
              </h3>
              <p className="text-pretty font-body text-body-md text-on-surface-variant">
                Replaced an outdated PDF-only website with a searchable course catalog, online
                tuition inquiry form, and live athletics schedule.
              </p>
            </div>

            <div className="flex flex-wrap gap-sm">
              <FeatureTag>Course Catalog</FeatureTag>
              <FeatureTag>Admissions Form</FeatureTag>
              <FeatureTag>Athletics Calendar</FeatureTag>
            </div>

            <div className="grid grid-cols-2 gap-md border-t border-outline-variant pt-sm">
              <div className="flex flex-col gap-xs">
                <span className="font-headline text-headline-sm tabular-nums text-on-surface">
                  4 days
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  From setup to live .edu
                </span>
              </div>
              <div className="flex flex-col gap-xs">
                <span className="font-headline text-headline-sm tabular-nums text-on-surface">
                  1,240
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  Parent portal subscribers
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Panel 2: Maple Grove K-8 */}
      <div
        id="panel-maple"
        role="tabpanel"
        aria-labelledby="tab-maple"
        hidden={activeSchool !== 'maple'}
        className="rounded-2xl border border-outline-variant bg-surface-container-low p-lg shadow-xl shadow-primary/5 md:p-xl"
      >
        <div className="grid grid-cols-1 items-center gap-xl lg:grid-cols-12">
          <div className="flex flex-col gap-md lg:col-span-7">
            <SiteAddressBar domain="maplegrove.edu" />
            <div className="aspect-[4/3] overflow-hidden rounded-xl bg-surface-container">
              <img
                src={maplegroveImg}
                alt="Teacher leading a class of students in a classroom"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="flex flex-col gap-lg lg:col-span-5">
            <div className="flex flex-col gap-xs">
              <span className="font-label text-label-sm uppercase text-accent">
                ELEMENTARY &amp; MIDDLE • 410 STUDENTS
              </span>
              <h3 className="font-headline text-headline-md text-on-surface">
                Maple Grove K–8
              </h3>
              <p className="text-pretty font-body text-body-md text-on-surface-variant">
                Gives families one clear place for weekly lunch menus, field trip permission
                slips, and bilingual morning announcements.
              </p>
            </div>

            <div className="flex flex-wrap gap-sm">
              <FeatureTag>Lunch Menus</FeatureTag>
              <FeatureTag>Permission Slips</FeatureTag>
              <FeatureTag>Bilingual Notices</FeatureTag>
            </div>

            <div className="grid grid-cols-2 gap-md border-t border-outline-variant pt-sm">
              <div className="flex flex-col gap-xs">
                <span className="font-headline text-headline-sm tabular-nums text-on-surface">
                  2 days
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  From setup to live .edu
                </span>
              </div>
              <div className="flex flex-col gap-xs">
                <span className="font-headline text-headline-sm tabular-nums text-on-surface">
                  94%
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  Digital form completion
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
