import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Logo } from '../../components/Brand'
import { IconCheck } from '../../components/icons'
import { Alert } from '../../components/ui/Alert'
import { ApiError, apiFetch } from '../../lib/api'
import { formatNaira } from '../../lib/money'
import type { BillingCycle, PlanPublic, PublicPlansResponse } from '../../lib/types'

const FAQ_ITEMS: Array<{ question: string; answer: string }> = [
  {
    question: 'Is there a free trial?',
    answer:
      'Yes. Every new school starts with a 14-day free trial with full access, no card required. When the trial ends, choose a plan to keep writing and publishing; your data is never deleted.',
  },
  {
    question: 'How does per-term billing work?',
    answer:
      'SAM is billed per school, per term. You create an invoice for the upcoming term and pay it online with Paystack or by bank transfer. There are no per-student charges hidden in your fee collection.',
  },
  {
    question: 'What is the annual discount?',
    answer:
      'Paying for a full year gives you 10 months for the price of 12 — two months free compared with paying term by term. The annual price is shown on every plan card.',
  },
  {
    question: 'Are SMS and WhatsApp credits included?',
    answer:
      'Paid plans include a monthly allowance of SMS/WhatsApp credits. Pass-through provider costs beyond the allowance are shown transparently in your usage — never bundled into surprise charges.',
  },
  {
    question: 'What happens if a payment is late?',
    answer:
      'If a renewal payment is missed, your school enters a 7-day grace period with writes still available. After the grace period the workspace becomes read-only: you can still view, export and pay, but publishing is paused. Your site stays up and your data is never deleted or held hostage.',
  },
  {
    question: 'Can I change or cancel my plan?',
    answer:
      'Yes. Upgrades take effect immediately. Downgrades are scheduled for the end of your current billing period so you keep what you paid for. You can cancel at period end from the billing page at any time.',
  },
]

function formatPlanPrice(plan: PlanPublic, cycle: BillingCycle): string {
  if (plan.isCustomPricing) return 'Custom pricing — contact us'
  const price = cycle === 'TERM' ? plan.pricePerTerm : plan.pricePerYear
  if (price === 0) return 'Free'
  return formatNaira(price)
}

function studentLimitLabel(plan: PlanPublic): string {
  return plan.studentMax === null ? 'Unlimited students' : `Up to ${plan.studentMax} students`
}

function planFeatureList(plan: PlanPublic): string[] {
  const items: string[] = [studentLimitLabel(plan)]
  if (plan.isCustomPricing && plan.pricePerTerm === 0) {
    items.push('Custom pricing agreed with SAM')
  }
  if (plan.features.customDomain) items.push('Custom domain')
  items.push(
    plan.features.feePayments
      ? 'Fee collection with Paystack'
      : 'Fee collection not included',
  )
  if (plan.features.branding) items.push('Your school branding')
  if (plan.features.smsCreditsAllowance > 0) {
    items.push(`${plan.features.smsCreditsAllowance.toLocaleString()} SMS/WhatsApp credits`)
  }
  items.push('All SAM modules included')
  return items
}

function planCtaLabel(plan: PlanPublic): string {
  if (plan.isCustomPricing) return 'Contact us'
  const price = plan.pricePerTerm
  if (price === 0) return 'Start free'
  return `Choose ${plan.name}`
}

export function PricingPage() {
  const [cycle, setCycle] = useState<BillingCycle>('TERM')

  const plansQuery = useQuery({
    queryKey: ['public-plans'],
    queryFn: () => apiFetch<PublicPlansResponse>('/public/plans', { auth: false }),
  })

  const plans = [...(plansQuery.data?.plans ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)
  const pricingNote =
    plansQuery.data?.pricingNote ??
    'Pricing is placeholder and awaiting final plan configuration.'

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
            Simple per-school pricing for every term
          </h1>
          <p className="max-w-2xl text-pretty font-body text-body-lg text-on-surface-variant">
            One flat subscription per school — not per student. Every paid plan includes all
            modules, with clear allowances for SMS, WhatsApp and custom domains.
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
            aria-label="Loading plans"
            className="rounded-2xl border border-outline-variant/70 bg-surface p-xl text-center shadow-sm shadow-primary/5"
          >
            <p className="font-body text-body-md text-on-surface-variant">Loading plans…</p>
          </section>
        )}

        {plansQuery.isError && (
          <div className="mx-auto flex max-w-xl flex-col items-stretch gap-sm">
            <Alert>
              <div className="flex flex-col gap-sm">
                <span>
                  {plansQuery.error instanceof ApiError
                    ? plansQuery.error.message
                    : 'Could not load plans right now. Please try again.'}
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

        {plansQuery.data && (
          <>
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
                Annual billing is 10-for-12 — two months free compared with paying per term.
              </p>
            </div>

            <section aria-label="Plans" className="grid grid-cols-1 items-stretch gap-lg md:grid-cols-2 xl:grid-cols-4">
              {plans.map((plan) => {
                const popular = plan.code === 'growth'
                const price = formatPlanPrice(plan, cycle)
                const isFree = !plan.isCustomPricing && plan.pricePerTerm === 0 && plan.pricePerYear === 0
                const alternate =
                  plan.isCustomPricing || isFree
                    ? null
                    : cycle === 'TERM'
                      ? `or ${formatPlanPrice(plan, 'ANNUAL')} per year`
                      : `or ${formatPlanPrice(plan, 'TERM')} per term`
                return (
                  <article
                    key={plan.id}
                    aria-label={plan.name}
                    className={`relative flex flex-col gap-md rounded-2xl border bg-surface p-lg shadow-sm shadow-primary/5 ${
                      popular
                        ? 'border-secondary/60 shadow-xl shadow-secondary/10'
                        : 'border-outline-variant/70'
                    }`}
                  >
                    {popular && (
                      <span className="absolute -top-sm left-lg rounded-full bg-secondary px-md py-[3px] font-label text-label-sm text-on-secondary shadow-sm">
                        Most popular
                      </span>
                    )}
                    <div className="flex flex-col gap-xs">
                      <h2 className="font-headline text-headline-sm text-on-surface">{plan.name}</h2>
                      <p className="text-pretty font-body text-body-sm text-on-surface-variant">
                        {plan.description}
                      </p>
                    </div>

                    <div className="flex flex-col gap-[2px]">
                      <p className="font-headline text-headline-md text-on-surface">
                        {price}
                        {!plan.isCustomPricing && !isFree && (cycle === 'TERM' ? plan.pricePerTerm : plan.pricePerYear) > 0 && (
                          <span className="ml-1 font-body text-body-sm text-on-surface-variant">
                            /{cycle === 'TERM' ? 'term' : 'year'}
                          </span>
                        )}
                      </p>
                      {alternate && (
                        <p className="font-body text-body-sm text-on-surface-variant">{alternate}</p>
                      )}
                      <p className="font-label text-label-sm text-primary">
                        {studentLimitLabel(plan)}
                      </p>
                    </div>

                    <ul className="flex flex-1 flex-col gap-xs">
                      {planFeatureList(plan).map((item) => (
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
                      to={`/signup?plan=${encodeURIComponent(plan.code)}`}
                      className={`inline-flex h-11 w-full items-center justify-center rounded-full px-lg font-label text-label-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
                        popular
                          ? 'bg-secondary text-on-secondary shadow-lg shadow-secondary/25 hover:bg-secondary-hover'
                          : 'border border-primary/80 bg-surface text-primary hover:bg-primary hover:text-on-primary'
                      }`}
                    >
                      {planCtaLabel(plan)}
                    </Link>
                  </article>
                )
              })}
            </section>

            <section aria-labelledby="compare-heading" className="flex flex-col gap-md">
              <h2
                id="compare-heading"
                className="font-headline text-headline-md text-on-surface"
              >
                Compare plans
              </h2>
              <div className="overflow-x-auto rounded-2xl border border-outline-variant/70 bg-surface shadow-sm shadow-primary/5">
                <table className="w-full min-w-[640px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-outline-variant/70 bg-surface-container-low/60">
                      <th scope="col" className="px-md py-md font-label text-label-md text-on-surface-variant">
                        Feature
                      </th>
                      {plans.map((plan) => (
                        <th
                          key={plan.id}
                          scope="col"
                          className="px-md py-md font-label text-label-md text-on-surface"
                        >
                          {plan.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-outline-variant/50">
                      <th scope="row" className="px-md py-sm font-label text-label-md text-on-surface">
                        Student limit
                      </th>
                      {plans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-md py-sm font-body text-body-sm text-on-surface-variant"
                        >
                          {plan.studentMax === null ? 'Unlimited' : `Up to ${plan.studentMax}`}
                        </td>
                      ))}
                    </tr>
                    <tr className="border-b border-outline-variant/50">
                      <th scope="row" className="px-md py-sm font-label text-label-md text-on-surface">
                        Custom domain
                      </th>
                      {plans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-md py-sm font-body text-body-sm text-on-surface-variant"
                        >
                          {plan.features.customDomain ? 'Included' : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr className="border-b border-outline-variant/50">
                      <th scope="row" className="px-md py-sm font-label text-label-md text-on-surface">
                        Fee collection + Paystack
                      </th>
                      {plans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-md py-sm font-body text-body-sm text-on-surface-variant"
                        >
                          {plan.features.feePayments ? 'Included' : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr className="border-b border-outline-variant/50">
                      <th scope="row" className="px-md py-sm font-label text-label-md text-on-surface">
                        SMS/WhatsApp credits
                      </th>
                      {plans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-md py-sm font-body text-body-sm text-on-surface-variant"
                        >
                          {plan.features.smsCreditsAllowance > 0
                            ? `${plan.features.smsCreditsAllowance.toLocaleString()} / month`
                            : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr className="border-b border-outline-variant/50">
                      <th scope="row" className="px-md py-sm font-label text-label-md text-on-surface">
                        Branding
                      </th>
                      {plans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-md py-sm font-body text-body-sm text-on-surface-variant"
                        >
                          {plan.features.branding ? 'Your school branding' : 'SAM branding'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row" className="px-md py-sm font-label text-label-md text-on-surface">
                        All modules
                      </th>
                      {plans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-md py-sm font-body text-body-sm text-on-surface-variant"
                        >
                          {plan.features.allModules === false
                            ? 'Core modules'
                            : 'All modules included'}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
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
