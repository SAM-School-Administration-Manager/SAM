import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../lib/AuthProvider'
import * as navigation from '../lib/navigation'
import { clearTokens } from '../lib/tokenStore'
import { ACTIVE_MODULES } from '../test/fixtures'
import type {
  FeeItem,
  Invoice,
  Payment,
  PaymentReceipt,
  StudentFeesResponse,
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
  return new URL(url).pathname
}

const termSummary = {
  id: 'term-1',
  name: 'First Term',
  sessionId: 'sess-1',
  sessionName: '2026/2027',
  startsAt: null,
  endsAt: null,
}

const sessionsResponse = {
  sessions: [
    {
      id: 'sess-1',
      schoolId: 'school-1',
      name: '2026/2027',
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
      level: 'JSS 1',
      arm: 'A',
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
    },
  ],
}

const summaryResponse = {
  counts: { UNPAID: 1, PARTIAL: 1, PAID: 0, total: 2 },
  totals: { billed: 40000, collected: 5000, outstanding: 35000 },
}

function makeFeeItem(overrides: Partial<FeeItem> = {}): FeeItem {
  return {
    id: 'item-1',
    schoolId: 'school-1',
    name: 'Tuition',
    amount: 25000,
    termId: 'term-1',
    classArmId: 'class-1',
    dueDate: '2026-10-01T00:00:00.000Z',
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
    term: {
      id: 'term-1',
      name: 'First Term',
      sessionId: 'sess-1',
      sessionName: '2026/2027',
    },
    classArm: { id: 'class-1', level: 'JSS 1', arm: 'A', label: 'JSS 1 A' },
    classLabel: 'JSS 1 A',
    ...overrides,
  }
}

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay-1',
    schoolId: 'school-1',
    invoiceId: 'inv-1',
    studentId: 'student-1',
    amount: 8000,
    method: 'CASH',
    providerRef: 'MAN-1',
    reference: 'CASH-1',
    status: 'SUCCESS',
    paidAt: '2026-09-15T10:00:00.000Z',
    recordedBy: 'user-1',
    receiptNo: 'RCPT-OAKRID-0001',
    note: null,
    createdAt: '2026-09-15T10:00:00.000Z',
    updatedAt: '2026-09-15T10:00:00.000Z',
    ...overrides,
  }
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  const total = overrides.total ?? 20000
  const lines = overrides.lines ?? [
    {
      id: 'line-1',
      feeItemId: 'item-1',
      description: 'Tuition',
      amount: total,
      feeItem: { id: 'item-1', name: 'Tuition' },
    },
  ]
  const payments = overrides.payments ?? []
  const paid =
    overrides.paid ??
    payments
      .filter((payment) => payment.status === 'SUCCESS')
      .reduce((sum, payment) => sum + payment.amount, 0)
  return {
    id: 'inv-1',
    schoolId: 'school-1',
    studentId: 'student-1',
    termId: 'term-1',
    total,
    status: 'UNPAID',
    dueDate: '2026-10-01T00:00:00.000Z',
    paid,
    balance: Math.max(0, total - paid),
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
    student: {
      id: 'student-1',
      userId: 'student-user-1',
      admissionNo: 'ADM101',
      fullName: 'Ada Student',
      email: 'ada@students.example.com',
      classArmId: 'class-1',
      classLabel: 'JSS 1 A',
    },
    term: termSummary,
    lines,
    lineCount: lines.length,
    payments,
    ...overrides,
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

function makeReceipt(invoice: Invoice, payment: Payment): PaymentReceipt {
  return {
    receiptNo: payment.receiptNo ?? 'RCPT-OAKRID-0001',
    issuedAt: payment.paidAt ?? payment.createdAt,
    payment: { ...payment, recordedByName: 'Ada Obi' },
    invoice,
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

describe('Phase 4 fees and Paystack', () => {
  beforeEach(() => {
    clearTokens()
    window.localStorage.clear()
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lets an admin manage fee items and generate invoices from the fees page', async () => {
    const requests: RecordedRequest[] = []
    let items: FeeItem[] = []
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
        if (path.endsWith('/fees/items') && method === 'GET') {
          return jsonResponse({ items })
        }
        if (path.endsWith('/fees/items') && method === 'POST') {
          const payload = body as {
            name: string
            amount: number
            termId: string | null
            classArmId: string | null
            dueDate: string | null
          }
          items = [
            makeFeeItem({
              name: payload.name,
              amount: payload.amount,
              termId: payload.termId,
              classArmId: payload.classArmId,
              dueDate: payload.dueDate,
            }),
          ]
          return jsonResponse({ item: items[0] }, 201)
        }
        if (path.endsWith('/fees/items/item-1') && method === 'PATCH') {
          const payload = body as { name?: string; amount?: number }
          items = items.map((item) => ({ ...item, ...payload }))
          return jsonResponse({ item: items[0] })
        }
        if (path.endsWith('/fees/items/item-1') && method === 'DELETE') {
          items = []
          return jsonResponse(null, 204)
        }
        if (path.endsWith('/fees/invoices/generate') && method === 'POST') {
          return jsonResponse(
            {
              created: 1,
              skipped: 0,
              total: 1,
              skippedExisting: 0,
              skippedNoItems: 0,
              invoiceIds: ['inv-1'],
            },
            201,
          )
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/fees')

    expect(await screen.findByRole('heading', { name: 'Fees', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('Fees overview')).toBeInTheDocument()
    expect(screen.getAllByText(/NGN 40,000/).length).toBeGreaterThan(0)

    await browser.click(screen.getByRole('tab', { name: /fee items/i }))
    expect(await screen.findByRole('heading', { name: 'Add fee item' })).toBeInTheDocument()

    await browser.type(screen.getByLabelText('Fee item name'), 'Tuition')
    await browser.type(screen.getByLabelText('Amount (NGN)'), '25000')
    await browser.selectOptions(screen.getByLabelText('Term (optional)'), 'term-1')
    await browser.selectOptions(screen.getByLabelText('Class (optional)'), 'class-1')
    await browser.type(screen.getByLabelText('Due date (optional)'), '2026-10-01')
    await browser.click(screen.getByRole('button', { name: 'Add fee item' }))

    expect(await screen.findByText('Fee item "Tuition" created.')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Edit Tuition' })).toBeInTheDocument()
    const createRequest = requests.find(
      (request) => request.method === 'POST' && request.url.endsWith('/fees/items'),
    )
    expect(createRequest?.body).toEqual({
      name: 'Tuition',
      amount: 25000,
      termId: 'term-1',
      classArmId: 'class-1',
      dueDate: '2026-10-01',
    })

    await browser.click(screen.getByRole('button', { name: 'Edit Tuition' }))
    expect(await screen.findByRole('heading', { name: 'Edit fee item' })).toBeInTheDocument()
    const amountInput = screen.getByLabelText('Amount (NGN)')
    await browser.clear(amountInput)
    await browser.type(amountInput, '30000')
    await browser.click(screen.getByRole('button', { name: 'Save fee item' }))

    expect(await screen.findByText('Fee item "Tuition" updated.')).toBeInTheDocument()
    const patchRequest = requests.find(
      (request) => request.method === 'PATCH' && request.url.endsWith('/fees/items/item-1'),
    )
    expect(patchRequest?.body).toMatchObject({
      name: 'Tuition',
      amount: 30000,
      termId: 'term-1',
      classArmId: 'class-1',
      dueDate: '2026-10-01',
    })

    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await browser.click(screen.getByRole('button', { name: 'Delete Tuition' }))
    expect(await screen.findByText('Fee item deleted.')).toBeInTheDocument()
    expect(
      requests.some(
        (request) => request.method === 'DELETE' && request.url.endsWith('/fees/items/item-1'),
      ),
    ).toBe(true)

    await browser.click(screen.getByRole('tab', { name: /generate invoices/i }))
    expect(
      await screen.findByRole('heading', { name: 'Generate invoices' }),
    ).toBeInTheDocument()
    await browser.click(screen.getByRole('button', { name: 'Generate invoices' }))
    expect(await screen.findByText(/Generated 1 invoice/)).toBeInTheDocument()
    const generateRequest = requests.find(
      (request) =>
        request.method === 'POST' && request.url.endsWith('/fees/invoices/generate'),
    )
    expect(generateRequest?.body).toEqual({ termId: 'term-1', classArmId: null })
  })

  it('lets an admin inspect an invoice, record a manual payment and print the receipt', async () => {
    const requests: RecordedRequest[] = []
    const authHandler = baseAuthHandlers(adminUser, adminSchool)
    let currentInvoice = makeInvoice()
    let currentPayment: Payment | null = null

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

        if (path.endsWith('/academic/sessions')) return jsonResponse(sessionsResponse)
        if (path.endsWith('/academic/classes')) return jsonResponse(classesResponse)
        if (path.endsWith('/fees/invoices') && method === 'GET') {
          return jsonResponse({
            invoices: [currentInvoice],
            pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
          })
        }
        if (path.endsWith('/fees/invoices/inv-1') && method === 'GET') {
          return jsonResponse({ invoice: currentInvoice })
        }
        if (path.endsWith('/fees/invoices/inv-1/payments') && method === 'POST') {
          const payload = body as {
            amount: number
            method: 'CASH' | 'TRANSFER'
            reference?: string
          }
          currentPayment = makePayment({
            id: 'pay-1',
            amount: payload.amount,
            method: payload.method,
            reference: payload.reference ?? null,
            receiptNo: 'RCPT-OAKRID-0001',
          })
          currentInvoice = makeInvoice({
            status: 'PARTIAL',
            paid: payload.amount,
            balance: currentInvoice.total - payload.amount,
            payments: [currentPayment],
          })
          return jsonResponse({ payment: currentPayment, invoice: currentInvoice }, 201)
        }
        if (path.endsWith('/fees/payments/pay-1/receipt') && method === 'GET') {
          return jsonResponse(makeReceipt(currentInvoice, currentPayment!))
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/fees')

    expect(await screen.findByRole('heading', { name: 'Fees', level: 1 })).toBeInTheDocument()
    await browser.click(screen.getByRole('tab', { name: /^invoices/i }))
    expect(await screen.findByText('Ada Student')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export Excel' })).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'View invoice for Ada Student' }))
    expect(await screen.findByRole('heading', { name: 'Record manual payment' })).toBeInTheDocument()
    expect(screen.getByText('Invoice lines')).toBeInTheDocument()

    await browser.type(screen.getByLabelText('Amount (NGN)'), '8000')
    await browser.selectOptions(screen.getByLabelText('Payment method'), 'TRANSFER')
    await browser.type(screen.getByLabelText('Payment reference (optional)'), 'TXN-55')
    await browser.click(screen.getByRole('button', { name: 'Record payment' }))

    expect(
      await screen.findByText('Payment recorded. Receipt RCPT-OAKRID-0001.'),
    ).toBeInTheDocument()
    const paymentRequest = requests.find(
      (request) =>
        request.method === 'POST' && request.url.endsWith('/fees/invoices/inv-1/payments'),
    )
    expect(paymentRequest?.body).toEqual({
      amount: 8000,
      method: 'TRANSFER',
      reference: 'TXN-55',
    })

    const receiptButton = await screen.findByRole('button', {
      name: 'View receipt for RCPT-OAKRID-0001',
    })
    await browser.click(receiptButton)
    const receiptRegion = await screen.findByRole('region', {
      name: 'Receipt RCPT-OAKRID-0001',
    })
    expect(within(receiptRegion).getByText('Bright Stars Academy')).toBeInTheDocument()
    expect(within(receiptRegion).getByText('NGN 8,000')).toBeInTheDocument()
    expect(
      within(receiptRegion).getByRole('button', { name: 'Print receipt' }),
    ).toBeInTheDocument()
  })

  it('saves Paystack subaccount settings from the school settings page', async () => {
    const requests: RecordedRequest[] = []
    const schoolDetail = {
      id: 'school-1',
      name: 'Bright Stars Academy',
      slug: 'bright-stars-academy',
      status: 'ACTIVE',
      settings: {},
      modules: {
        results: true,
        fees: true,
        announcements: true,
        admissions: true,
        timetable: true,
        website: true,
      },
      createdAt: '2026-12-18T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z',
    }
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
        if (path.endsWith('/schools/school-1') && method === 'GET') {
          return jsonResponse(schoolDetail)
        }
        if (path.endsWith('/schools/school-1') && method === 'PATCH') {
          const payload = body as { settings: Record<string, unknown> }
          return jsonResponse({
            ...schoolDetail,
            settings: { ...schoolDetail.settings, ...payload.settings },
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/settings')

    expect(
      await screen.findByRole('heading', { name: 'School settings', level: 1 }),
    ).toBeInTheDocument()
    await browser.type(await screen.findByLabelText('Paystack subaccount code'), 'ACCT_test123')
    await browser.type(screen.getByLabelText('Subaccount business name'), 'Bright Stars Academy')
    await browser.type(screen.getByLabelText('Bank name'), 'Test Bank')
    await browser.type(screen.getByLabelText('Account number'), '0123456789')
    await browser.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByText('School settings saved.')).toBeInTheDocument()
    const patch = requests.find((request) => request.method === 'PATCH')
    expect(patch?.body).toMatchObject({
      settings: {
        paystackSubaccountCode: 'ACCT_test123',
        paystackSubaccountName: 'Bright Stars Academy',
        paystackBankName: 'Test Bank',
        paystackAccountNumber: '0123456789',
      },
    })
  })

  it('shows a student their fees, receipts and starts a Paystack payment', async () => {
    const requests: RecordedRequest[] = []
    const authHandler = baseAuthHandlers(studentUser, studentSchool)
    const priorPayment = makePayment({
      id: 'pay-0',
      amount: 5000,
      method: 'PAYSTACK',
      receiptNo: 'RCPT-OAKRID-0001',
      providerRef: 'SAM-PRIOR',
    })
    const invoice = makeInvoice({
      status: 'PARTIAL',
      total: 20000,
      paid: 5000,
      balance: 15000,
      payments: [priorPayment],
    })
    const feesData: StudentFeesResponse = {
      student: { id: 'student-1', admissionNo: 'ADM101', fullName: 'Ada Student' },
      invoices: [invoice],
      summary: {
        invoiceCount: 1,
        counts: { UNPAID: 0, PARTIAL: 1, PAID: 0 },
        totals: { billed: 20000, paid: 5000, outstanding: 15000 },
      },
      payments: [
        {
          ...priorPayment,
          invoiceId: invoice.id,
          termName: 'First Term',
          sessionName: '2026/2027',
        },
      ],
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
        if (path.endsWith('/fees/payments/pay-0/receipt')) {
          return jsonResponse(makeReceipt(invoice, priorPayment))
        }
        if (path.endsWith('/payments/paystack/initialize') && method === 'POST') {
          return jsonResponse({
            authorizationUrl: 'https://checkout.paystack.com/mock-checkout',
            reference: 'SAM-ABC123',
            amount: 15000,
            accessCode: 'mock_code',
            paymentId: 'pay-new',
            provider: 'mock',
            mock: true,
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )
    const redirectSpy = vi
      .spyOn(navigation, 'redirectToExternal')
      .mockImplementation(() => {})

    const browser = userEvent.setup()
    renderAt('/student/fees')

    expect(await screen.findByRole('heading', { name: 'Fees', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('Account summary')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Fees' })).toHaveAttribute('href', '/student/fees')
    expect(screen.getAllByText('NGN 15,000').length).toBeGreaterThan(0)
    expect(screen.getByText('RCPT-OAKRID-0001')).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'View receipt for RCPT-OAKRID-0001' }))
    const receiptRegion = await screen.findByRole('region', {
      name: 'Receipt RCPT-OAKRID-0001',
    })
    expect(within(receiptRegion).getByText('Bright Stars Academy')).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'Pay now' }))
    await waitFor(() =>
      expect(redirectSpy).toHaveBeenCalledWith('https://checkout.paystack.com/mock-checkout'),
    )
    const initializeRequest = requests.find(
      (request) =>
        request.method === 'POST' && request.url.endsWith('/payments/paystack/initialize'),
    )
    expect(initializeRequest?.body).toEqual({ invoiceId: 'inv-1' })
  })

  it('verifies a Paystack callback reference and shows the result', async () => {
    const requests: RecordedRequest[] = []
    const authHandler = baseAuthHandlers(studentUser, studentSchool)
    const payment = makePayment({
      amount: 15000,
      method: 'PAYSTACK',
      receiptNo: 'RCPT-OAKRID-0002',
      providerRef: 'SAM-123',
    })
    const invoice = makeInvoice({
      status: 'PAID',
      total: 20000,
      paid: 20000,
      balance: 0,
      payments: [payment],
    })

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
        if (path.endsWith('/payments/paystack/verify') && method === 'POST') {
          return jsonResponse({
            status: 'SUCCESS',
            alreadyProcessed: false,
            payment,
            invoice,
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    renderAt('/student/fees/callback?reference=SAM-123&mock=1')

    expect(
      await screen.findByRole('heading', { name: 'Payment status', level: 1 }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: 'Payment successful' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Mock Paystack mode is on/)).toBeInTheDocument()
    expect(screen.getByText('RCPT-OAKRID-0002')).toBeInTheDocument()
    expect(screen.getByText(/NGN 15,000/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to fees' })).toHaveAttribute(
      'href',
      '/student/fees',
    )
    const verifyRequest = requests.find(
      (request) =>
        request.method === 'POST' && request.url.endsWith('/payments/paystack/verify'),
    )
    expect(verifyRequest?.body).toEqual({ reference: 'SAM-123' })
  })
})
