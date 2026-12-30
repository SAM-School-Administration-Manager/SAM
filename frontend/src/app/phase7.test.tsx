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
  ModulePricingPublic,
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
  description: 'Core school administration for small schools.',
  pricePerTerm: 0,
  pricePerYear: 0,
  studentMax: 30,
  features: {
    customDomain: false,
    feePayments: true,
    branding: true,
    smsCreditsAllowance: 0,
  },
  isCustomPricing: false,
  sortOrder: 0,
}

const starterPlan: PlanPublic = {
  id: 'plan-starter',
  code: 'starter',
  name: 'Starter',
  description: 'Legacy paid plan for growing schools.',
  pricePerTerm: 50000,
  pricePerYear: 500000,
  studentMax: 200,
  features: {
    customDomain: true,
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
  description: 'Legacy paid plan for larger schools.',
  pricePerTerm: 120000,
  pricePerYear: 1200000,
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

const modulePricing: ModulePricingPublic[] = [
  {
    key: 'results',
    name: 'Results',
    description: 'Grading, term results and printable report cards.',
    highlights: ['Grading schemes and score entry', 'Results publishing and fee gating'],
    pricePerTerm: 25000,
    pricePerYear: 250000,
    isPlaceholder: true,
    sortOrder: 1,
  },
  {
    key: 'fees',
    name: 'Fees',
    description: 'Fee schedules, student invoices and online collection.',
    highlights: ['Fee items and class billing', 'Paystack collection and receipts'],
    pricePerTerm: 30000,
    pricePerYear: 300000,
    isPlaceholder: true,
    sortOrder: 2,
  },
  {
    key: 'announcements',
    name: 'Announcements',
    description: 'School notices delivered to the right audience.',
    highlights: ['Staff, student and guardian notices', 'Email, SMS and WhatsApp delivery'],
    pricePerTerm: 15000,
    pricePerYear: 150000,
    isPlaceholder: true,
    sortOrder: 3,
  },
  {
    key: 'admissions',
    name: 'Admissions',
    description: 'Online applications and an applicant review pipeline.',
    highlights: ['Public application forms', 'Review and decision pipeline'],
    pricePerTerm: 20000,
    pricePerYear: 200000,
    isPlaceholder: true,
    sortOrder: 4,
  },
  {
    key: 'timetable',
    name: 'Timetable',
    description: 'Class periods, subject slots and teacher schedules.',
    highlights: ['Configurable period structure', 'Class and teacher timetables'],
    pricePerTerm: 15000,
    pricePerYear: 150000,
    isPlaceholder: true,
    sortOrder: 5,
  },
  {
    key: 'website',
    name: 'Website',
    description: 'A public school website with a builder and custom domains.',
    highlights: ['Page builder and publishing', 'School subdomain and custom domain'],
    pricePerTerm: 20000,
    pricePerYear: 200000,
    isPlaceholder: true,
    sortOrder: 6,
  },
]

const pricingNote =
  'Module prices shown are placeholders awaiting final per-module pricing configuration.'

const publicPlans: PublicPlansResponse = {
  corePlan: freePlan,
  modules: modulePricing,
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
    status: 'ACTIVE' as const,
    effectiveStatus: 'ACTIVE' as const,
    readOnly: false,
    billingCycle: 'TERM' as const,
    currentPeriodStart: '2026-12-26T00:00:00.000Z',
    currentPeriodEnd: '2027-04-30T00:00:00.000Z',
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
    corePlan: freePlan,
    modules: modulePricing,
    invoices: [makeInvoice()],
    pricingNote,
    renewalAmount: { TERM: 50000, ANNUAL: 500000 },
    daysUntilRenewal: 90,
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

  it('renders public module pricing, core workspace and placeholder notice without auth', async () => {
    const requests = installFetch((request) => {
      if (request.path === '/api/public/plans') return jsonResponse(publicPlans)
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    const browser = userEvent.setup()
    renderAt('/pricing')

    expect(
      await screen.findByRole('heading', {
        name: /pay only for the modules your school needs/i,
      }),
    ).toBeInTheDocument()
    expect(await screen.findByText(pricingNote)).toBeInTheDocument()

    const plansRequest = requests.find((request) => request.path === '/api/public/plans')
    expect(plansRequest?.headers.Authorization).toBeUndefined()

    const coreRegion = screen.getByRole('region', { name: 'Core workspace' })
    expect(within(coreRegion).getByRole('heading', { name: 'Free core workspace' })).toBeInTheDocument()
    expect(within(coreRegion).getByText('Up to 30 students')).toBeInTheDocument()
    expect(within(coreRegion).getByRole('link', { name: /start free/i })).toHaveAttribute(
      'href',
      '/signup',
    )

    const modulesRegion = screen.getByRole('region', { name: 'Modules' })
    const cards = within(modulesRegion).getAllByRole('article')
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      'Results',
      'Fees',
      'Announcements',
      'Admissions',
      'Timetable',
      'Website',
    ])
    expect(within(cards[0]!).getAllByText(/NGN 25,000/).length).toBeGreaterThan(0)
    expect(within(cards[1]!).getAllByText(/NGN 30,000/).length).toBeGreaterThan(0)
    expect(within(cards[1]!).getByText('Paystack collection and receipts')).toBeInTheDocument()
    expect(within(modulesRegion).getAllByText('Placeholder price')).toHaveLength(6)
    for (const card of cards) {
      expect(within(card).getByRole('link', { name: /start with core workspace/i })).toHaveAttribute(
        'href',
        '/signup',
      )
    }

    await browser.click(screen.getByRole('button', { name: 'Per year' }))
    expect(within(cards[0]!).getAllByText(/NGN 250,000/).length).toBeGreaterThan(0)
    expect(within(cards[1]!).getAllByText(/NGN 300,000/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/compare plans/i)).not.toBeInTheDocument()

    expect(screen.getByText('What do new schools start on?')).toBeInTheDocument()
    expect(screen.getByText('How does pay-per-module pricing work?')).toBeInTheDocument()
    expect(screen.queryByText(/free trial/i)).not.toBeInTheDocument()
    expect(screen.getByText(/your data is never deleted/i)).toBeInTheDocument()
  })

  it('tells signup visitors that new schools start on the active free core workspace', async () => {
    const requests = installFetch((request) => {
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/signup?plan=growth')

    expect(
      await screen.findByText(
        /your school starts on an active free core workspace — no card required/i,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /see module pricing/i })).toHaveAttribute(
      'href',
      '/pricing',
    )
    expect(screen.queryByText(/14-day free trial/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Selected plan/i)).not.toBeInTheDocument()
    expect(requests.some((request) => request.path === '/api/public/plans')).toBe(false)
  })

  it('shows module pricing, invoices, payment redirect and cancellation from admin billing', async () => {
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
      if (path === '/api/schools/school-1/billing/invoices' && method === 'POST') {
        const { billingCycle } = body as { billingCycle: 'TERM' | 'ANNUAL' }
        invoiceCounter += 1
        const amount = billingCycle === 'ANNUAL' ? 500000 : 50000
        const invoice = makeInvoice({
          id: `inv-${invoiceCounter}`,
          invoiceNo: `INV-000${invoiceCounter}`,
          billingCycle,
          amount,
          subtotal: amount,
          plan: { code: summary.plan.code, name: summary.plan.name },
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
      await screen.findByRole('heading', { name: /billing & modules/i }),
    ).toBeInTheDocument()
    expect(await screen.findByText(/Renews .*\(term\)\./i)).toBeInTheDocument()
    expect(screen.getByText(pricingNote)).toBeInTheDocument()
    expect(screen.getByText('12 of 200 active students.')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Student usage' })).toHaveAttribute(
      'aria-valuenow',
      '6',
    )
    expect(screen.getByRole('heading', { name: 'Modules & pricing' })).toBeInTheDocument()
    expect(screen.getAllByText('Placeholder price')).toHaveLength(6)
    expect(screen.queryByRole('button', { name: /upgrade/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /downgrade/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /change plan/i })).not.toBeInTheDocument()
    expect(screen.getByText('INV-0001')).toBeInTheDocument()
    expect(screen.getByText('NGN 15,000')).toBeInTheDocument()

    // Create an annual invoice and pay it.
    await browser.selectOptions(screen.getByLabelText('Billing cycle'), 'ANNUAL')
    await browser.click(screen.getByRole('button', { name: 'Create invoice' }))
    expect(
      await screen.findByText(/Invoice INV-0002 created for NGN 500,000\./),
    ).toBeInTheDocument()
    const createCall = requests.find((request) =>
      request.path.endsWith('/billing/invoices'),
    )
    expect(createCall?.body).toEqual({ billingCycle: 'ANNUAL' })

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

  it('shows an active free core workspace without invoice creation or cancellation controls', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const summary = makeSummary({
      plan: freePlan,
      subscription: makeSubscription(),
      usage: { activeStudents: 3, studentLimit: 30, studentUsagePercent: 10 },
      invoices: [],
      renewalAmount: { TERM: 0, ANNUAL: 0 },
      daysUntilRenewal: 0,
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
        /Active free core workspace — no renewal required\. Add paid modules when final module pricing is configured\./i,
      ),
    ).toBeInTheDocument()
    expect(screen.getAllByText('Current workspace').length).toBeGreaterThan(0)
    expect(
      screen.getAllByText(/Your free core workspace does not require payment\./i).length,
    ).toBeGreaterThan(0)
    expect(
      screen.getByText('No invoices yet. Your free core workspace does not require payment.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create invoice' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Cancel at period end' }),
    ).not.toBeInTheDocument()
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
