const ADVANTAGES = [
  {
    number: '01',
    label: 'NO AGENCY BILLS',
    title: 'Publish in minutes',
    body: 'Front-office staff update pages, notices, and calendars directly without writing code.',
  },
  {
    number: '02',
    label: 'CUSTOM OR SUBDOMAIN',
    title: 'Instant school address',
    body: 'Connect your own school domain or launch immediately on an automatic SAM subdomain.',
  },
  {
    number: '03',
    label: 'FEES & ADMISSIONS',
    title: 'Unified office payments',
    body: 'Collect tuition, activity dues, and admissions forms with automated family receipts.',
  },
  {
    number: '04',
    label: 'SCOPED ACCESS',
    title: 'Role-based permissions',
    body: 'Give registrars, bursars, and department leads clean access to only what they manage.',
  },
]

export function LandingWhySam() {
  return (
    <section id="why-sam" className="mx-auto w-full max-w-6xl px-lg py-2xl md:px-xl">
      <div className="relative grid grid-cols-1 items-start gap-2xl overflow-hidden rounded-2xl bg-primary p-xl text-on-primary md:p-3xl lg:grid-cols-12">
        <div
          className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-white/5"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col gap-md lg:col-span-5">
          <h2 className="font-headline text-headline-lg-mobile text-balance text-on-primary md:text-headline-lg">
            Built for calm, reliable school operations.
          </h2>
          <p className="text-pretty font-body text-body-md text-on-primary/80">
            No agency retainers, no broken PDFs, and no waiting on outside contractors to update
            term dates or collect school fees.
          </p>
        </div>

        <div className="relative z-10 grid grid-cols-1 gap-md sm:grid-cols-2 lg:col-span-7">
          {ADVANTAGES.map((item) => (
            <article
              key={item.number}
              className="flex flex-col gap-xs rounded-xl border border-white/15 bg-white/10 p-lg"
            >
              <span className="font-mono text-mono-sm text-secondary">
                {item.number} • {item.label}
              </span>
              <h3 className="font-title text-title-md text-on-primary">{item.title}</h3>
              <p className="text-pretty font-body text-body-sm text-on-primary/80">{item.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
