import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../lib/AuthProvider'
import { clearTokens } from '../lib/tokenStore'
import { ACTIVE_MODULES } from '../test/fixtures'
import { AppRoutes } from './AppRoutes'

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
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
const staffSchool = { ...adminSchool, role: 'STAFF' }
const studentSchool = { ...adminSchool, role: 'STUDENT' }

const adminUser = {
  id: 'user-1',
  email: 'ada@example.com',
  phone: null,
  name: 'Ada Obi',
  platformRole: null,
  mustChangePassword: false,
}
const staffUser = {
  id: 'staff-user-1',
  email: 'grace@example.com',
  phone: null,
  name: 'Grace Teacher',
  platformRole: null,
  mustChangePassword: false,
}
const studentUser = {
  id: 'student-user-1',
  email: null,
  phone: '08012345678',
  name: 'Ada Student',
  platformRole: null,
  mustChangePassword: false,
}

function mePayload(
  user: typeof adminUser | typeof staffUser | typeof studentUser,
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

const reportCard = {
  school: {
    id: 'school-1',
    name: 'Bright Stars Academy',
    slug: 'bright-stars-academy',
    logoUrl: null,
    motto: 'Knowledge and Integrity',
    address: '12 School Road',
    primaryColor: null,
    secondaryColor: null,
  },
  student: {
    id: 'student-profile-1',
    admissionNo: 'ADM101',
    fullName: 'Ada Student',
    classArmId: 'class-1',
    classLabel: 'JSS 1 A',
  },
  classArm: { id: 'class-1', level: 'JSS 1', arm: 'A', label: 'JSS 1 A' },
  term: {
    id: 'term-1',
    name: 'First Term',
    sessionId: 'sess-1',
    sessionName: '2026/2027',
    startsAt: null,
    endsAt: null,
  },
  summary: {
    id: 'summary-1',
    total: 160,
    average: 80,
    grade: 'A',
    position: 1,
    subjectCount: 2,
    subjects: [
      {
        subjectId: 'subj-1',
        subjectName: 'Mathematics',
        components: [
          { componentId: 'comp-1', name: 'CA', maxScore: 40, value: 30 },
          { componentId: 'comp-2', name: 'Exam', maxScore: 60, value: 50 },
        ],
        total: 80,
        grade: 'A',
        remark: 'Excellent',
      },
      {
        subjectId: 'subj-2',
        subjectName: 'English',
        components: [
          { componentId: 'comp-1', name: 'CA', maxScore: 40, value: 30 },
          { componentId: 'comp-2', name: 'Exam', maxScore: 60, value: 50 },
        ],
        total: 80,
        grade: 'A',
        remark: 'Excellent',
      },
    ],
    attendancePresent: 58,
    attendanceTotal: 60,
    classTeacherRemark: 'Hardworking student',
    principalRemark: 'Keep it up',
    nextTermStartsAt: '2027-01-10T00:00:00.000Z',
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-20T09:00:00.000Z',
  },
  publication: {
    status: 'PUBLISHED',
    publishedAt: '2026-12-20T09:00:00.000Z',
    publishedById: 'user-1',
  },
}

const publishedTerms = {
  terms: [
    {
      termId: 'term-1',
      termName: 'First Term',
      sessionId: 'sess-1',
      sessionName: '2026/2027',
      isCurrent: true,
      classArmId: 'class-1',
      classLabel: 'JSS 1 A',
      summaryId: 'summary-1',
      publishedAt: '2026-12-20T09:00:00.000Z',
      startsAt: null,
      endsAt: null,
    },
  ],
  currentTerm: {
    id: 'term-1',
    name: 'First Term',
    sessionId: 'sess-1',
    sessionName: '2026/2027',
    startsAt: null,
    endsAt: null,
  },
}

describe('Phase 3 results processing and result checker', () => {
  beforeEach(() => {
    clearTokens()
    window.localStorage.clear()
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
  })

  it('lets an admin edit and save the grading scheme and assessment components', async () => {
    const requests: RecordedRequest[] = []
    let grading: unknown = { scheme: null }
    let components = [
      { id: 'comp-1', name: 'CA', maxScore: 40, order: 1 },
      { id: 'comp-2', name: 'Exam', maxScore: 60, order: 2 },
    ]

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = parseBody(init)
        requests.push({ method, url, body })

        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) return jsonResponse(mePayload(adminUser, adminSchool))
        if (url.endsWith('/schools/school-1/notifications/unread-count')) {
          return jsonResponse({ unreadCount: 0 })
        }
        if (url.endsWith('/schools/school-1/academic/sessions')) {
          return jsonResponse({ sessions: [] })
        }
        if (url.endsWith('/schools/school-1/academic/classes')) {
          return jsonResponse({ classes: [] })
        }
        if (url.endsWith('/schools/school-1/results/grading') && method === 'GET') {
          return jsonResponse(grading)
        }
        if (url.endsWith('/schools/school-1/results/grading') && method === 'PUT') {
          const payload = body as {
            name?: string
            bands: Array<{ min: number; max: number; letter: string; remark?: string }>
          }
          grading = {
            scheme: {
              id: 'scheme-1',
              name: payload.name ?? 'Default grading scheme',
              isActive: true,
              bands: payload.bands.map((band, index) => ({
                ...band,
                id: `band-${index + 1}`,
                order: index + 1,
              })),
              updatedAt: '2026-12-20T09:00:00.000Z',
            },
          }
          return jsonResponse(grading)
        }
        if (url.endsWith('/schools/school-1/results/components') && method === 'GET') {
          return jsonResponse({
            components,
            totalMaxScore: components.reduce((sum, component) => sum + component.maxScore, 0),
          })
        }
        if (url.endsWith('/schools/school-1/results/components') && method === 'PUT') {
          const payload = body as {
            components: Array<{ name: string; maxScore: number; order: number }>
          }
          components = payload.components.map((component, index) => ({
            id: `comp-${index + 1}`,
            ...component,
          }))
          return jsonResponse({
            components,
            totalMaxScore: components.reduce((sum, component) => sum + component.maxScore, 0),
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/results')

    expect(await screen.findByRole('heading', { name: 'Results', level: 1 })).toBeInTheDocument()

    await browser.click(screen.getByRole('tab', { name: /grading scheme/i }))
    expect(await screen.findByRole('heading', { name: 'Grading scheme' })).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByLabelText('Band 1 min')).toHaveValue(0),
    )

    await browser.clear(screen.getByLabelText('Band 2 min'))
    await browser.type(screen.getByLabelText('Band 2 min'), '41')
    await browser.click(screen.getByRole('button', { name: 'Save grading scheme' }))
    expect(
      await screen.findByText(/contiguous with no overlaps or gaps/i),
    ).toBeInTheDocument()
    expect(
      requests.filter((request) => request.method === 'PUT' && request.url.endsWith('/results/grading')),
    ).toHaveLength(0)

    await browser.clear(screen.getByLabelText('Band 2 min'))
    await browser.type(screen.getByLabelText('Band 2 min'), '40')
    await browser.click(screen.getByRole('button', { name: 'Save grading scheme' }))
    expect(await screen.findByText('Grading scheme saved.')).toBeInTheDocument()
    const gradingPut = requests.find(
      (request) => request.method === 'PUT' && request.url.endsWith('/results/grading'),
    )
    expect(gradingPut?.body).toMatchObject({
      bands: [
        { min: 0, max: 39, letter: 'F' },
        { min: 40, max: 69, letter: 'C' },
        { min: 70, max: 100, letter: 'A' },
      ],
    })

    await browser.click(screen.getByRole('tab', { name: /assessment components/i }))
    expect(
      await screen.findByRole('heading', { name: 'Assessment components' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('Total max score: 100 / 100')).toBeInTheDocument()

    const examMax = await screen.findByLabelText('Component 2 max score')
    await browser.clear(examMax)
    await browser.type(examMax, '50')
    expect(screen.getByText('Total max score: 90 / 100')).toBeInTheDocument()
    await browser.click(screen.getByRole('button', { name: 'Save assessment components' }))
    expect(await screen.findByText(/must sum to 100/i)).toBeInTheDocument()

    await browser.clear(screen.getByLabelText('Component 2 max score'))
    await browser.type(screen.getByLabelText('Component 2 max score'), '60')
    await browser.click(screen.getByRole('button', { name: 'Save assessment components' }))
    expect(await screen.findByText('Assessment components saved.')).toBeInTheDocument()
    const componentsPut = requests.find(
      (request) => request.method === 'PUT' && request.url.endsWith('/results/components'),
    )
    expect(componentsPut?.body).toEqual({
      components: [
        { name: 'CA', maxScore: 40, order: 1 },
        { name: 'Exam', maxScore: 60, order: 2 },
      ],
    })
  })

  it('lets a teacher enter and save scores for an assigned class and subject', async () => {
    const requests: RecordedRequest[] = []
    let savedPayload: unknown = null

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = parseBody(init)
        requests.push({ method, url, body })

        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) return jsonResponse(mePayload(staffUser, staffSchool))
        if (url.endsWith('/schools/school-1/notifications/unread-count')) {
          return jsonResponse({ unreadCount: 0 })
        }
        if (url.endsWith('/schools/school-1/results/assignments')) {
          return jsonResponse({
            assignments: [
              {
                id: 'assign-1',
                classArmId: 'class-1',
                classLabel: 'JSS 1 A',
                subjectId: 'subj-1',
                subjectName: 'Mathematics',
                subjectCode: 'MTH',
              },
            ],
          })
        }
        if (url.endsWith('/schools/school-1/academic/sessions')) {
          return jsonResponse({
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
          })
        }
        if (url.includes('/schools/school-1/results/grid') && method === 'GET') {
          return jsonResponse({
            classArm: { id: 'class-1', level: 'JSS 1', arm: 'A', label: 'JSS 1 A' },
            subject: { id: 'subj-1', name: 'Mathematics', code: 'MTH' },
            term: { id: 'term-1', name: 'First Term', sessionId: 'sess-1', sessionName: '2026/2027' },
            students: [
              { id: 'student-profile-1', admissionNo: 'ADM101', fullName: 'Ada Student' },
              { id: 'student-profile-2', admissionNo: 'ADM102', fullName: 'Bola Student' },
            ],
            components: [
              { id: 'comp-1', name: 'CA', maxScore: 40, order: 1 },
              { id: 'comp-2', name: 'Exam', maxScore: 60, order: 2 },
            ],
            scores: [
              {
                studentId: 'student-profile-1',
                componentId: 'comp-1',
                value: 20,
                enteredBy: 'staff-user-1',
                updatedAt: '2026-12-20T09:00:00.000Z',
              },
            ],
            publication: { id: 'pub-1', status: 'DRAFT', publishedAt: null },
            locked: false,
          })
        }
        if (url.endsWith('/schools/school-1/results/scores') && method === 'PUT') {
          savedPayload = body
          return jsonResponse({ saved: 2 })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/staff/scores')

    expect(await screen.findByRole('heading', { name: 'Score entry', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('Ada Student')).toBeInTheDocument()

    const examInput = await screen.findByLabelText('Ada Student Exam')
    expect(await screen.findByLabelText('Ada Student CA')).toHaveValue(20)
    await browser.type(examInput, '50')

    // Out-of-range scores are caught before hitting the API.
    const bolaCa = screen.getByLabelText('Bola Student CA')
    await browser.type(bolaCa, '45')
    await browser.click(screen.getByRole('button', { name: 'Save scores' }))
    expect(
      await screen.findByText('Bola Student — CA must be between 0 and 40.'),
    ).toBeInTheDocument()
    expect(savedPayload).toBeNull()

    await browser.clear(bolaCa)
    await browser.type(bolaCa, '15')
    await browser.click(screen.getByRole('button', { name: 'Save scores' }))
    expect(await screen.findByText('Scores saved.')).toBeInTheDocument()
    expect(savedPayload).toEqual({
      classArmId: 'class-1',
      subjectId: 'subj-1',
      termId: 'term-1',
      scores: [
        { studentId: 'student-profile-1', componentId: 'comp-1', value: 20 },
        { studentId: 'student-profile-1', componentId: 'comp-2', value: 50 },
        { studentId: 'student-profile-2', componentId: 'comp-1', value: 15 },
        { studentId: 'student-profile-2', componentId: 'comp-2', value: null },
      ],
    })
    expect(
      requests.some(
        (request) => request.method === 'PUT' && request.url.endsWith('/results/scores'),
      ),
    ).toBe(true)
  })

  it('shows a student their published report card with breakdown and remarks', async () => {
    const requests: RecordedRequest[] = []

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = parseBody(init)
        requests.push({ method, url, body })

        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) return jsonResponse(mePayload(studentUser, studentSchool))
        if (url.endsWith('/schools/school-1/notifications/unread-count')) {
          return jsonResponse({ unreadCount: 0 })
        }
        if (url.endsWith('/schools/school-1/results/me/terms')) {
          return jsonResponse(publishedTerms)
        }
        if (url.endsWith('/schools/school-1/results/me/term-1')) {
          return jsonResponse(reportCard)
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/student/results')

    expect(await screen.findByRole('heading', { name: 'Results', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('Mathematics')).toBeInTheDocument()
    expect(screen.getByText('English')).toBeInTheDocument()
    expect(screen.getAllByText('CA: 30/40 · Exam: 50/60')).toHaveLength(2)
    expect(screen.getByText('58 / 60 days')).toBeInTheDocument()
    expect(screen.getByText('Hardworking student')).toBeInTheDocument()
    expect(screen.getByText('Keep it up')).toBeInTheDocument()
    expect(screen.getByText('Class position')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Print report card' })).toBeInTheDocument()
    expect(
      requests.some((request) => request.url.endsWith('/results/me/term-1')),
    ).toBe(true)

    // The published term is selectable.
    await browser.selectOptions(screen.getByLabelText('Published term'), 'term-1')
    expect(screen.getByLabelText('Published term')).toHaveValue('term-1')
  })

  it('shows the fee-gated blocked state with outstanding balance and fees link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'

        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) return jsonResponse(mePayload(studentUser, studentSchool))
        if (url.endsWith('/schools/school-1/notifications/unread-count')) {
          return jsonResponse({ unreadCount: 0 })
        }
        if (url.endsWith('/schools/school-1/results/me/terms')) {
          return jsonResponse(publishedTerms)
        }
        if (url.endsWith('/schools/school-1/results/me/term-1')) {
          return jsonResponse(
            {
              error: {
                code: 'FEE_GATING',
                message: 'Results are blocked until outstanding fees for this term are cleared',
                details: { balance: 12500 },
              },
            },
            403,
          )
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    renderAt('/student/results')

    expect(await screen.findByRole('heading', { name: 'Results', level: 1 })).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: /results are fee-gated/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Outstanding balance:/)).toBeInTheDocument()
    expect(screen.getByText(/12,500/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to fees' })).toHaveAttribute(
      'href',
      '/student/fees',
    )
    expect(screen.queryByText('Mathematics')).not.toBeInTheDocument()
    // The term list still shows the term is published.
    await waitFor(() =>
      expect(screen.getByLabelText('Published term')).toHaveValue('term-1'),
    )
  })
})
