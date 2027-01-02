import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../lib/AuthProvider'
import { clearTokens } from '../lib/tokenStore'
import { ACTIVE_MODULES } from '../test/fixtures'
import type {
  FeePayment,
  FeeRrr,
  FeeSchedule,
  PaymentReceipt,
  PublicFeeSlip,
  PublicFeesConfig,
  StudentFeesResponse,
  StudentTermFee,
} from '../lib/types'
import { AppRoutes } from './AppRoutes'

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

const onboardingComplete = {
  required: false,
  mustChangePassword: false,
  requiresChannel: false,
  hasVerifiedChannel: true,
}

const adminSchool = {
  id: 'school-1',
  name: 'Bright Stars Academy',
  slug: 'bright-stars-academy',
  role: 'SCHOOL_ADMIN',
  modules: ACTIVE_MODULES,
}
const studentSchool = { ...adminSchool, role: 'STUDENT' }

const adminUser = {
  id: 'user-1',
  email: 'ada@example.com',
  phone: null,
  name: 'Ada Obi',
  platformRole: null,
  mustChangePassword: false,
}
const studentUser = {
  id: 'student-user-1',
  email: 'ada@students.example.com',
  phone: '08012345678',
  name: 'Ada Student',
  platformRole: null,
  mustChangePassword: false,
}

function mePayload(
  user: typeof adminUser | typeof studentUser,
  school: typeof adminSchool,
) {
  return { user, schools: [school], activeSchool: school, onboarding: onboardingComplete }
}

type RecordedRequest = { method: string; url: string; body?: unknown }

function parseBody(init?: RequestInit): unknown {
  if (typeof init?.body !== 'string') return init?.body
  try {
    return JSON.parse(init.body) as unknown
  } catch {
    return init.body
  }
}

function requestPath(url: string): string {
  return new URL(url, 'http://localhost').pathname
}

const sessionsResponse = {
  sessions: [
    {
      id: 'sess-1',
      schoolId: 'school-1',
      name: '2026/2027',
      type: 'MAIN',
      feesEnabled: true,
      startsAt: null,
      endsAt: null,
      terms: [
        {
          id: 'term-1',
          schoolId: 'school-1',
          sessionId: 'sess-1',
          name: 'First Term',
          startsAt: null,
          endsAt: null,
          isCurrent: true,
          session: { id: 'sess-1', name: '2026/2027' },
        },
      ],
    },
  ],
}

const classesResponse = {
  classes: [
    {
      id: 'class-1',
      schoolId: 'school-1',
      sessionId: 'sess-1',
      level: 'JSS 1',
      arm: 'A',
      session: { id: 'sess-1', name: '2026/2027', type: 'MAIN' },
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
    },
  ],
}

const summaryResponse = {
  counts: { total: 1, paid: 0, unpaid: 1 },
  totals: { billed: 20000, collected: 0, outstanding: 20000 },
}

function makeSchedule(overrides: Partial<FeeSchedule> = {}): FeeSchedule {
  const amount = overrides.amount ?? 20000
  return {
    id: 'schedule-1',
    schoolId: 'school-1',
    termId: 'term-1',
    classArmId: 'class-1',
    amount,
    status: 'DRAFT',
    publishedAt: null,
    publishedById: null,
    publishedBy: null,
    term: {
      id: 'term-1',
      name: 'First Term',
      startsAt: null,
      endsAt: null,
      isCurrent: true,
      sessionId: 'sess-1',
      sessionName: '2026/2027',
      sessionType: 'MAIN',
      feesEnabled: true,
    },
    classArm: { id: 'class-1', level: 'JSS 1', arm: 'A', label: 'JSS 1 A' },
    classLabel: 'JSS 1 A',
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
    ...overrides,
  }
}

function makeRrr(overrides: Partial<FeeRrr> = {}): FeeRrr {
  return {
    id: 'rrr-1',
    schoolId: 'school-1',
    studentId: 'student-1',
    studentTermFeeId: 'stf-1',
    rrr: '123456789012',
    orderId: 'SAM-ORDER-1',
    amount: 20000,
    status: 'ACTIVE',
    provider: 'MOCK',
    slipToken: 'token-1',
    slipPath: '/fees/slip/token-1',
    slipUrl: 'http://localhost:5173/fees/slip/token-1',
    expiresAt: '2027-04-01T00:00:00.000Z',
    lastCheckedAt: null,
    paidAt: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function makePayment(overrides: Partial<FeePayment> = {}): FeePayment {
  return {
    id: 'pay-1',
    schoolId: 'school-1',
    studentId: 'student-1',
    studentTermFeeId: 'stf-1',
    feeRrrId: 'rrr-1',
    rrr: '123456789012',
    amount: 20000,
    status: 'SUCCESS',
    receiptNo: 'RCPT-OAKRID-0001',
    paidAt: '2027-01-02T10:00:00.000Z',
    createdAt: '2027-01-02T10:00:00.000Z',
    updatedAt: '2027-01-02T10:00:00.000Z',
    ...overrides,
  }
}

function makeTermFee(
  options: { withRrr?: boolean; paid?: boolean } = {},
): StudentTermFee {
  const rrr = options.withRrr ? makeRrr(options.paid ? { status: 'PAID', paidAt: '2027-01-02T10:00:00.000Z' } : {}) : null
  const payment = options.paid ? makePayment() : null
  return {
    id: 'stf-1',
    schoolId: 'school-1',
    studentId: 'student-1',
    termId: 'term-1',
    classArmId: 'class-1',
    scheduleId: 'schedule-1',
    amount: 20000,
    paid: options.paid ? 20000 : 0,
    outstanding: options.paid ? 0 : 20000,
    status: options.paid ? 'PAID' : 'UNPAID',
    student: {
      id: 'student-1',
      userId: 'student-user-1',
      admissionNo: 'ADM101',
      fullName: 'Ada Student',
      email: 'ada@students.example.com',
      phone: '08012345678',
      status: 'ACTIVE',
    },
    term: {
      id: 'term-1',
      name: 'First Term',
      startsAt: null,
      endsAt: null,
      isCurrent: true,
      sessionId: 'sess-1',
      sessionName: '2026/2027',
      sessionType: 'MAIN',
      feesEnabled: true,
    },
    classArm: { id: 'class-1', level: 'JSS 1', arm: 'A', label: 'JSS 1 A' },
    classLabel: 'JSS 1 A',
    schedule: { id: 'schedule-1', amount: 20000, status: 'PUBLISHED' },
    rrr,
    rrrs: rrr ? [rrr] : [],
    payments: payment ? [payment] : [],
    createdAt: rrr ? '2027-01-01T00:00:00.000Z' : null,
    updatedAt: rrr ? '2027-01-01T00:00:00.000Z' : null,
  }
}

const schoolInfo = {
  id: 'school-1',
  name: 'Bright Stars Academy',
  slug: 'bright-stars-academy',
  logoUrl: null,
  address: '12 School Road',
  motto: 'Knowledge and Integrity',
}

function makeReceipt(): PaymentReceipt {
  const payment = makePayment()
  return {
    receiptNo: payment.receiptNo,
    issuedAt: payment.paidAt,
    payment: { ...payment, provider: 'MOCK' },
    student: {
      id: 'student-1',
      admissionNo: 'ADM101',
      fullName: 'Ada Student',
      email: 'ada@students.example.com',
    },
    term: {
      id: 'term-1',
      name: 'First Term',
      sessionId: 'sess-1',
      sessionName: '2026/2027',
    },
    classArm: { id: 'class-1', level: 'JSS 1', arm: 'A', label: 'JSS 1 A' },
    school: schoolInfo,
  }
}

const baseAuthHandlers = (
  user: typeof adminUser | typeof studentUser,
  school: typeof adminSchool,
) => (url: string, method: string): Response | null => {
  const path = requestPath(url)
  if (path.endsWith('/auth/refresh') && method === 'POST') {
    return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
  }
  if (path.endsWith('/auth/me')) return jsonResponse(mePayload(user, school))
  if (path.endsWith('/notifications/unread-count')) {
    return jsonResponse({ unreadCount: 0 })
  }
  return null
}

describe('Phase 4 — Sessions & School Fees and Remita', () => {
  beforeEach(() => {
    clearTokens()
    window.localStorage.clear()
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('lets an admin create, edit, delete and publish per-term fee schedules', async () => {
    const requests: RecordedRequest[] = []
    let schedules: FeeSchedule[] = []
    const authHandler = baseAuthHandlers(adminUser, adminSchool)

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = parseBody(init)
        requests.push({ method, url, body })
        const path = requestPath(url)
        const early = authHandler(url, method)
        if (early) return early

        if (path.endsWith('/schools/school-1/fees/summary')) {
          return jsonResponse(summaryResponse)
        }
        if (path.endsWith('/academic/sessions')) return jsonResponse(sessionsResponse)
        if (path.endsWith('/academic/classes')) return jsonResponse(classesResponse)
        if (path.endsWith('/fees/schedules') && method === 'GET') {
          return jsonResponse({ schedules })
        }
        if (path.endsWith('/fees/schedules') && method === 'POST') {
          const payload = body as { termId: string; classArmId: string; amount: number }
          schedules = [makeSchedule({ ...payload })]
          return jsonResponse({ schedule: schedules[0] }, 201)
        }
        if (path.endsWith('/fees/schedules/schedule-1') && method === 'PATCH') {
          const payload = body as { amount: number }
          schedules = schedules.map((schedule) => ({
            ...schedule,
            amount: payload.amount,
          }))
          return jsonResponse({ schedule: schedules[0] })
        }
        if (path.endsWith('/fees/schedules/schedule-1') && method === 'DELETE') {
          schedules = []
          return jsonResponse(null, 204)
        }
        if (path.endsWith('/fees/terms/term-1/publish') && method === 'POST') {
          schedules = schedules.map((schedule) => ({
            ...schedule,
            status: 'PUBLISHED',
            publishedAt: '2027-01-01T00:00:00.000Z',
          }))
          return jsonResponse({ publishedCount: schedules.length, schedules })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/fees')

    expect(
      await screen.findByRole('heading', { name: 'Sessions & School Fees', level: 1 }),
    ).toBeInTheDocument()
    expect(await screen.findByText('Fees overview')).toBeInTheDocument()
    expect(screen.getAllByText(/NGN 20,000/).length).toBeGreaterThan(0)

    await browser.click(screen.getByRole('tab', { name: /fee schedules/i }))
    expect(await screen.findByRole('heading', { name: 'Add fee schedule' })).toBeInTheDocument()

    await browser.selectOptions(screen.getByLabelText('Class arm'), 'class-1')
    await browser.type(screen.getByLabelText('Total amount (NGN)'), '20000')
    await browser.click(screen.getByRole('button', { name: 'Add draft schedule' }))

    expect(
      await screen.findByText('Fee schedule for JSS 1 A created as a draft.'),
    ).toBeInTheDocument()
    const createRequest = requests.find(
      (request) => request.method === 'POST' && request.url.endsWith('/fees/schedules'),
    )
    expect(createRequest?.body).toEqual({
      termId: 'term-1',
      classArmId: 'class-1',
      amount: 20000,
    })
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'Edit' }))
    const amountInput = screen.getByLabelText('Amount for JSS 1 A')
    await browser.clear(amountInput)
    await browser.type(amountInput, '25000')
    await browser.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Draft fee schedule updated.')).toBeInTheDocument()
    expect(await screen.findByText('NGN 25,000')).toBeInTheDocument()

    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await browser.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Draft fee schedule deleted.')).toBeInTheDocument()

    await browser.selectOptions(screen.getByLabelText('Class arm'), 'class-1')
    await browser.type(screen.getByLabelText('Total amount (NGN)'), '25000')
    await browser.click(screen.getByRole('button', { name: 'Add draft schedule' }))
    await screen.findByText('Fee schedule for JSS 1 A created as a draft.')
    await browser.click(screen.getByRole('button', { name: 'Publish term fees' }))
    expect(await screen.findByText(/Published 1 fee schedule/)).toBeInTheDocument()
    expect(await screen.findByText('Published & locked')).toBeInTheDocument()
    expect(
      screen.getByText('Locked — contact platform support to correct'),
    ).toBeInTheDocument()
  }, 20000)

  it('saves school-owned Remita settings without exposing secrets', async () => {
    const requests: RecordedRequest[] = []
    const authHandler = baseAuthHandlers(adminUser, adminSchool)

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = parseBody(init)
        requests.push({ method, url, body })
        const path = requestPath(url)
        const early = authHandler(url, method)
        if (early) return early
        if (path.endsWith('/fees/summary')) return jsonResponse(summaryResponse)
        if (path.endsWith('/academic/sessions')) return jsonResponse(sessionsResponse)
        if (path.endsWith('/academic/classes')) return jsonResponse(classesResponse)
        if (path.endsWith('/fees/settings/remita') && method === 'GET') {
          return jsonResponse({ mode: 'MOCK', configured: false, updatedAt: null })
        }
        if (path.endsWith('/fees/settings/remita') && method === 'PUT') {
          return jsonResponse({
            mode: 'LIVE',
            configured: true,
            updatedAt: '2027-01-03T12:00:00.000Z',
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/fees')

    await screen.findByRole('heading', { name: 'Sessions & School Fees', level: 1 })
    await browser.click(screen.getByRole('tab', { name: /remita settings/i }))
    expect(
      await screen.findByRole('heading', { name: 'School Remita account' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/SAM never holds school fee funds/i)).toBeInTheDocument()

    await browser.selectOptions(screen.getByLabelText('Mode'), 'LIVE')
    await browser.type(screen.getByLabelText('Merchant ID'), 'MER123')
    await browser.type(screen.getByLabelText('Service Type ID'), 'SVC456')
    await browser.type(screen.getByLabelText('API key'), 'secret-api-key')
    await browser.click(screen.getByRole('button', { name: 'Save Remita settings' }))

    expect(
      await screen.findByText(/Live Remita credentials saved encrypted/i),
    ).toBeInTheDocument()
    const save = requests.find(
      (request) => request.method === 'PUT' && request.url.endsWith('/fees/settings/remita'),
    )
    expect(save?.body).toEqual({
      mode: 'LIVE',
      merchantId: 'MER123',
      serviceTypeId: 'SVC456',
      apiKey: 'secret-api-key',
    })
  }, 20000)

  it('shows a student term fees, generates an RRR, simulates payment and prints a receipt', async () => {
    const requests: RecordedRequest[] = []
    const authHandler = baseAuthHandlers(studentUser, studentSchool)
    let feesData: StudentFeesResponse = {
      student: {
        id: 'student-1',
        admissionNo: 'ADM101',
        fullName: 'Ada Student',
        email: 'ada@students.example.com',
        phone: '08012345678',
      },
      enrollments: [
        {
          id: 'enr-1',
          sessionId: 'sess-1',
          session: { id: 'sess-1', name: '2026/2027', type: 'MAIN', feesEnabled: true },
          classArmId: 'class-1',
          classArm: { id: 'class-1', level: 'JSS 1', arm: 'A' },
          classLabel: 'JSS 1 A',
        },
      ],
      termFees: [makeTermFee()],
      summary: {
        totalTerms: 1,
        paidTerms: 0,
        unpaidTerms: 1,
        totals: { billed: 20000, paid: 0, outstanding: 20000 },
      },
      payments: [],
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = parseBody(init)
        requests.push({ method, url, body })
        const path = requestPath(url)
        const early = authHandler(url, method)
        if (early) return early
        if (path.endsWith('/schools/school-1/fees/me')) return jsonResponse(feesData)
        if (path.endsWith('/fees/me/terms/term-1/rrr') && method === 'POST') {
          const termFee = makeTermFee({ withRrr: true })
          feesData = { ...feesData, termFees: [termFee] }
          return jsonResponse({ rrr: makeRrr(), termFee, reused: false })
        }
        if (path.endsWith('/fees/me/rrrs/rrr-1/mock-pay') && method === 'POST') {
          const termFee = makeTermFee({ withRrr: true, paid: true })
          const payment = makePayment()
          feesData = {
            ...feesData,
            termFees: [termFee],
            summary: {
              totalTerms: 1,
              paidTerms: 1,
              unpaidTerms: 0,
              totals: { billed: 20000, paid: 20000, outstanding: 0 },
            },
            payments: [
              {
                ...payment,
                termId: 'term-1',
                termName: 'First Term',
                sessionId: 'sess-1',
                sessionName: '2026/2027',
                classLabel: 'JSS 1 A',
              },
            ],
          }
          return jsonResponse({ rrr: makeRrr({ status: 'PAID' }), payment, alreadyProcessed: false })
        }
        if (path.endsWith('/fees/payments/pay-1/receipt') && method === 'GET') {
          return jsonResponse(makeReceipt())
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/student/fees')

    expect(
      await screen.findByRole('heading', { name: 'School fees', level: 1 }),
    ).toBeInTheDocument()
    expect(await screen.findByText('Account summary')).toBeInTheDocument()
    expect(screen.getAllByText('NGN 20,000').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Fees' })).toHaveAttribute('href', '/student/fees')

    await browser.click(screen.getByRole('button', { name: 'Get RRR' }))
    expect(
      await screen.findByText('Your RRR 123456789012 was generated. Check your email and SMS for the slip link.'),
    ).toBeInTheDocument()
    expect(screen.getByText('123456789012')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open slip' })).toHaveAttribute(
      'href',
      '/fees/slip/token-1',
    )

    await browser.click(screen.getByRole('button', { name: 'Simulate payment' }))
    expect(
      await screen.findByText('Mock payment confirmed. Receipt RCPT-OAKRID-0001.'),
    ).toBeInTheDocument()
    expect(await screen.findByText('Paid in full')).toBeInTheDocument()
    expect(screen.getByText('RCPT-OAKRID-0001')).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'View receipt for RCPT-OAKRID-0001' }))
    const receiptRegion = await screen.findByRole('region', {
      name: 'Receipt RCPT-OAKRID-0001',
    })
    expect(within(receiptRegion).getByText('Bright Stars Academy')).toBeInTheDocument()
    expect(within(receiptRegion).getByText('NGN 20,000')).toBeInTheDocument()
    expect(within(receiptRegion).getByText('123456789012')).toBeInTheDocument()
    expect(
      within(receiptRegion).getByRole('button', { name: 'Print receipt' }),
    ).toBeInTheDocument()

    const requestRrr = requests.find(
      (request) => request.method === 'POST' && request.url.endsWith('/fees/me/terms/term-1/rrr'),
    )
    expect(requestRrr).toBeTruthy()
  }, 20000)

  it('renders the public fee request page and public mock-pay slip without auth', async () => {
    clearTokens()
    window.localStorage.clear()
    const requests: RecordedRequest[] = []
    const config: PublicFeesConfig = {
      enabled: true,
      school: { name: 'Bright Stars Academy', slug: 'bright-stars-academy' },
      sessions: [
        {
          id: 'sess-1',
          name: '2026/2027',
          type: 'MAIN',
          terms: [
            {
              id: 'term-1',
              name: 'First Term',
              isCurrent: true,
              startsAt: null,
              endsAt: null,
            },
          ],
        },
      ],
    }
    const slip: PublicFeeSlip = {
      slipToken: 'token-1',
      slipUrl: 'http://localhost:5173/fees/slip/token-1',
      rrr: '123456789012',
      amount: 20000,
      status: 'ACTIVE',
      provider: 'MOCK',
      mock: true,
      expiresAt: '2027-04-01T00:00:00.000Z',
      paidAt: null,
      createdAt: '2027-01-01T00:00:00.000Z',
      canMockPay: true,
      school: {
        ...schoolInfo,
      },
      student: { fullName: 'Ada Student', admissionNo: 'ADM101' },
      session: { id: 'sess-1', name: '2026/2027', type: 'MAIN' },
      term: { id: 'term-1', name: 'First Term', startsAt: null, endsAt: null },
      classArm: { id: 'class-1', label: 'JSS 1 A' },
      payment: null,
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = parseBody(init)
        requests.push({ method, url, body })
        const path = requestPath(url)
        if (path.endsWith('/public/sites/bright-stars-academy/fees') && method === 'GET') {
          return jsonResponse(config)
        }
        if (path.endsWith('/public/sites/bright-stars-academy/fees/request') && method === 'POST') {
          return jsonResponse({
            message:
              'If the details match a student record, the RRR will be sent to the registered email address and phone number.',
          })
        }
        if (path.endsWith('/public/fees/slips/token-1') && method === 'GET') {
          return jsonResponse(slip)
        }
        if (path.endsWith('/public/fees/slips/token-1/mock-pay') && method === 'POST') {
          return jsonResponse({
            ...slip,
            status: 'PAID',
            canMockPay: false,
            paidAt: '2027-01-02T10:00:00.000Z',
            payment: {
              receiptNo: 'RCPT-OAKRID-0001',
              amount: 20000,
              paidAt: '2027-01-02T10:00:00.000Z',
            },
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    const { unmount } = renderAt('/fees/request?school=bright-stars-academy')
    expect(
      await screen.findByRole('heading', { name: 'Request a fee RRR', level: 1 }),
    ).toBeInTheDocument()
    await screen.findByRole('option', { name: /2026\/2027/ })
    await browser.selectOptions(screen.getByLabelText('Session'), 'sess-1')
    await browser.type(screen.getByLabelText('Admission number'), 'ADM101')
    await browser.click(screen.getByRole('button', { name: 'Request RRR' }))
    expect(
      await screen.findByText(
        'If the details match a student record, the RRR will be sent to the registered email address and phone number.',
      ),
    ).toBeInTheDocument()
    const submitRequest = requests.find(
      (request) =>
        request.method === 'POST' &&
        request.url.endsWith('/public/sites/bright-stars-academy/fees/request'),
    )
    expect(submitRequest?.body).toEqual({
      sessionId: 'sess-1',
      termId: 'term-1',
      admissionNo: 'ADM101',
    })
    unmount()

    renderAt('/fees/slip/token-1')
    expect(
      await screen.findByRole('heading', { name: 'Bright Stars Academy' }),
    ).toBeInTheDocument()
    expect(screen.getByText('123456789012')).toBeInTheDocument()
    expect(screen.getAllByText('NGN 20,000').length).toBeGreaterThan(0)
    await browser.click(screen.getByRole('button', { name: 'Simulate mock payment' }))
    expect(await screen.findByText(/Receipt RCPT-OAKRID-0001/)).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Print slip' })).toBeInTheDocument(),
    )
    expect(screen.getByText('PAID')).toBeInTheDocument()
  }, 20000)
})
