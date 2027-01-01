import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Logo } from '../../components/Brand'
import { IconCheck } from '../../components/icons'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import { formatNaira } from '../../lib/money'
import type {
  BillingCycle,
  ModulePricingPublic,
  PlanPublic,
  PublicPlansResponse,
} from '../../lib/types'

const FAQ_ITEMS: Array<{ question: string; answer: string }> = [
  {
    question: 'What do new schools start on?',
    answer:
      'Every new school starts on an active free core workspace with no card required. You can set up your school profile, classes, students and staff, then add paid modules when you need them.',
  },
  {
    question: 'How does pay-per-module pricing work?',
    answer:
      'The core workspace is free. Each add-on module has its own price, shown on its card. Module prices currently displayed are placeholders awaiting final pricing configuration.',
  },
  {
    question: 'Is pricing per student?',
    answer:
      'Module prices are per school rather than per student. Student limits still apply to your workspace and are shown on your Billing page.',
  },
  {
    question: 'Which modules can I add?',
    answer:
      'Results, fees, announcements and admissions are available as add-on modules. The school website is included in the free core workspace. Module activation and billing are managed with SAM during rollout while final pricing is confirmed.',
  },
  {
    question: 'What happens if a payment is late?',
    answer:
      'For any paid billing, a missed renewal enters a 7-day grace period with writes still available. After the grace period the workspace becomes read-only: you can still view, export and pay, but publishing is paused. Your data is never deleted.',
  },
]

function formatModulePrice(module: ModulePricingPublic, cycle: BillingCycle): string {
  const price = cycle === 'TERM' ? module.pricePerTerm : module.pricePerYear
  if (price === 0) return 'Free'
  return formatNaira(price)
}

function studentLimitLabel(plan: PlanPublic): string {
  return plan.studentMax === null ? 'Unlimited students' : `Up to ${plan.studentMax} students`
}

export function PricingPage() {
  const [cycle, setCycle] = useState<BillingCycle>('TERM')

  const plansQuery = useQuery({
    queryKey: ['public-plans'],
    queryFn: () => apiFetch<PublicPlansResponse>('/public/plans', { auth: false }),
  })

  const corePlan = plansQuery.data?.corePlan
  const modules = [...(plansQuery.data?.modules ?? [])].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  )
  const pricingNote =
    plansQuery.data?.pricingNote ??
    'Module prices shown are placeholders awaiting final per-module pricing configuration.'

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip selection:bg-surface-container-high selection:text-primary">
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
        <nav aria-label="Pricing navigation" className="flex items-center gap-sm md:gap-lg">
          <Link
            to="/login"
            className="font-label text-label-md text-on-surface transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="inline-flex items-center justify-center rounded-full border border-primary/80 bg-surface px-lg py-sm font-label text-label-md text-primary transition-colors duration-150 hover:bg-primary hover:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            Get started
          </Link>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-2xl px-lg py-xl md:px-xl md:py-2xl">
        <section className="flex flex-col items-center gap-md text-center">
          <p className="font-label text-label-sm uppercase text-accent">Pricing</p>
          <h1 className="max-w-3xl font-display text-display-lg-mobile text-balance text-on-surface md:text-display-lg">
            Pay only for the modules your school needs
          </h1>
          <p className="max-w-2xl text-pretty font-body text-body-lg text-on-surface-variant">
            Start free with an active core school workspace. Add only the modules you use — each
            module is priced separately, with no flat per-school tier.
          </p>

          <div
            role="status"
            className="mt-sm flex max-w-2xl items-start gap-sm rounded-xl border border-accent/30 bg-surface-container-low px-md py-sm text-left font-body text-body-sm text-on-surface-variant"
          >
            <span
              className="mt-[6px] inline-block h-2 w-2 shrink-0 rounded-full bg-accent"
              aria-hidden="true"
            />
            <span>{pricingNote}</span>
          </div>
        </section>

        {plansQuery.isPending && (
          <section
            aria-label="Loading pricing"
            className="rounded-2xl border border-outline-variant/70 bg-surface p-xl text-center shadow-sm shadow-primary/5"
          >
            <p className="font-body text-body-md text-on-surface-variant">Loading pricing…</p>
          </section>
        )}

        {plansQuery.isError && (
          <div className="mx-auto flex max-w-xl flex-col items-stretch gap-sm">
            <Alert>
              <div className="flex flex-col gap-sm">
                <span>
                  {plansQuery.error instanceof ApiError
                    ? plansQuery.error.message
                    : 'Could not load pricing right now. Please try again.'}
                </span>
                <div>
                  <button
                    type="button"
                    onClick={() => void plansQuery.refetch()}
                    className="font-label text-label-md underline underline-offset-2"
                  >
                    Try again
                  </button>
                </div>
              </div>
            </Alert>
          </div>
        )}

        {plansQuery.data && corePlan && (
          <>
            <section
              aria-label="Core workspace"
              className="flex flex-col gap-md rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
            >
              <div className="flex flex-col gap-xs">
                <h2 className="font-headline text-headline-md text-on-surface">Core workspace</h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Included for every school — active immediately, with no expiry.
                </p>
              </div>
              <article
                aria-label={corePlan.name}
                className="flex flex-col gap-md rounded-2xl border border-primary/40 bg-surface-container-low p-lg md:flex-row md:items-center md:justify-between"
              >
                <div className="flex max-w-2xl flex-col gap-sm">
                  <div className="flex flex-wrap items-center gap-sm">
                    <h3 className="font-headline text-headline-sm text-on-surface">
                      {corePlan.name} core workspace
                    </h3>
                    <span className="rounded-full bg-success/10 px-md py-[2px] font-label text-label-sm text-success">
                      Active workspace
                    </span>
                  </div>
                  <p className="text-pretty font-body text-body-sm text-on-surface-variant">
                    {corePlan.description}
                  </p>
                  <ul className="flex flex-col gap-xs">
                    {[
                      studentLimitLabel(corePlan),
                      'No card required',
                      'Add modules only when you need them',
                    ].map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-sm font-body text-body-sm text-on-surface-variant"
                      >
                        <IconCheck className="mt-[3px] h-4 w-4 shrink-0 text-success" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex shrink-0 flex-col items-start gap-sm md:items-end">
                  <p className="font-headline text-headline-md text-on-surface">Free</p>
                  <Link
                    to="/signup"
                    className="inline-flex h-11 items-center justify-center rounded-full bg-secondary px-lg font-label text-label-md text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  >
                    Start free
                  </Link>
                </div>
              </article>
            </section>

            <div className="flex flex-col items-center gap-sm">
              <div
                role="group"
                aria-label="Billing cycle"
                className="inline-flex items-center gap-xs rounded-full border border-outline-variant/70 bg-surface p-xs shadow-sm shadow-primary/5"
              >
                <button
                  type="button"
                  aria-pressed={cycle === 'TERM'}
                  onClick={() => setCycle('TERM')}
                  className={`rounded-full px-lg py-sm font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    cycle === 'TERM'
                      ? 'bg-primary text-on-primary shadow-md shadow-primary/15'
                      : 'text-on-surface hover:bg-surface-container-low'
                  }`}
                >
                  Per term
                </button>
                <button
                  type="button"
                  aria-pressed={cycle === 'ANNUAL'}
                  onClick={() => setCycle('ANNUAL')}
                  className={`rounded-full px-lg py-sm font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    cycle === 'ANNUAL'
                      ? 'bg-primary text-on-primary shadow-md shadow-primary/15'
                      : 'text-on-surface hover:bg-surface-container-low'
                  }`}
                >
                  Per year
                </button>
              </div>
              <p className="font-body text-body-sm text-on-surface-variant">
                Module prices are placeholders. Billing periods and final prices are still being
                confirmed.
              </p>
            </div>

            <section aria-label="Modules" className="flex flex-col gap-md">
              <div className="flex flex-col gap-xs">
                <h2 className="font-headline text-headline-md text-on-surface">Add-on modules</h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Turn on only the modules your school uses. Each module is billed separately.
                </p>
              </div>
              <div className="grid grid-cols-1 items-stretch gap-lg md:grid-cols-2 xl:grid-cols-3">
                {modules.map((module) => {
                  const alternate =
                    cycle === 'TERM'
                      ? `or ${formatModulePrice(module, 'ANNUAL')} per year`
                      : `or ${formatModulePrice(module, 'TERM')} per term`
                  return (
                    <article
                      key={module.key}
                      aria-label={module.name}
                      className="flex flex-col gap-md rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5"
                    >
                      <div className="flex items-start justify-between gap-sm">
                        <div className="flex flex-col gap-xs">
                          <h3 className="font-headline text-headline-sm text-on-surface">
                            {module.name}
                          </h3>
                          <p className="text-pretty font-body text-body-sm text-on-surface-variant">
                            {module.description}
                          </p>
                        </div>
                        {module.isPlaceholder && (
                          <span className="shrink-0 rounded-full bg-surface-container-high px-sm py-[2px] font-label text-label-sm text-on-surface-variant">
                            Placeholder price
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col gap-[2px]">
                        <p className="font-headline text-headline-md text-on-surface">
                          {formatModulePrice(module, cycle)}
                          <span className="ml-1 font-body text-body-sm text-on-surface-variant">
                            /{cycle === 'TERM' ? 'term' : 'year'}
                          </span>
                        </p>
                        <p className="font-body text-body-sm text-on-surface-variant">{alternate}</p>
                      </div>

                      <ul className="flex flex-1 flex-col gap-xs">
                        {module.highlights.map((item) => (
                          <li
                            key={item}
                            className="flex items-start gap-sm font-body text-body-sm text-on-surface-variant"
                          >
                            <IconCheck className="mt-[3px] h-4 w-4 shrink-0 text-success" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>

                      <Link
                        to="/signup"
                        className="inline-flex h-11 w-full items-center justify-center rounded-full border border-primary/80 bg-surface px-lg font-label text-label-md text-primary transition-colors duration-150 hover:bg-primary hover:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                      >
                        Start with core workspace
                      </Link>
                    </article>
                  )
                })}
              </div>
            </section>

            <section aria-labelledby="faq-heading" className="flex flex-col gap-md">
              <h2 id="faq-heading" className="font-headline text-headline-md text-on-surface">
                Frequently asked questions
              </h2>
              <div className="flex flex-col divide-y divide-outline-variant/50 overflow-hidden rounded-2xl border border-outline-variant/70 bg-surface shadow-sm shadow-primary/5">
                {FAQ_ITEMS.map((item) => (
                  <details key={item.question} className="group px-lg py-md">
                    <summary className="cursor-pointer list-none font-label text-label-md text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                      <span className="inline-flex w-full items-center justify-between gap-md">
                        {item.question}
                        <span aria-hidden="true" className="text-on-surface-variant">
                          +
                        </span>
                      </span>
                    </summary>
                    <p className="mt-sm text-pretty font-body text-body-sm text-on-surface-variant">
                      {item.answer}
                    </p>
                  </details>
                ))}
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="mx-auto mt-xl w-full max-w-6xl border-t border-outline-variant/60 px-lg py-xl md:px-xl">
        <div className="flex flex-col items-center justify-between gap-md sm:flex-row">
          <div className="inline-flex items-center">
            <Logo />
          </div>
          <span className="font-body text-body-sm text-on-surface-variant">
            © 2026 SAM — School Administration Manager
          </span>
        </div>
      </footer>
    </div>
  )
}
