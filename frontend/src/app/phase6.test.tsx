import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../lib/AuthProvider'
import { clearTokens } from '../lib/tokenStore'
import type {
  AdmissionApplication,
  PublicSchoolResponse,
  TimetablePeriod,
  TimetableSlot,
  TimetableView,
} from '../lib/types'
import { AppRoutes } from './AppRoutes'

const hostState = vi.hoisted(() => ({ hostname: 'localhost' }))

vi.mock('../lib/slug', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/slug')>()
  return {
    ...actual,
    currentSchoolSlug: (override?: string) =>
      actual.currentSchoolSlug(override ?? hostState.hostname),
  }
})

vi.mock('../lib/host', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/host')>()
  return {
    ...actual,
    currentHost: (override?: string) => override ?? `${hostState.hostname}:5173`,
  }
})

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
  email: 'bello@example.com',
  phone: null,
  name: 'Mr Bello',
  platformRole: null,
  mustChangePassword: false,
}
const studentUser = {
  id: 'student-user-1',
  email: 'chidi@students.example.com',
  phone: '08012345678',
  name: 'Chidi Student',
  platformRole: null,
  mustChangePassword: false,
}

function mePayload(
  user: typeof adminUser | typeof staffUser | typeof studentUser,
  school: typeof adminSchool | typeof staffSchool | typeof studentSchool,
) {
  return { user, schools: [school], activeSchool: school, onboarding: onboardingComplete }
}

function authRequests(
  payload: ReturnType<typeof mePayload>,
): (request: RecordedRequest) => Response | undefined {
  return (request) => {
    if (request.path.endsWith('/auth/refresh')) {
      return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
    }
    if (request.path.endsWith('/auth/me')) return jsonResponse(payload)
    return undefined
  }
}

const publicSchool: PublicSchoolResponse = {
  school: {
    id: 'school-1',
    name: 'Demo Academy',
    slug: 'demo',
    theme: { logoUrl: null, primaryColor: '#123456', secondaryColor: '#F1A501' },
    settings: {
      logoUrl: null,
      primaryColor: '#123456',
      secondaryColor: '#F1A501',
      contactEmail: 'hello@demo.edu.ng',
      contactPhone: '+234 800 000 0000',
      address: '12 School Road, Lagos',
      motto: 'Excellence in every learner',
    },
    modules: {
      results: true,
      fees: true,
      announcements: true,
      admissions: true,
      timetable: true,
      website: true,
    },
  },
  navigation: [
    { id: 'page-home', slug: 'home', title: 'Home', isHome: true },
    { id: 'page-admissions', slug: 'admissions', title: 'Admissions', isHome: false },
  ],
  homePageSlug: 'home',
}

const classes = [
  { id: 'class-1', level: 'JSS 1', arm: 'A', label: 'JSS 1 A' },
  { id: 'class-2', level: 'JSS 1', arm: 'B', label: 'JSS 1 B' },
]

const periods: TimetablePeriod[] = [
  { id: 'p1', label: 'Period 1', startTime: '08:00', endTime: '08:45', order: 0 },
  { id: 'p2', label: 'Period 2', startTime: '08:45', endTime: '09:30', order: 1 },
]

const days = [
  { value: 1, name: 'Monday' },
  { value: 2, name: 'Tuesday' },
  { value: 3, name: 'Wednesday' },
  { value: 4, name: 'Thursday' },
  { value: 5, name: 'Friday' },
]

function makeApplication(overrides: Partial<AdmissionApplication> = {}): AdmissionApplication {
  return {
    id: 'app-1',
    schoolId: 'school-1',
    applicantName: 'Chidi Obi',
    applicantEmail: 'chidi@example.com',
    applicantPhone: '08012345678',
    guardianName: 'Mr Obi',
    guardianPhone: '08098765432',
    dateOfBirth: '2012-05-10',
    gender: 'Male',
    address: '5 Unity Close, Enugu',
    classAppliedId: 'class-1',
    classApplied: { ...classes[0]!, label: 'JSS 1 A' },
    answers: {},
    status: 'NEW',
    notes: null,
    reviewedById: null,
    reviewedBy: null,
    reviewedAt: null,
    convertedStudentId: null,
    convertedStudent: null,
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-20T09:00:00.000Z',
    ...overrides,
  }
}

function makeSlot(overrides: Partial<TimetableSlot> = {}): TimetableSlot {
  return {
    id: 'slot-1',
    classArmId: 'class-1',
    dayOfWeek: 1,
    periodId: 'p1',
    subjectId: 'subj-1',
    staffId: 'staff-user-1',
    period: periods[0]!,
    subject: { id: 'subj-1', name: 'Mathematics', code: 'MTH' },
    staff: { id: 'staff-user-1', name: 'Mr Bello' },
    ...overrides,
  }
}

describe('phase 6 — admissions and timetable', () => {
  beforeEach(() => {
    clearTokens()
    window.localStorage.clear()
    hostState.hostname = 'localhost'
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('submits the public admissions form with host, fields and class', async () => {
    hostState.hostname = 'demo.localhost'
    const requests = installFetch((request) => {
      const { method, path } = request
      if (path === '/api/public/school') return jsonResponse(publicSchool)
      if (path === '/api/public/sites/demo/pages/admissions') {
        return jsonResponse({
          school: publicSchool.school,
          page: {
            id: 'page-admissions',
            slug: 'admissions',
            title: 'Admissions',
            isHome: false,
            seoTitle: null,
            seoDescription: null,
            updatedAt: '2026-12-26T00:00:00.000Z',
            blocks: [
              {
                id: 'block-admissions',
                type: 'admissions',
                order: 0,
                config: {
                  heading: 'Admissions 2026',
                  body: 'Apply to join our school.',
                  showForm: true,
                },
              },
            ],
          },
        })
      }
      if (path === '/api/public/sites/demo/admissions/config') {
        return jsonResponse({
          schoolName: 'Demo Academy',
          admissionsEnabled: true,
          classArms: [classes[0]],
        })
      }
      if (path === '/api/public/admissions' && method === 'POST') {
        return jsonResponse(
          {
            application: {
              id: 'app-1',
              status: 'NEW',
              createdAt: '2026-12-26T00:00:00.000Z',
            },
            message: 'Application received. The admissions office will contact you.',
          },
          201,
        )
      }
      throw new Error(`Unexpected request: ${method} ${path}`)
    })

    const browser = userEvent.setup()
    renderAt('/admissions')

    expect(await screen.findByRole('heading', { name: 'Admissions 2026' })).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: 'JSS 1 A' })).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'Submit application' }))
    expect(
      await screen.findByText('Full name must be at least 2 characters'),
    ).toBeInTheDocument()

    await browser.type(screen.getByLabelText(/applicant's full name/i), 'Chidi Obi')
    await browser.type(screen.getByLabelText('Email address'), 'chidi@example.com')
    await browser.type(screen.getByLabelText('Phone number'), '08012345678')
    await browser.selectOptions(screen.getByLabelText('Class applied for'), 'class-1')
    await browser.click(screen.getByRole('button', { name: 'Submit application' }))

    expect(
      await screen.findByText('Application received. The admissions office will contact you.'),
    ).toBeInTheDocument()
    const submit = requests.find(
      (request) => request.path === '/api/public/admissions' && request.method === 'POST',
    )
    expect(submit?.body).toMatchObject({
      host: 'demo.localhost:5173',
      schoolSlug: 'demo',
      applicantName: 'Chidi Obi',
      applicantEmail: 'chidi@example.com',
      applicantPhone: '08012345678',
      classAppliedId: 'class-1',
    })
    expect(submit?.headers.Authorization).toBeUndefined()
  })

  it('lets an admin review, transition and accept an application into a student', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    let application = makeApplication()
    const requests = installFetch((request) => {
      const auth = authRequests(mePayload(adminUser, adminSchool))(request)
      if (auth) return auth
      const { method, path, body } = request
      if (path === '/api/schools/school-1/academic/classes') {
        return jsonResponse({ classes })
      }
      if (path === '/api/schools/school-1/admissions' && method === 'GET') {
        return jsonResponse({
          applications: [application],
          totals: { all: 1, NEW: 1, UNDER_REVIEW: 0, ACCEPTED: 0, REJECTED: 0, WAITLISTED: 0 },
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        })
      }
      if (path === '/api/schools/school-1/admissions/app-1' && method === 'GET') {
        return jsonResponse({ application })
      }
      if (path === '/api/schools/school-1/admissions/app-1' && method === 'PATCH') {
        const patch = body as { status?: typeof application.status; notes?: string }
        application = {
          ...application,
          status: patch.status ?? application.status,
          notes: patch.notes ?? application.notes,
        }
        return jsonResponse({ application })
      }
      if (path === '/api/schools/school-1/admissions/app-1/accept' && method === 'POST') {
        application = {
          ...application,
          status: 'ACCEPTED',
          convertedStudentId: 'student-1',
          convertedStudent: {
            id: 'student-1',
            userId: 'student-user-1',
            admissionNo: 'ADM-2026-ABC123',
            name: 'Chidi Obi',
          },
        }
        return jsonResponse(
          {
            application,
            student: {
              id: 'student-1',
              userId: 'student-user-1',
              admissionNo: 'ADM-2026-ABC123',
              fullName: 'Chidi Obi',
              classArmId: 'class-1',
              phone: '08012345678',
              mustChangePassword: true,
            },
            initialPassword: '08012345678',
          },
          201,
        )
      }
      throw new Error(`Unexpected request: ${method} ${path}`)
    })

    const browser = userEvent.setup()
    renderAt('/admin/admissions')

    expect(await screen.findByRole('heading', { name: 'Admissions' })).toBeInTheDocument()
    expect(await screen.findByText('Chidi Obi')).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'Review' }))
    expect(await screen.findByRole('heading', { name: 'Chidi Obi' })).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'Start review' }))
    await waitFor(() => {
      expect(application.status).toBe('UNDER_REVIEW')
    })
    expect(await screen.findByText('Application updated.')).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'Accept' }))
    expect(
      await screen.findByRole('heading', { name: 'Accept and create student record' }),
    ).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'Accept applicant' }))
    expect(
      await screen.findByText(/Chidi Obi has been admitted as a student\./),
    ).toBeInTheDocument()
    expect(screen.getByText('ADM-2026-ABC123')).toBeInTheDocument()
    expect(screen.getByText('08012345678')).toBeInTheDocument()

    const accept = requests.find((request) => request.path.endsWith('/accept'))
    expect(accept?.method).toBe('POST')
  })

  it('edits period structure and class timetable slots with conflict warnings', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    let currentPeriods = periods.map((period) => ({ ...period }))
    let savedSlots: TimetableSlot[] = []
    const requests = installFetch((request) => {
      const auth = authRequests(mePayload(adminUser, adminSchool))(request)
      if (auth) return auth
      const { method, path, body } = request
      if (path === '/api/schools/school-1/academic/classes') {
        return jsonResponse({ classes })
      }
      if (path === '/api/schools/school-1/academic/subjects') {
        return jsonResponse({
          subjects: [{ id: 'subj-1', schoolId: 'school-1', name: 'Mathematics', code: 'MTH' }],
        })
      }
      if (path === '/api/schools/school-1/staff') {
        return jsonResponse({
          staff: [
            {
              id: 'staff-profile-1',
              userId: 'staff-user-1',
              name: 'Mr Bello',
              email: 'bello@example.com',
              phone: null,
              status: 'ACTIVE',
              membershipStatus: 'ACTIVE',
              joinedAt: '2026-12-20T00:00:00.000Z',
              assignmentCount: 1,
            },
          ],
        })
      }
      if (path === '/api/schools/school-1/timetable/periods' && method === 'GET') {
        return jsonResponse({ days, periods: currentPeriods })
      }
      if (path === '/api/schools/school-1/timetable/periods' && method === 'PUT') {
        const payload = body as {
          periods: Array<{ label: string; startTime: string; endTime: string; order: number }>
        }
        currentPeriods = payload.periods.map((period, index) => ({
          id: `p${index + 1}`,
          ...period,
        }))
        return jsonResponse({ days, periods: currentPeriods })
      }
      if (path === '/api/schools/school-1/timetable/classes/class-1' && method === 'GET') {
        return jsonResponse({
          days,
          periods: currentPeriods,
          classArm: classes[0],
          slots: savedSlots,
          conflicts: [],
        })
      }
      if (path === '/api/schools/school-1/timetable/classes/class-1/slots' && method === 'PUT') {
        const payload = body as {
          slots: Array<{
            dayOfWeek: number
            periodId: string
            subjectId: string
            staffId: string | null
          }>
        }
        savedSlots = payload.slots.map((slot, index) =>
          makeSlot({
            id: `slot-${index + 1}`,
            dayOfWeek: slot.dayOfWeek,
            periodId: slot.periodId,
            subjectId: slot.subjectId,
            staffId: slot.staffId,
            period: currentPeriods.find((period) => period.id === slot.periodId)!,
          }),
        )
        return jsonResponse({
          slots: savedSlots,
          conflicts: [
            {
              dayOfWeek: 1,
              periodId: 'p1',
              staffId: 'staff-user-1',
              staffName: 'Mr Bello',
              classArmIds: ['class-1', 'class-2'],
            },
          ],
        })
      }
      throw new Error(`Unexpected request: ${method} ${path}`)
    })

    const browser = userEvent.setup()
    renderAt('/admin/timetable')

    expect(await screen.findByRole('heading', { name: 'Timetable' })).toBeInTheDocument()
    expect(await screen.findByText('Period structure')).toBeInTheDocument()
    expect(await screen.findByLabelText('Period 1 label')).toHaveValue('Period 1')

    await browser.click(screen.getByRole('button', { name: 'Add period' }))
    await browser.clear(screen.getByLabelText('Period 3 label'))
    await browser.type(screen.getByLabelText('Period 3 label'), 'Break')
    fireEvent.change(screen.getByLabelText('Period 3 start time'), { target: { value: '10:00' } })
    fireEvent.change(screen.getByLabelText('Period 3 end time'), { target: { value: '10:30' } })
    await browser.click(screen.getByRole('button', { name: 'Save period structure' }))

    expect(await screen.findByText('Period structure saved.')).toBeInTheDocument()
    const periodsPut = requests.find(
      (request) =>
        request.method === 'PUT' && request.path.endsWith('/timetable/periods'),
    )
    expect(periodsPut?.body).toEqual({
      periods: [
        { id: 'p1', label: 'Period 1', startTime: '08:00', endTime: '08:45', order: 0 },
        { id: 'p2', label: 'Period 2', startTime: '08:45', endTime: '09:30', order: 1 },
        { label: 'Break', startTime: '10:00', endTime: '10:30', order: 2 },
      ],
    })

    const subjectSelect = await screen.findByLabelText('Period 1 Monday subject')
    await browser.selectOptions(subjectSelect, 'subj-1')
    const teacherSelect = screen.getByLabelText('Period 1 Monday teacher')
    await waitFor(() => {
      expect(teacherSelect).not.toBeDisabled()
    })
    await browser.selectOptions(teacherSelect, 'staff-user-1')
    await browser.click(screen.getByRole('button', { name: 'Save class timetable' }))

    expect(await screen.findByText('Teacher double-booking warning')).toBeInTheDocument()
    expect(
      screen.getByText(/Mr Bello is scheduled on Monday during Period 1 in JSS 1 A, JSS 1 B\./),
    ).toBeInTheDocument()
    const slotsPut = requests.find(
      (request) =>
        request.method === 'PUT' && request.path.endsWith('/timetable/classes/class-1/slots'),
    )
    expect(slotsPut?.body).toEqual({
      slots: [
        { dayOfWeek: 1, periodId: 'p1', subjectId: 'subj-1', staffId: 'staff-user-1' },
      ],
    })
  })

  it('shows a staff member their own teaching schedule', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const view: TimetableView = {
      days,
      periods,
      slots: [makeSlot({ classArm: { ...classes[0]!, label: 'JSS 1 A' } })],
    }
    installFetch((request) => {
      const auth = authRequests(mePayload(staffUser, staffSchool))(request)
      if (auth) return auth
      if (request.path === '/api/schools/school-1/timetable/my') {
        return jsonResponse(view)
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/staff/timetable')

    expect(await screen.findByRole('heading', { name: 'My timetable' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Monday' })).toBeInTheDocument()
    expect(screen.getAllByText('Mathematics').length).toBeGreaterThan(0)
    expect(screen.getByText('JSS 1 A')).toBeInTheDocument()
    expect(screen.getByText('Period 1 · 08:00–08:45')).toBeInTheDocument()
  })

  it('shows a student their class timetable grid', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const view: TimetableView = {
      days,
      periods,
      classArm: { ...classes[0]!, label: 'JSS 1 A' },
      slots: [makeSlot()],
    }
    installFetch((request) => {
      const auth = authRequests(mePayload(studentUser, studentSchool))(request)
      if (auth) return auth
      if (request.path === '/api/schools/school-1/timetable/my') {
        return jsonResponse(view)
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/student/timetable')

    expect(await screen.findByRole('heading', { name: 'Timetable' })).toBeInTheDocument()
    expect(
      await screen.findByText('Weekly lesson schedule for JSS 1 A.'),
    ).toBeInTheDocument()
    expect(await screen.findByRole('columnheader', { name: 'Monday' })).toBeInTheDocument()
    expect(screen.getByText('Mathematics')).toBeInTheDocument()
    expect(screen.getByText('Mr Bello')).toBeInTheDocument()
  })
})
