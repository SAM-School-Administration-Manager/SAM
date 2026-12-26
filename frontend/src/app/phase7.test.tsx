import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../lib/AuthProvider'
import { clearTokens } from '../lib/tokenStore'
import type {
  BillingInvoice,
  BillingPayment,
  BillingSummary,
  PlanPublic,
  PublicPlansResponse,
} from '../lib/types'
import { AppRoutes } from './AppRoutes'

const redirectMock = vi.hoisted(() => vi.fn())

vi.mock('../lib/navigation', () => ({
  redirectToExternal: redirectMock,
}))

type RecordedRequest = {
  method: string
  url: string
  path: string
  headers: Record<string, string>
  body?: unknown
}

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => data,
  } as Response
}

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

function installFetch(
  handler: (request: RecordedRequest) => Response | Promise<Response>,
): RecordedRequest[] {
  const requests: RecordedRequest[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const headers: Record<string, string> = {}
      const rawHeaders = init?.headers
      if (rawHeaders instanceof Headers) {
        rawHeaders.forEach((value, key) => {
          headers[key] = value
        })
      } else if (rawHeaders && typeof rawHeaders === 'object') {
        for (const [key, value] of Object.entries(rawHeaders)) {
          if (typeof value === 'string') headers[key] = value
        }
      }
      const rawBody = init?.body
      const body = typeof rawBody === 'string' ? (JSON.parse(rawBody) as unknown) : rawBody
      const request: RecordedRequest = {
        method: init?.method ?? 'GET',
        url,
        path: new URL(url).pathname,
        headers,
        body,
      }
      requests.push(request)
      return handler(request)
    }),
  )
  return requests
}

const adminUser = {
  id: 'user-1',
  email: 'ada@example.com',
  phone: null,
  name: 'Ada Obi',
  platformRole: null,
  mustChangePassword: false,
}

const adminSchool = {
  id: 'school-1',
  name: 'Bright Stars Academy',
  slug: 'bright-stars-academy',
  role: 'SCHOOL_ADMIN',
}

const onboardingComplete = {
  required: false,
  mustChangePassword: false,
  requiresChannel: false,
  hasVerifiedChannel: true,
}

const mePayload = {
  user: adminUser,
  schools: [adminSchool],
  activeSchool: adminSchool,
  onboarding: onboardingComplete,
}

function authRequests(request: RecordedRequest): Response | undefined {
  if (request.path.endsWith('/auth/refresh')) {
    return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
  }
  if (request.path.endsWith('/auth/me')) return jsonResponse(mePayload)
  return undefined
}

const freePlan: PlanPublic = {
  id: 'plan-free',
  code: 'free',
  name: 'Free',
  description: 'Get your school online with core tools.',
  pricePerTerm: 0,
  pricePerYear: 0,
  studentMax: 50,
  features: {
    customDomain: false,
    feePayments: false,
    branding: false,
    smsCreditsAllowance: 0,
  },
  isCustomPricing: false,
  sortOrder: 0,
}

const starterPlan: PlanPublic = {
  id: 'plan-starter',
  code: 'starter',
  name: 'Starter',
  description: 'For growing schools collecting fees online.',
  pricePerTerm: 15000,
  pricePerYear: 150000,
  studentMax: 200,
  features: {
    customDomain: false,
    feePayments: true,
    branding: true,
    smsCreditsAllowance: 200,
  },
  isCustomPricing: false,
  sortOrder: 1,
}

const growthPlan: PlanPublic = {
  id: 'plan-growth',
  code: 'growth',
  name: 'Growth',
  description: 'For established schools with larger student bodies.',
  pricePerTerm: 35000,
  pricePerYear: 350000,
  studentMax: 600,
  features: {
    customDomain: true,
    feePayments: true,
    branding: true,
    smsCreditsAllowance: 1000,
  },
  isCustomPricing: false,
  sortOrder: 2,
}

const proPlan: PlanPublic = {
  id: 'plan-pro',
  code: 'pro',
  name: 'Pro',
  description: 'Custom limits and onboarding for large groups.',
  pricePerTerm: 0,
  pricePerYear: 0,
  studentMax: null,
  features: {
    customDomain: true,
    feePayments: true,
    branding: true,
    smsCreditsAllowance: 5000,
  },
  isCustomPricing: true,
  sortOrder: 3,
}

const plansList = [proPlan, growthPlan, freePlan, starterPlan]

const pricingNote = 'Pricing is placeholder and awaiting final plan configuration.'

const publicPlans: PublicPlansResponse = {
  plans: plansList,
  pricingPlaceholder: true,
  pricingNote,
}

function makeInvoice(overrides: Partial<BillingInvoice> = {}): BillingInvoice {
  return {
    id: 'inv-1',
    invoiceNo: 'INV-0001',
    schoolId: 'school-1',
    subscriptionId: 'sub-1',
    status: 'OPEN',
    amount: 15000,
    subtotal: 15000,
    discountAmount: 0,
    currency: 'NGN',
    billingCycle: 'TERM',
    periodStart: '2027-01-01T00:00:00.000Z',
    periodEnd: '2027-04-30T00:00:00.000Z',
    issuedAt: '2026-12-26T00:00:00.000Z',
    dueAt: '2027-01-08T00:00:00.000Z',
    paidAt: null,
    paymentMethod: null,
    paymentReference: null,
    notes: null,
    plan: { code: 'starter', name: 'Starter' },
    ...overrides,
  }
}

function makeSubscription(overrides: Partial<BillingSummary['subscription']> = {}) {
  return {
    id: 'sub-1',
    status: 'TRIAL' as const,
    effectiveStatus: 'TRIAL' as const,
    readOnly: false,
    billingCycle: 'TERM' as const,
    currentPeriodStart: '2026-12-26T00:00:00.000Z',
    currentPeriodEnd: '2027-01-09T00:00:00.000Z',
    trialEndsAt: '2027-01-09T00:00:00.000Z',
    graceEndsAt: null,
    cancelAtPeriodEnd: false,
    discountPercent: 0,
    customPricePerTerm: null,
    comped: false,
    notes: null,
    ...overrides,
  }
}

function makeSummary(overrides: Partial<BillingSummary> = {}): BillingSummary {
  return {
    plan: starterPlan,
    pendingPlan: null,
    subscription: makeSubscription(),
    usage: { activeStudents: 12, studentLimit: 200, studentUsagePercent: 6 },
    plans: plansList,
    invoices: [makeInvoice()],
    pricingNote,
    renewalAmount: { TERM: 15000, ANNUAL: 150000 },
    daysUntilRenewal: 14,
    ...overrides,
  }
}

describe('phase 7 — pricing, billing and payments', () => {
  beforeEach(() => {
    clearTokens()
    window.localStorage.clear()
    redirectMock.mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders public pricing plans, placeholder notice, comparison and FAQ without auth', async () => {
    const requests = installFetch((request) => {
      if (request.path === '/api/public/plans') return jsonResponse(publicPlans)
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    const browser = userEvent.setup()
    renderAt('/pricing')

    expect(
      await screen.findByRole('heading', { name: /simple per-school pricing for every term/i }),
    ).toBeInTheDocument()
    expect(await screen.findByText(pricingNote)).toBeInTheDocument()

    const plansRequest = requests.find((request) => request.path === '/api/public/plans')
    expect(plansRequest?.headers.Authorization).toBeUndefined()

    const plansRegion = screen.getByRole('region', { name: 'Plans' })
    const cards = within(plansRegion).getAllByRole('article')
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      'Free',
      'Starter',
      'Growth',
      'Pro',
    ])

    expect(within(cards[0]!).getByRole('heading', { name: 'Free' })).toBeInTheDocument()
    expect(within(cards[0]!).getAllByText('Free').length).toBeGreaterThan(1)
    expect(within(cards[0]!).getAllByText('Up to 50 students').length).toBeGreaterThan(0)
    expect(within(cards[1]!).getAllByText(/NGN 15,000/).length).toBeGreaterThan(0)
    expect(within(cards[1]!).getByText('Fee collection with Paystack')).toBeInTheDocument()
    expect(within(cards[2]!).getAllByText(/NGN 35,000/).length).toBeGreaterThan(0)
    expect(within(cards[2]!).getByText('Most popular')).toBeInTheDocument()
    expect(within(cards[2]!).getByText('Custom domain')).toBeInTheDocument()
    expect(within(cards[2]!).getByText('1,000 SMS/WhatsApp credits')).toBeInTheDocument()
    expect(within(cards[3]!).getAllByText('Custom pricing — contact us').length).toBeGreaterThan(0)
    expect(within(cards[3]!).getAllByText('Unlimited students').length).toBeGreaterThan(0)

    expect(within(cards[0]!).getByRole('link', { name: /start free/i })).toHaveAttribute(
      'href',
      '/signup?plan=free',
    )
    expect(within(cards[2]!).getByRole('link', { name: /choose growth/i })).toHaveAttribute(
      'href',
      '/signup?plan=growth',
    )
    expect(within(cards[3]!).getByRole('link', { name: /contact us/i })).toHaveAttribute(
      'href',
      '/signup?plan=pro',
    )

    await browser.click(screen.getByRole('button', { name: 'Per year' }))
    expect(within(cards[2]!).getAllByText(/NGN 350,000/).length).toBeGreaterThan(0)

    expect(screen.getByText(/Annual billing is 10-for-12/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /compare plans/i })).toBeInTheDocument()
    expect(screen.getByText('Fee collection + Paystack')).toBeInTheDocument()
    expect(screen.getByText('SMS/WhatsApp credits')).toBeInTheDocument()
    expect(screen.getAllByText('Custom domain').length).toBeGreaterThan(0)

    expect(screen.getByText('Is there a free trial?')).toBeInTheDocument()
    expect(screen.getByText(/data is never deleted or held hostage/i)).toBeInTheDocument()
  })

  it('shows the selected plan and trial summary on signup', async () => {
    const requests = installFetch((request) => {
      if (request.path === '/api/public/plans') return jsonResponse(publicPlans)
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/signup?plan=growth')

    expect(
      await screen.findByText(
        /Selected plan: Growth — you'll start on a 14-day free trial, then NGN 35,000 per term \(placeholder pricing\)\./i,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /compare plans/i })).toHaveAttribute(
      'href',
      '/pricing',
    )
    const plansRequest = requests.find((request) => request.path === '/api/public/plans')
    expect(plansRequest?.headers.Authorization).toBeUndefined()
  })

  it('manages plan changes, invoices, payment redirect and cancellation from admin billing', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    let summary = makeSummary({
      invoices: [makeInvoice()],
    })
    let invoiceCounter = 1
    const requests = installFetch((request) => {
      const auth = authRequests(request)
      if (auth) return auth
      const { method, path, body } = request
      if (path === '/api/schools/school-1/billing' && method === 'GET') {
        return jsonResponse(summary)
      }
      if (path === '/api/schools/school-1/billing/change-plan' && method === 'POST') {
        const { planCode } = body as { planCode: string }
        const target = plansList.find((plan) => plan.code === planCode)!
        if (target.sortOrder < summary.plan.sortOrder) {
          summary = { ...summary, pendingPlan: target }
        } else {
          summary = { ...summary, plan: target, pendingPlan: null }
        }
        return jsonResponse({
          subscription: summary.subscription,
          plan: summary.plan,
          pendingPlan: summary.pendingPlan,
        })
      }
      if (path === '/api/schools/school-1/billing/invoices' && method === 'POST') {
        const { billingCycle, planCode } = body as {
          billingCycle: 'TERM' | 'ANNUAL'
          planCode: string
        }
        const plan = plansList.find((item) => item.code === planCode)!
        invoiceCounter += 1
        const invoice = makeInvoice({
          id: `inv-${invoiceCounter}`,
          invoiceNo: `INV-000${invoiceCounter}`,
          billingCycle,
          amount: billingCycle === 'ANNUAL' ? plan.pricePerYear : plan.pricePerTerm,
          subtotal: billingCycle === 'ANNUAL' ? plan.pricePerYear : plan.pricePerTerm,
          plan: { code: plan.code, name: plan.name },
        })
        summary = { ...summary, invoices: [invoice, ...summary.invoices] }
        return jsonResponse({ invoice }, 201)
      }
      if (path === '/api/payments/billing/initialize' && method === 'POST') {
        const { invoiceId } = body as { invoiceId: string }
        const invoice = summary.invoices.find((item) => item.id === invoiceId)!
        return jsonResponse({
          authorizationUrl: 'https://checkout.paystack.test/abc123',
          reference: 'REF-1',
          amount: invoice.amount,
          invoiceId,
          mock: true,
        })
      }
      if (path === '/api/schools/school-1/billing/subscription' && method === 'PATCH') {
        const { cancelAtPeriodEnd } = body as { cancelAtPeriodEnd: boolean }
        summary = {
          ...summary,
          subscription: { ...summary.subscription, cancelAtPeriodEnd },
        }
        return jsonResponse({ subscription: summary.subscription })
      }
      throw new Error(`Unexpected request: ${method} ${path}`)
    })

    const browser = userEvent.setup()
    renderAt('/admin/billing')

    expect(
      await screen.findByRole('heading', { name: /billing & plan/i }),
    ).toBeInTheDocument()
    expect(await screen.findByText(/Trial ends .*14 days left\./i)).toBeInTheDocument()
    expect(screen.getByText(pricingNote)).toBeInTheDocument()
    expect(screen.getByText('12 of 200 active students.')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Student usage' })).toHaveAttribute(
      'aria-valuenow',
      '6',
    )
    expect(screen.getByText('INV-0001')).toBeInTheDocument()
    expect(screen.getByText('NGN 15,000')).toBeInTheDocument()

    // Upgrade takes effect immediately.
    await browser.click(screen.getByRole('button', { name: 'Upgrade to Growth' }))
    expect(await screen.findByText('Your plan has been changed to Growth.')).toBeInTheDocument()
    const upgradeCall = requests.find((request) =>
      request.path.endsWith('/billing/change-plan'),
    )
    expect(upgradeCall?.body).toEqual({ planCode: 'growth' })
    await waitFor(() => expect(summary.plan.code).toBe('growth'))

    // Downgrade requires confirmation and schedules at period end.
    await browser.click(screen.getByRole('button', { name: 'Downgrade to Free' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText(
        /Downgrade takes effect at the end of your current period \(.*\)\./i,
      ),
    ).toBeInTheDocument()
    await browser.click(within(dialog).getByRole('button', { name: 'Confirm downgrade' }))
    expect(
      (await screen.findAllByText(/Downgrade to Free scheduled for/i)).length,
    ).toBeGreaterThan(0)
    const downgradeCalls = requests.filter((request) =>
      request.path.endsWith('/billing/change-plan'),
    )
    expect(downgradeCalls).toHaveLength(2)
    expect(downgradeCalls[1]?.body).toEqual({ planCode: 'free' })
    await waitFor(() => expect(summary.pendingPlan?.code).toBe('free'))

    // Create an annual invoice and pay it.
    await browser.selectOptions(screen.getByLabelText('Billing cycle'), 'ANNUAL')
    await browser.click(screen.getByRole('button', { name: 'Create invoice' }))
    expect(
      await screen.findByText(/Invoice INV-0002 created for NGN 350,000\./),
    ).toBeInTheDocument()
    const createCall = requests.find((request) =>
      request.path.endsWith('/billing/invoices'),
    )
    expect(createCall?.body).toEqual({ billingCycle: 'ANNUAL', planCode: 'growth' })

    const newInvoiceCell = await screen.findByText('INV-0002')
    const newInvoiceRow = newInvoiceCell.closest('tr')!
    await browser.click(within(newInvoiceRow).getByRole('button', { name: 'Pay now' }))

    await waitFor(() =>
      expect(redirectMock).toHaveBeenCalledWith('https://checkout.paystack.test/abc123'),
    )
    const initializeCall = requests.find((request) =>
      request.path.endsWith('/payments/billing/initialize'),
    )
    expect(initializeCall?.body).toEqual({ invoiceId: 'inv-2' })

    // Cancel and resume subscription.
    await browser.click(screen.getByRole('button', { name: 'Cancel at period end' }))
    await waitFor(() => expect(summary.subscription.cancelAtPeriodEnd).toBe(true))
    expect(await screen.findByRole('button', { name: 'Resume subscription' })).toBeInTheDocument()
    const cancelCall = requests.find((request) =>
      request.path.endsWith('/billing/subscription'),
    )
    expect(cancelCall?.body).toEqual({ cancelAtPeriodEnd: true })
  })

  it('shows the read-only banner and pending downgrade for a GRACE subscription', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const summary = makeSummary({
      plan: growthPlan,
      pendingPlan: starterPlan,
      subscription: makeSubscription({
        status: 'GRACE',
        effectiveStatus: 'GRACE',
        readOnly: true,
        graceEndsAt: '2026-12-20T00:00:00.000Z',
      }),
      invoices: [],
    })
    installFetch((request) => {
      const auth = authRequests(request)
      if (auth) return auth
      if (request.path === '/api/schools/school-1/billing') return jsonResponse(summary)
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/admin/billing')

    expect(
      await screen.findByText(
        /Read-only mode — your school is in read-only mode because billing is past due\. View, export and pay below; data is never deleted\./i,
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Downgrade to Starter scheduled for/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/No invoices yet/i)).toBeInTheDocument()
  })

  it('verifies a mock payment from the billing callback once and shows success', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const payment: BillingPayment = {
      id: 'pay-1',
      invoiceId: 'inv-1',
      schoolId: 'school-1',
      amount: 15000,
      method: 'PAYSTACK',
      status: 'SUCCESS',
      providerRef: 'REF-1',
      paidAt: '2026-12-26T01:00:00.000Z',
      createdAt: '2026-12-26T00:55:00.000Z',
    }
    const invoice = makeInvoice({
      status: 'PAID',
      paidAt: '2026-12-26T01:00:00.000Z',
      paymentMethod: 'PAYSTACK',
      paymentReference: 'REF-1',
    })
    const requests = installFetch((request) => {
      const auth = authRequests(request)
      if (auth) return auth
      if (request.path === '/api/payments/billing/verify' && request.method === 'POST') {
        return jsonResponse({
          status: 'SUCCESS',
          alreadyProcessed: false,
          payment,
          invoice,
          subscription: makeSubscription({
            status: 'ACTIVE',
            effectiveStatus: 'ACTIVE',
            trialEndsAt: null,
          }),
        })
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/admin/billing/callback?reference=REF-1&mock=1')

    expect(
      await screen.findByRole('heading', {
        name: /payment successful — your subscription is active\./i,
      }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Development mock payment/i)).toBeInTheDocument()
    expect(screen.getByText('INV-0001')).toBeInTheDocument()
    expect(screen.getByText('NGN 15,000')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to billing/i })).toHaveAttribute(
      'href',
      '/admin/billing',
    )

    const verifyCalls = requests.filter((request) =>
      request.path.endsWith('/payments/billing/verify'),
    )
    expect(verifyCalls).toHaveLength(1)
    expect(verifyCalls[0]?.body).toEqual({ reference: 'REF-1' })
    expect(verifyCalls[0]?.headers.Authorization).toBe('Bearer access-1')
  })

  it('shows a failed payment message from the billing callback', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    installFetch((request) => {
      const auth = authRequests(request)
      if (auth) return auth
      if (request.path === '/api/payments/billing/verify' && request.method === 'POST') {
        return jsonResponse({
          status: 'FAILED',
          alreadyProcessed: false,
          payment: {
            id: 'pay-2',
            invoiceId: 'inv-1',
            schoolId: 'school-1',
            amount: 15000,
            method: 'PAYSTACK',
            status: 'FAILED',
            providerRef: 'REF-2',
            paidAt: null,
            createdAt: '2026-12-26T01:00:00.000Z',
          },
          invoice: makeInvoice(),
          subscription: makeSubscription(),
        })
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/admin/billing/callback?reference=REF-2')

    expect(await screen.findByRole('heading', { name: 'Payment failed' })).toBeInTheDocument()
    expect(screen.getByText(/payment was not completed/i)).toBeInTheDocument()
  })

  it('displays the API error message when verification fails', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    installFetch((request) => {
      const auth = authRequests(request)
      if (auth) return auth
      if (request.path === '/api/payments/billing/verify' && request.method === 'POST') {
        return jsonResponse(
          {
            error: {
              code: 'PAYMENT_NOT_FOUND',
              message: 'We could not find that payment reference.',
            },
          },
          404,
        )
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/admin/billing/callback?reference=REF-404')

    expect(
      await screen.findByText('We could not find that payment reference.'),
    ).toBeInTheDocument()
  })
})
