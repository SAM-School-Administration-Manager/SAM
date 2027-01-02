import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { ToastProvider, useToast } from '../components/ui/Toast'
import { AuthProvider } from '../lib/AuthProvider'
import { clearTokens } from '../lib/tokenStore'
import { BASELINE_MODULES } from '../test/fixtures'
import type {
  BillingInvoice,
  BillingSubscription,
  PlanPublic,
  PlatformAuditLogEntry,
  PlatformBillingInvoice,
  PlatformBillingOverviewSchool,
  PlatformSchoolDetailResponse,
  PlatformSchoolSummary,
  SchoolDetail,
  SchoolModulesOverview,
} from '../lib/types'
import { AppRoutes } from './AppRoutes'

type RecordedRequest = {
  method: string
  url: string
  path: string
  query: URLSearchParams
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

function fileResponse(content: string, fileName: string): Response {
  const headers = new Headers()
  headers.set('Content-Disposition', `attachment; filename="${fileName}"`)
  return {
    ok: true,
    status: 200,
    headers,
    blob: async () => new Blob([content]),
    json: async () => ({}),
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
          <ToastProvider>
            <AppRoutes />
          </ToastProvider>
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
      const parsed = new URL(url)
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
        path: parsed.pathname,
        query: parsed.searchParams,
        headers,
        body,
      }
      requests.push(request)
      return handler(request)
    }),
  )
  return requests
}

const onboardingComplete = {
  required: false,
  mustChangePassword: false,
  requiresChannel: false,
  hasVerifiedChannel: true,
}

const platformUser = {
  id: 'platform-1',
  email: 'platform@sam.local',
  phone: null,
  name: 'Platform Admin',
  platformRole: 'PLATFORM_ADMIN' as const,
  mustChangePassword: false,
}

const platformMe = {
  user: platformUser,
  schools: [],
  activeSchool: null,
  onboarding: onboardingComplete,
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
  modules: BASELINE_MODULES,
}

const adminMe = {
  user: adminUser,
  schools: [adminSchool],
  activeSchool: adminSchool,
  onboarding: onboardingComplete,
}

function makeAuthHandler(me: unknown) {
  return (request: RecordedRequest): Response | undefined => {
    if (request.path.endsWith('/auth/refresh')) {
      return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
    }
    if (request.path.endsWith('/auth/me')) return jsonResponse(me)
    return undefined
  }
}

const freePlan: PlanPublic = {
  id: 'plan-free',
  code: 'free',
  name: 'Free',
  description: 'Core school administration for small schools.',
  pricePerTerm: 0,
  pricePerYear: 0,
  studentMax: 30,
  features: { customDomain: false, feePayments: true, branding: true, smsCreditsAllowance: 0 },
  isCustomPricing: false,
  sortOrder: 0,
}

function makeSubscription(overrides: Partial<BillingSubscription> = {}): BillingSubscription {
  return {
    id: 'sub-1',
    status: 'ACTIVE',
    effectiveStatus: 'ACTIVE',
    readOnly: false,
    billingCycle: 'TERM',
    currentPeriodStart: '2026-12-26T00:00:00.000Z',
    currentPeriodEnd: '2027-12-26T00:00:00.000Z',
    graceEndsAt: null,
    cancelAtPeriodEnd: false,
    discountPercent: 0,
    customPricePerTerm: null,
    comped: false,
    notes: null,
    ...overrides,
  }
}

function makeSchoolSummary(overrides: Partial<PlatformSchoolSummary> = {}): PlatformSchoolSummary {
  return {
    id: 'school-1',
    name: 'Bright Stars Academy',
    slug: 'bright-stars-academy',
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    adminEmails: ['ada@example.com'],
    plan: { code: 'free', name: 'Free' },
    subscriptionStatus: 'ACTIVE',
    effectiveSubscriptionStatus: 'ACTIVE',
    currentPeriodEnd: '2027-12-26T00:00:00.000Z',
    activeStudents: 12,
    studentLimit: 30,
    domainCount: 2,
    ...overrides,
  }
}

const schoolDetailBase: SchoolDetail = {
  id: 'school-1',
  name: 'Bright Stars Academy',
  slug: 'bright-stars-academy',
  status: 'ACTIVE',
  settings: { contactEmail: 'ada@example.com' },
  modules: BASELINE_MODULES,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-20T00:00:00.000Z',
}

const MODULE_ACTIVATION_NOTE =
  'Paid module activation is paused until final module prices and academic period dates are configured.'

function makeModuleAccess(
  active?: Partial<Record<'results' | 'sessionsFees' | 'announcements' | 'admissions', {
    endsAt?: string | null
    note?: string | null
  }>>,
): SchoolModulesOverview {
  const catalog = [
    { key: 'results', name: 'Results', description: 'Grading, term results and printable report cards.' },
    { key: 'sessionsFees', name: 'Sessions & School Fees', description: 'Session-scoped classes, enrollment, term fee schedules and Remita collection.' },
    { key: 'announcements', name: 'Announcements', description: 'School notices delivered to the right audience.' },
    { key: 'admissions', name: 'Admissions', description: 'Online applications and an applicant review pipeline.' },
  ] as const
  return {
    core: {
      key: 'website',
      name: 'Website',
      description: 'A public school website with a builder and custom domains.',
      enabled: true,
    },
    modules: catalog.map((module) => {
      const access = active?.[module.key]
      if (!access) {
        return {
          ...module,
          enabled: false,
          status: 'INACTIVE' as const,
          source: null,
          startsAt: null,
          endsAt: null,
          revokedAt: null,
          note: null,
        }
      }
      return {
        ...module,
        enabled: true,
        status: 'ACTIVE' as const,
        source: 'COMP' as const,
        startsAt: '2027-01-01T00:00:00.000Z',
        endsAt: access.endsAt ?? null,
        revokedAt: null,
        note: access.note ?? null,
      }
    }),
    activation: { available: false, note: MODULE_ACTIVATION_NOTE },
  }
}

function makeDetailResponse(
  overrides: Partial<PlatformSchoolDetailResponse> = {},
): PlatformSchoolDetailResponse {
  return {
    school: { ...schoolDetailBase, moduleAccess: makeModuleAccess() },
    subscription: makeSubscription(),
    plan: freePlan,
    pendingPlan: null,
    usage: { activeStudents: 12, studentLimit: 30 },
    domains: [
      {
        id: 'dom-1',
        hostname: 'bright-stars.sam.local',
        type: 'SUBDOMAIN',
        status: 'VERIFIED',
      },
    ],
    stats: { students: 42, staff: 6, studentFees: 18, feeSchedules: 3, announcements: 4 },
    recentAuditLogs: [
      {
        id: 'audit-1',
        action: 'SCHOOL_UPDATED',
        targetType: 'School',
        targetId: 'school-1',
        metadata: { field: 'name' },
        createdAt: '2026-12-20T10:00:00.000Z',
        actor: { id: 'platform-1', name: 'Platform Admin', email: 'platform@sam.local' },
        school: { id: 'school-1', name: 'Bright Stars Academy', slug: 'bright-stars-academy' },
      },
    ],
    ...overrides,
  }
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

function makePlatformInvoice(
  overrides: Partial<PlatformBillingInvoice> = {},
): PlatformBillingInvoice {
  return {
    ...makeInvoice(),
    school: { id: 'school-1', name: 'Bright Stars Academy', slug: 'bright-stars-academy' },
    ...overrides,
  }
}

describe('phase 8 — platform admin console, hardening and exports', () => {
  beforeEach(() => {
    clearTokens()
    window.localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('redirects unauthenticated visitors from /platform to login', async () => {
    installFetch(() => {
      throw new Error('No requests expected for unauthenticated visitor')
    })
    renderAt('/platform/schools')
    expect(await screen.findByRole('heading', { name: /log in to sam/i })).toBeInTheDocument()
  })

  it('redirects authenticated school admins away from platform routes', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requests = installFetch((request) => {
      const auth = makeAuthHandler(adminMe)(request)
      if (auth) return auth
      if (request.path === '/api/schools/school-1' && request.method === 'GET') {
        return jsonResponse(schoolDetailBase)
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/platform/schools')

    expect(
      await screen.findByRole('heading', { name: /welcome, ada/i }),
    ).toBeInTheDocument()
    expect(requests.some((request) => request.path.startsWith('/api/platform'))).toBe(false)
  })

  it('redirects authenticated users without a platform role to onboarding', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    installFetch((request) => {
      if (request.path.endsWith('/auth/refresh')) {
        return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
      }
      if (request.path.endsWith('/auth/me')) {
        return jsonResponse({
          user: { ...adminUser, id: 'user-2', name: 'New Admin', email: 'new@example.com' },
          schools: [],
          activeSchool: null,
          onboarding: onboardingComplete,
        })
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/platform/schools')

    expect(
      await screen.findByRole('heading', { name: /welcome to sam, new/i }),
    ).toBeInTheDocument()
  })

  it('logs a platform admin in and lands on the schools console with layout navigation', async () => {
    const requests = installFetch((request) => {
      if (request.path === '/api/auth/login' && request.method === 'POST') {
        expect(request.body).toEqual({
          email: 'platform@sam.local',
          password: 'ChangeMe123!',
        })
        return jsonResponse({
          accessToken: 'access-1',
          refreshToken: 'refresh-2',
          user: platformUser,
          schools: [],
          activeSchool: null,
          onboarding: onboardingComplete,
        })
      }
      if (request.path === '/api/platform/schools' && request.method === 'GET') {
        return jsonResponse({
          schools: [makeSchoolSummary()],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        })
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    const browser = userEvent.setup()
    renderAt('/login')

    await browser.type(screen.getByLabelText('Email address'), 'platform@sam.local')
    await browser.type(screen.getByLabelText('Password'), 'ChangeMe123!')
    await browser.click(screen.getByRole('button', { name: /^log in$/i }))

    expect(await screen.findByRole('heading', { name: 'Schools' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Bright Stars Academy' })).toBeInTheDocument()
    expect(screen.getByText('Platform Admin')).toBeInTheDocument()

    const nav = screen.getByRole('navigation', { name: 'Platform navigation' })
    expect(within(nav).getByRole('link', { name: 'Schools' })).toHaveAttribute(
      'href',
      '/platform/schools',
    )
    expect(within(nav).getByRole('link', { name: 'Billing' })).toHaveAttribute(
      'href',
      '/platform/billing',
    )
    expect(within(nav).getByRole('link', { name: 'Audit log' })).toHaveAttribute(
      'href',
      '/platform/audit-logs',
    )
    expect(within(nav).queryByRole('link', { name: 'Module defaults' })).not.toBeInTheDocument()

    const schoolsCall = requests.find(
      (request) => request.path === '/api/platform/schools' && request.method === 'GET',
    )
    expect(schoolsCall?.headers.Authorization).toBe('Bearer access-1')
  })

  it('lists, searches, filters, paginates, suspends and activates schools', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const schoolStatuses = new Map<string, 'ACTIVE' | 'SUSPENDED'>([
      ['school-1', 'ACTIVE'],
      ['school-2', 'SUSPENDED'],
    ])
    const allSchools = [
      makeSchoolSummary(),
      makeSchoolSummary({
        id: 'school-2',
        name: 'Oak Ridge School',
        slug: 'oak-ridge-school',
        status: 'SUSPENDED',
        adminEmails: ['oak@example.com'],
        plan: { code: 'free', name: 'Free' },
        subscriptionStatus: 'CANCELED',
        effectiveSubscriptionStatus: 'CANCELED',
        activeStudents: 5,
        studentLimit: 50,
        domainCount: 1,
      }),
    ]

    const requests = installFetch((request) => {
      const auth = makeAuthHandler(platformMe)(request)
      if (auth) return auth
      if (request.path === '/api/platform/schools' && request.method === 'GET') {
        const search = (request.query.get('search') ?? '').toLowerCase()
        const status = request.query.get('status')
        const page = Number(request.query.get('page') ?? '1')
        const schools = allSchools
          .map((school) => ({ ...school, status: schoolStatuses.get(school.id)! }))
          .filter((school) => (status ? school.status === status : true))
          .filter((school) =>
            search
              ? school.name.toLowerCase().includes(search) ||
                school.slug.toLowerCase().includes(search)
              : true,
          )
        return jsonResponse({
          schools,
          pagination: { page, pageSize: 10, total: 12, totalPages: 2 },
        })
      }
      if (request.path === '/api/platform/schools/school-1/suspend' && request.method === 'POST') {
        schoolStatuses.set('school-1', 'SUSPENDED')
        return jsonResponse({ school: { ...allSchools[0], status: 'SUSPENDED' } })
      }
      if (request.path === '/api/platform/schools/school-1/activate' && request.method === 'POST') {
        schoolStatuses.set('school-1', 'ACTIVE')
        return jsonResponse({ school: { ...allSchools[0], status: 'ACTIVE' } })
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    const browser = userEvent.setup()
    renderAt('/platform/schools')

    expect(await screen.findByRole('link', { name: 'Bright Stars Academy' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Oak Ridge School' })).toBeInTheDocument()
    expect(screen.getByText('12 / 30')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 2 · 12 total')).toBeInTheDocument()

    const searchInput = screen.getByLabelText('Search schools')
    await browser.type(searchInput, 'Bright')
    await waitFor(() =>
      expect(
        requests.some(
          (request) =>
            request.path === '/api/platform/schools' && request.query.get('search') === 'Bright',
        ),
      ).toBe(true),
    )
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Oak Ridge School' })).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('link', { name: 'Bright Stars Academy' })).toBeInTheDocument()

    await browser.clear(searchInput)
    await screen.findByRole('link', { name: 'Oak Ridge School' })

    await browser.selectOptions(screen.getByLabelText('Status'), 'SUSPENDED')
    await waitFor(() =>
      expect(
        requests.some(
          (request) =>
            request.path === '/api/platform/schools' &&
            request.query.get('status') === 'SUSPENDED',
        ),
      ).toBe(true),
    )
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Bright Stars Academy' })).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('link', { name: 'Oak Ridge School' })).toBeInTheDocument()

    await browser.selectOptions(screen.getByLabelText('Status'), 'ALL')
    await screen.findByRole('link', { name: 'Bright Stars Academy' })

    await browser.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() =>
      expect(
        requests.some(
          (request) =>
            request.path === '/api/platform/schools' && request.query.get('page') === '2',
        ),
      ).toBe(true),
    )
    expect(await screen.findByText('Page 2 of 2 · 12 total')).toBeInTheDocument()

    // Suspend with reason.
    const brightRow = screen.getByRole('link', { name: 'Bright Stars Academy' }).closest('tr')!
    await browser.click(within(brightRow).getByRole('button', { name: 'Suspend' }))
    const suspendDialog = await screen.findByRole('dialog', {
      name: /suspend bright stars academy/i,
    })
    await browser.type(
      within(suspendDialog).getByLabelText('Reason for suspension'),
      'Non-payment after grace period',
    )
    await browser.click(within(suspendDialog).getByRole('button', { name: 'Confirm suspend' }))

    await waitFor(() => {
      const call = requests.find(
        (request) =>
          request.path === '/api/platform/schools/school-1/suspend' && request.method === 'POST',
      )
      expect(call?.body).toEqual({ reason: 'Non-payment after grace period' })
    })
    expect(
      await screen.findByText('School suspended.'),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(
        within(
          screen.getByRole('link', { name: 'Bright Stars Academy' }).closest('tr')!,
        ).getByRole('button', { name: 'Activate' }),
      ).toBeInTheDocument(),
    )

    // Activate again.
    const suspendedRow = screen.getByRole('link', { name: 'Bright Stars Academy' }).closest('tr')!
    await browser.click(within(suspendedRow).getByRole('button', { name: 'Activate' }))
    await waitFor(() => {
      const call = requests.find(
        (request) =>
          request.path === '/api/platform/schools/school-1/activate' && request.method === 'POST',
      )
      expect(call?.body).toEqual({})
    })
    expect(await screen.findByText('School activated.')).toBeInTheDocument()
    await waitFor(() =>
      expect(
        within(
          screen.getByRole('link', { name: 'Bright Stars Academy' }).closest('tr')!,
        ).getByRole('button', { name: 'Suspend' }),
      ).toBeInTheDocument(),
    )
  })

  it('creates a school and shows the generated initial password once', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requests = installFetch((request) => {
      const auth = makeAuthHandler(platformMe)(request)
      if (auth) return auth
      if (request.path === '/api/platform/schools' && request.method === 'GET') {
        return jsonResponse({
          schools: [],
          pagination: { page: 1, pageSize: 10, total: 0, totalPages: 0 },
        })
      }
      if (request.path === '/api/platform/schools' && request.method === 'POST') {
        return jsonResponse(
          {
            school: {
              id: 'school-new',
              name: 'Unity College',
              slug: 'unity-college',
              status: 'ACTIVE',
            },
            admin: { id: 'admin-new', email: 'principal@unity.edu', name: 'Principal One' },
            initialPassword: 'TempPass123!',
          },
          201,
        )
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    const browser = userEvent.setup()
    renderAt('/platform/schools')

    expect(await screen.findByRole('heading', { name: 'Schools' })).toBeInTheDocument()
    await browser.click(screen.getByRole('button', { name: 'Add school' }))

    expect(await screen.findByText('Active free core workspace')).toBeInTheDocument()
    expect(screen.queryByLabelText('Plan')).not.toBeInTheDocument()

    await browser.type(screen.getByLabelText('School name'), 'Unity College')
    await browser.type(screen.getByLabelText('School slug (optional)'), 'unity-college')
    await browser.type(screen.getByLabelText('Admin name'), 'Principal One')
    await browser.type(screen.getByLabelText('Admin email'), 'principal@unity.edu')
    await browser.click(screen.getByRole('button', { name: 'Create school' }))

    expect(await screen.findByText('TempPass123!')).toBeInTheDocument()
    expect(screen.getByText(/shown only once/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy password' })).toBeInTheDocument()

    const createCall = requests.find(
      (request) => request.path === '/api/platform/schools' && request.method === 'POST',
    )
    expect(createCall?.body).toEqual({
      name: 'Unity College',
      slug: 'unity-college',
      adminName: 'Principal One',
      adminEmail: 'principal@unity.edu',
    })
    expect(requests.some((request) => request.path === '/api/public/plans')).toBe(false)

    await browser.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('TempPass123!')).not.toBeInTheDocument()
  })

  it('loads school detail, grants and revokes complimentary module access and saves comp and pricing controls', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    let detail = makeDetailResponse()
    const applyOverview = (overview: SchoolModulesOverview) => {
      const effective = {
        website: true,
        timetable: false,
        results: overview.modules.find((module) => module.key === 'results')?.enabled ?? false,
        sessionsFees: overview.modules.find((module) => module.key === 'sessionsFees')?.enabled ?? false,
        announcements:
          overview.modules.find((module) => module.key === 'announcements')?.enabled ?? false,
        admissions:
          overview.modules.find((module) => module.key === 'admissions')?.enabled ?? false,
      }
      detail = {
        ...detail,
        school: { ...detail.school, modules: effective, moduleAccess: overview },
      }
    }
    const requests = installFetch((request) => {
      const auth = makeAuthHandler(platformMe)(request)
      if (auth) return auth
      if (request.path === '/api/platform/schools/school-1' && request.method === 'GET') {
        return jsonResponse(detail)
      }
      if (
        request.path === '/api/platform/schools/school-1/fees/schedules' &&
        request.method === 'GET'
      ) {
        return jsonResponse({ schedules: [] })
      }
      if (
        request.path === '/api/platform/schools/school-1/modules/grant' &&
        request.method === 'POST'
      ) {
        const body = request.body as {
          moduleKey: 'results' | 'sessionsFees' | 'announcements' | 'admissions'
          endsAt: string
          reason?: string
        }
        const overview = makeModuleAccess({
          [body.moduleKey]: { endsAt: body.endsAt, note: body.reason ?? null },
        })
        applyOverview(overview)
        return jsonResponse(overview)
      }
      const revokeMatch = /\/api\/platform\/schools\/school-1\/modules\/([^/]+)\/revoke$/.exec(
        request.path,
      )
      if (revokeMatch && request.method === 'POST') {
        const overview = makeModuleAccess()
        applyOverview(overview)
        return jsonResponse(overview)
      }
      if (
        request.path === '/api/platform/schools/school-1/billing/comp' &&
        request.method === 'POST'
      ) {
        const subscription = { ...makeSubscription(), comped: true }
        detail = { ...detail, subscription }
        return jsonResponse({ subscription })
      }
      if (
        request.path === '/api/platform/schools/school-1/billing/pricing' &&
        request.method === 'PATCH'
      ) {
        const body = request.body as {
          discountPercent?: number
          customPricePerTerm?: number | null
          notes?: string | null
        }
        const subscription = {
          ...makeSubscription(),
          discountPercent: body.discountPercent ?? 0,
          customPricePerTerm: body.customPricePerTerm ?? null,
          notes: body.notes ?? null,
        }
        detail = { ...detail, subscription }
        return jsonResponse({ subscription })
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    const browser = userEvent.setup()
    renderAt('/platform/schools/school-1')

    expect(
      await screen.findByRole('heading', { name: 'Bright Stars Academy' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to schools/i })).toHaveAttribute(
      'href',
      '/platform/schools',
    )
    expect(screen.getByText('bright-stars.sam.local')).toBeInTheDocument()
    expect(screen.getByText('SCHOOL_UPDATED')).toBeInTheDocument()
    expect(screen.getByText('42')).toBeInTheDocument()
    expect(screen.getByText('Workspace & billing')).toBeInTheDocument()
    expect(screen.getByText('Not required (free core workspace)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Extend trial (days)')).not.toBeInTheDocument()
    expect(screen.queryByText('Trial ends')).not.toBeInTheDocument()
    expect(screen.getByText('Free')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Modules' })).toBeInTheDocument()
    expect(screen.getByText(MODULE_ACTIVATION_NOTE)).toBeInTheDocument()
    expect(screen.getByText('Always active')).toBeInTheDocument()
    expect(screen.getAllByText('Inactive')).toHaveLength(4)
    expect(screen.queryByRole('button', { name: 'Save modules' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Fees & payments/i })).not.toBeInTheDocument()

    // Grant complimentary access to a module for a chosen period.
    await browser.selectOptions(screen.getByLabelText('Module'), 'sessionsFees')
    await browser.type(screen.getByLabelText('Ends'), '2027-06-30')
    await browser.type(screen.getByLabelText('Reason / note'), 'Pilot')
    await browser.click(screen.getByRole('button', { name: 'Grant access' }))
    const expectedEndsAt = new Date('2027-06-30T23:59:59.999').toISOString()
    await waitFor(() => {
      const call = requests.find(
        (request) =>
          request.path === '/api/platform/schools/school-1/modules/grant' &&
          request.method === 'POST',
      )
      expect(call?.body).toEqual({
        moduleKey: 'sessionsFees',
        endsAt: expectedEndsAt,
        reason: 'Pilot',
      })
    })
    expect(await screen.findByText('Complimentary module access granted.')).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: 'Revoke Sessions & School Fees' }),
    ).toBeInTheDocument()

    // Revoke the grant early.
    await browser.click(screen.getByRole('button', { name: 'Revoke Sessions & School Fees' }))
    await waitFor(() => {
      const call = requests.find(
        (request) =>
          request.path === '/api/platform/schools/school-1/modules/sessionsFees/revoke' &&
          request.method === 'POST',
      )
      expect(call?.body).toEqual({ reason: 'Revoked by platform admin' })
    })
    expect(await screen.findByText('Module access revoked.')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Revoke Sessions & School Fees' })).not.toBeInTheDocument(),
    )

    // Comp subscription.
    const compInput = screen.getByLabelText('Complimentary months')
    await browser.clear(compInput)
    await browser.type(compInput, '3')
    await browser.click(screen.getByRole('button', { name: 'Comp subscription' }))
    await waitFor(() => {
      const call = requests.find(
        (request) =>
          request.path === '/api/platform/schools/school-1/billing/comp' &&
          request.method === 'POST',
      )
      expect(call?.body).toEqual({ months: 3 })
    })
    expect(await screen.findByText('Complimentary subscription applied.')).toBeInTheDocument()

    // Pricing override.
    await browser.type(screen.getByLabelText('Discount percent'), '10')
    await browser.type(screen.getByLabelText('Custom price per term (NGN)'), '25000')
    await browser.type(screen.getByLabelText('Pricing notes'), 'Founding school')
    await browser.click(screen.getByRole('button', { name: 'Save pricing' }))
    await waitFor(() => {
      const call = requests.find(
        (request) =>
          request.path === '/api/platform/schools/school-1/billing/pricing' &&
          request.method === 'PATCH',
      )
      expect(call?.body).toEqual({
        discountPercent: 10,
        customPricePerTerm: 25000,
        notes: 'Founding school',
      })
    })
    expect(await screen.findByText('Pricing override saved.')).toBeInTheDocument()
  })

  it('shows billing overview, filters invoices, marks an invoice paid and applies a complimentary subscription', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const overviewSchool: PlatformBillingOverviewSchool = {
      schoolId: 'school-1',
      schoolName: 'Bright Stars Academy',
      slug: 'bright-stars-academy',
      plan: { code: 'free', name: 'Free' },
      subscription: makeSubscription(),
      activeStudents: 12,
      studentLimit: 30,
    }
    let invoices: PlatformBillingInvoice[] = [
      makePlatformInvoice(),
      makePlatformInvoice({
        id: 'inv-2',
        invoiceNo: 'INV-0002',
        status: 'PAID',
        paymentMethod: 'PAYSTACK',
        paymentReference: 'PS-1',
        paidAt: '2026-12-25T00:00:00.000Z',
      }),
    ]
    const requests = installFetch((request) => {
      const auth = makeAuthHandler(platformMe)(request)
      if (auth) return auth
      if (request.path === '/api/platform/billing/overview' && request.method === 'GET') {
        return jsonResponse({ schools: [overviewSchool] })
      }
      if (request.path === '/api/platform/billing/invoices' && request.method === 'GET') {
        const status = request.query.get('status')
        const page = Number(request.query.get('page') ?? '1')
        return jsonResponse({
          invoices: invoices.filter((invoice) => (status ? invoice.status === status : true)),
          pagination: { page, pageSize: 10, total: invoices.length, totalPages: 1 },
        })
      }
      if (
        request.path === '/api/platform/billing/invoices/inv-1/mark-paid' &&
        request.method === 'POST'
      ) {
        invoices = invoices.map((invoice) =>
          invoice.id === 'inv-1'
            ? {
                ...invoice,
                status: 'PAID',
                paymentMethod: 'BANK_TRANSFER',
                paymentReference: 'TRF-9988',
                paidAt: '2026-12-26T12:00:00.000Z',
              }
            : invoice,
        )
        return jsonResponse({
          invoice: invoices.find((invoice) => invoice.id === 'inv-1'),
          payment: {
            id: 'pay-1',
            invoiceId: 'inv-1',
            schoolId: 'school-1',
            amount: 15000,
            method: 'BANK_TRANSFER',
            status: 'SUCCESS',
            providerRef: 'TRF-9988',
            paidAt: '2026-12-26T12:00:00.000Z',
            createdAt: '2026-12-26T12:00:00.000Z',
          },
          subscription: makeSubscription({ status: 'ACTIVE', effectiveStatus: 'ACTIVE' }),
        })
      }
      if (
        request.path === '/api/platform/schools/school-1/billing/comp' &&
        request.method === 'POST'
      ) {
        return jsonResponse({ subscription: makeSubscription({ comped: true }) })
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    const browser = userEvent.setup()
    renderAt('/platform/billing')

    expect(await screen.findByRole('heading', { name: 'Billing' })).toBeInTheDocument()
    expect(
      await screen.findByText(/SAM is moving to pay-per-module pricing; module prices are placeholders/i),
    ).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Bright Stars Academy' })).toBeInTheDocument()
    expect(screen.getByText('12 / 30')).toBeInTheDocument()
    expect(await screen.findByText('INV-0001')).toBeInTheDocument()
    expect(screen.getByText('INV-0002')).toBeInTheDocument()

    // Filter invoices by status.
    await browser.selectOptions(screen.getByLabelText('Invoice status'), 'OPEN')
    await waitFor(() =>
      expect(
        requests.some(
          (request) =>
            request.path === '/api/platform/billing/invoices' &&
            request.query.get('status') === 'OPEN',
        ),
      ).toBe(true),
    )
    await waitFor(() => expect(screen.queryByText('INV-0002')).not.toBeInTheDocument())
    expect(screen.getByText('INV-0001')).toBeInTheDocument()

    // Mark the open invoice paid via bank transfer.
    const invoiceRow = screen.getByText('INV-0001').closest('tr')!
    await browser.click(
      within(invoiceRow).getByRole('button', { name: 'Mark paid (bank transfer)' }),
    )
    const paidDialog = await screen.findByRole('dialog', {
      name: /mark invoice inv-0001 as paid/i,
    })
    expect(within(paidDialog).getByLabelText('Amount (NGN)')).toHaveValue(15000)
    await browser.type(within(paidDialog).getByLabelText('Payment reference'), 'TRF-9988')
    await browser.type(within(paidDialog).getByLabelText('Note'), 'Zenith bank transfer')
    await browser.click(within(paidDialog).getByRole('button', { name: 'Mark as paid' }))

    await waitFor(() => {
      const call = requests.find(
        (request) =>
          request.path === '/api/platform/billing/invoices/inv-1/mark-paid' &&
          request.method === 'POST',
      )
      expect(call?.body).toEqual({
        amount: 15000,
        reference: 'TRF-9988',
        note: 'Zenith bank transfer',
      })
    })
    expect(await screen.findByText('Invoice marked as paid.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('No invoices found.')).toBeInTheDocument())

    // Quick action: apply a complimentary subscription from overview.
    const overviewRow = screen.getByRole('link', { name: 'Bright Stars Academy' }).closest('tr')!
    expect(within(overviewRow).queryByRole('button', { name: 'Extend trial' })).not.toBeInTheDocument()
    await browser.click(within(overviewRow).getByRole('button', { name: 'Comp' }))
    const adjustDialog = await screen.findByRole('dialog', {
      name: /comp subscription — bright stars academy/i,
    })
    const monthsInput = within(adjustDialog).getByLabelText('Complimentary months')
    await browser.clear(monthsInput)
    await browser.type(monthsInput, '3')
    await browser.click(within(adjustDialog).getByRole('button', { name: 'Apply comp' }))

    await waitFor(() => {
      const call = requests.find(
        (request) =>
          request.path === '/api/platform/schools/school-1/billing/comp' &&
          request.method === 'POST',
      )
      expect(call?.body).toEqual({ months: 3 })
    })
    expect(await screen.findByText('Complimentary subscription applied.')).toBeInTheDocument()
  })

  it('renders audit logs and applies school, action and pagination filters', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const log: PlatformAuditLogEntry = {
      id: 'audit-1',
      action: 'SCHOOL_SUSPENDED',
      targetType: 'School',
      targetId: 'school-1',
      metadata: { reason: 'Non-payment' },
      createdAt: '2026-12-26T10:30:00.000Z',
      actor: { id: 'platform-1', name: 'Platform Admin', email: 'platform@sam.local' },
      school: { id: 'school-1', name: 'Bright Stars Academy', slug: 'bright-stars-academy' },
    }
    const requests = installFetch((request) => {
      const auth = makeAuthHandler(platformMe)(request)
      if (auth) return auth
      if (request.path === '/api/platform/audit-logs' && request.method === 'GET') {
        const page = Number(request.query.get('page') ?? '1')
        return jsonResponse({
          logs: [log],
          pagination: { page, pageSize: 20, total: 25, totalPages: 2 },
        })
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    const browser = userEvent.setup()
    renderAt('/platform/audit-logs?schoolId=school-1')

    expect(await screen.findByRole('heading', { name: 'Audit log' })).toBeInTheDocument()
    expect(await screen.findByText('SCHOOL_SUSPENDED')).toBeInTheDocument()
    const logsTable = screen.getByRole('table')
    expect(within(logsTable).getByText('Platform Admin')).toBeInTheDocument()
    expect(within(logsTable).getByText('platform@sam.local')).toBeInTheDocument()
    expect(within(logsTable).getByText('Bright Stars Academy')).toBeInTheDocument()
    expect(screen.getByText('{"reason":"Non-payment"}')).toBeInTheDocument()
    expect(screen.getByText('School · school-1')).toBeInTheDocument()
    expect(screen.getByLabelText('School ID')).toHaveValue('school-1')

    const initialCall = requests.find((request) => request.path === '/api/platform/audit-logs')
    expect(initialCall?.query.get('schoolId')).toBe('school-1')

    await browser.type(screen.getByLabelText('Action'), 'SCHOOL_SUSPENDED')
    await browser.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() =>
      expect(
        requests.some(
          (request) =>
            request.path === '/api/platform/audit-logs' &&
            request.query.get('action') === 'SCHOOL_SUSPENDED' &&
            request.query.get('schoolId') === 'school-1',
        ),
      ).toBe(true),
    )

    await browser.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() =>
      expect(
        requests.some(
          (request) =>
            request.path === '/api/platform/audit-logs' && request.query.get('page') === '2',
        ),
      ).toBe(true),
    )
    expect(await screen.findByText('Page 2 of 2 · 25 total')).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'Clear' }))
    await waitFor(() =>
      expect(
        requests.some(
          (request) =>
            request.path === '/api/platform/audit-logs' &&
            request.query.get('action') === null &&
            request.query.get('schoolId') === null,
        ),
      ).toBe(true),
    )
  })

  it('renders an ErrorBoundary fallback when a child throws', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    function Boom(): never {
      throw new Error('Render exploded')
    }
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/')
    expect(consoleError).toHaveBeenCalled()
  })

  it('shows, dismisses and auto-dismisses toast notifications', () => {
    function ToastTrigger() {
      const toast = useToast()
      return (
        <div>
          <button type="button" onClick={() => toast.success('Saved successfully')}>
            Show toast
          </button>
          <button type="button" onClick={() => toast.info('Auto notice', 1000)}>
            Show auto toast
          </button>
        </div>
      )
    }

    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show toast' }))
    const notifications = screen.getByLabelText('Notifications')
    expect(within(notifications).getByText('Saved successfully')).toBeInTheDocument()
    expect(within(notifications).getByRole('status')).toHaveTextContent('Saved successfully')

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByText('Saved successfully')).not.toBeInTheDocument()

    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: 'Show auto toast' }))
    expect(screen.getByText('Auto notice')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1100)
    })
    expect(screen.queryByText('Auto notice')).not.toBeInTheDocument()
  })

  it('downloads the student roster Excel export with auth and filename', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requests = installFetch((request) => {
      const auth = makeAuthHandler(adminMe)(request)
      if (auth) return auth
      if (request.path === '/api/schools/school-1/academic/classes') {
        return jsonResponse({ classes: [] })
      }
      if (request.path === '/api/schools/school-1/students') {
        return jsonResponse({ students: [] })
      }
      if (
        request.path === '/api/schools/school-1/students/export' &&
        request.method === 'GET'
      ) {
        return fileResponse('xlsx-bytes', 'student-roster.xlsx')
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    const createObjectURL = vi.fn(() => 'blob:mock-url')
    const revokeObjectURL = vi.fn()
    const originalCreateObjectURL = URL.createObjectURL
    const originalRevokeObjectURL = URL.revokeObjectURL
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      configurable: true,
      writable: true,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeObjectURL,
      configurable: true,
      writable: true,
    })
    const clickedAnchors: HTMLAnchorElement[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clickedAnchors.push(this)
    })

    try {
      const browser = userEvent.setup()
      renderAt('/admin/students')

      expect(await screen.findByRole('heading', { name: 'Students' })).toBeInTheDocument()
      await browser.click(screen.getByRole('button', { name: 'Export Excel' }))

      expect(await screen.findByText('Student roster exported.')).toBeInTheDocument()

      const exportCall = requests.find(
        (request) => request.path === '/api/schools/school-1/students/export',
      )
      expect(exportCall?.headers.Authorization).toBe('Bearer access-1')
      expect(createObjectURL).toHaveBeenCalled()
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url')
      expect(clickedAnchors).toHaveLength(1)
      expect(clickedAnchors[0]?.download).toBe('student-roster.xlsx')
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        value: originalCreateObjectURL,
        configurable: true,
        writable: true,
      })
      Object.defineProperty(URL, 'revokeObjectURL', {
        value: originalRevokeObjectURL,
        configurable: true,
        writable: true,
      })
    }
  })
})
