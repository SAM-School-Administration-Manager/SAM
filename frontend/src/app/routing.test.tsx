import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../lib/AuthProvider'
import { clearTokens } from '../lib/tokenStore'
import { BASELINE_MODULES } from '../test/fixtures'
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

const user = {
  id: 'user-1',
  email: 'ada@example.com',
  phone: null,
  name: 'Ada Obi',
  platformRole: null,
  mustChangePassword: false,
}

const onboardingComplete = {
  required: false,
  mustChangePassword: false,
  requiresChannel: false,
  hasVerifiedChannel: true,
}

const schoolSummary = {
  id: 'school-1',
  name: 'Bright Stars Academy',
  slug: 'bright-stars-academy',
  role: 'SCHOOL_ADMIN',
  modules: BASELINE_MODULES,
}

const mePayload = {
  user,
  schools: [schoolSummary],
  activeSchool: schoolSummary,
  onboarding: onboardingComplete,
}

const schoolDetail = {
  id: 'school-1',
  name: 'Bright Stars Academy',
  slug: 'bright-stars-academy',
  status: 'ACTIVE',
  settings: { contactEmail: 'ada@example.com' },
  modules: BASELINE_MODULES,
  createdAt: '2026-12-18T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:00.000Z',
}

describe('frontend routes and guards', () => {
  beforeEach(() => {
    clearTokens()
    window.localStorage.clear()
  })

  it('redirects unauthenticated visitors from /admin to the login page', async () => {
    renderAt('/admin')
    expect(await screen.findByRole('heading', { name: /log in to sam/i })).toBeInTheDocument()
  })

  it('shows the 404 page for unknown routes', () => {
    renderAt('/does-not-exist')
    expect(screen.getByRole('heading', { name: /couldn't find that page/i })).toBeInTheDocument()
  })

  it('validates the signup form and previews the school slug', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ slug: 'x', available: true })))
    const browser = userEvent.setup()
    renderAt('/signup')

    expect(
      screen.getByRole('heading', { name: /create your school's sam account/i }),
    ).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: /create school account/i }))

    expect(screen.getByText('Name must be at least 2 characters')).toBeInTheDocument()
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument()
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument()
    expect(screen.getByText('School name must be at least 2 characters')).toBeInTheDocument()

    await browser.type(screen.getByLabelText('School name'), 'Bright Stars Academy')
    expect(screen.getByLabelText('School URL')).toHaveValue('bright-stars-academy')

    await browser.clear(screen.getByLabelText('School URL'))
    await browser.type(screen.getByLabelText('School URL'), 'Oak Ridge')
    expect(screen.getByLabelText('School URL')).toHaveValue('oak-ridge')
  })

  it('loads the session on reload, shows the admin dashboard and logs out', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requests: Array<{ method: string; url: string; auth?: string; body?: string }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const headers = (init?.headers ?? {}) as Record<string, string>
        requests.push({ method, url, auth: headers.Authorization, body: init?.body as string })

        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) {
          expect(headers.Authorization).toBe('Bearer access-1')
          return jsonResponse(mePayload)
        }
        if (url.endsWith('/schools/school-1')) {
          expect(headers.Authorization).toBe('Bearer access-1')
          return jsonResponse(schoolDetail)
        }
        if (url.endsWith('/auth/logout')) {
          expect(headers.Authorization).toBe('Bearer access-1')
          return jsonResponse(null, 204)
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    renderAt('/admin')

    expect(
      await screen.findByRole('heading', { name: /welcome, ada/i }),
    ).toBeInTheDocument()
    expect((await screen.findAllByText('Bright Stars Academy')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('bright-stars-academy.localhost').length).toBeGreaterThan(0)

    const browser = userEvent.setup()
    await browser.click(screen.getByRole('button', { name: /ada obi/i }))
    await browser.click(screen.getByRole('menuitem', { name: /log out/i }))

    expect(await screen.findByRole('heading', { name: /log in to sam/i })).toBeInTheDocument()
    const logoutCall = requests.find((request) => request.url.endsWith('/auth/logout'))
    expect(logoutCall?.body).toBe(JSON.stringify({ refreshToken: 'refresh-2' }))
    expect(window.localStorage.getItem('sam.refreshToken')).toBeNull()
  })

  it('loads school settings and saves profile settings without module toggles', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requests: Array<{ method: string; url: string; body?: string }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        requests.push({ method, url, body: init?.body as string | undefined })
        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) return jsonResponse(mePayload)
        if (url.endsWith('/schools/school-1') && method === 'GET') {
          return jsonResponse(schoolDetail)
        }
        if (url.endsWith('/schools/school-1') && method === 'PATCH') {
          const body = JSON.parse(String(init?.body)) as {
            settings: Record<string, unknown>
          }
          return jsonResponse({
            ...schoolDetail,
            settings: { ...schoolDetail.settings, ...body.settings },
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/settings')

    expect(await screen.findByRole('heading', { name: /school settings/i })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Fees & payments/i })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('checkbox', { name: /Public school website/i }),
    ).not.toBeInTheDocument()

    const motto = await screen.findByLabelText('Motto')
    await browser.type(motto, 'Knowledge and Service')
    await browser.type(screen.getByLabelText('MGT emails'), 'owner@example.com')
    await browser.click(screen.getByLabelText(/Require fees cleared to view results/i))
    await browser.click(screen.getByRole('button', { name: /save settings/i }))

    expect(await screen.findByText('School settings saved.')).toBeInTheDocument()
    const patch = requests.find((request) => request.method === 'PATCH')
    expect(patch?.body).toBeDefined()
    const payload = JSON.parse(patch!.body!) as {
      settings: Record<string, unknown>
      modules?: unknown
    }
    expect(payload).not.toHaveProperty('modules')
    expect(payload.settings).toMatchObject({
      motto: 'Knowledge and Service',
      mgtEmails: ['owner@example.com'],
      contactEmail: 'ada@example.com',
      resultsFeeGating: true,
    })
  })

  it('hides inactive paid module links and redirects guarded module routes', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requestedPaths: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        const path = new URL(url).pathname
        requestedPaths.push(path)
        if (path === '/api/auth/refresh') {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (path === '/api/auth/me') return jsonResponse(mePayload)
        if (path === '/api/schools/school-1') return jsonResponse(schoolDetail)
        if (path === '/api/schools/school-1/billing') {
          return jsonResponse({
            plan: null,
            subscription: null,
            usage: { activeStudents: 0 },
          })
        }
        if (path.endsWith('/notifications/unread-count')) {
          return jsonResponse({ unreadCount: 0 })
        }
        if (path.endsWith('/academic/sessions')) return jsonResponse({ sessions: [] })
        if (path.endsWith('/academic/classes')) return jsonResponse({ classes: [] })
        if (path.endsWith('/academic/subjects')) return jsonResponse({ subjects: [] })
        if (path.endsWith('/staff')) return jsonResponse({ staff: [] })
        if (path.endsWith('/site/pages')) return jsonResponse({ pages: [] })
        throw new Error(`Unexpected request: ${path}`)
      }),
    )

    renderAt('/admin/fees')

    expect(await screen.findByRole('heading', { name: /welcome, ada/i })).toBeInTheDocument()
    expect(requestedPaths.some((path) => path.includes('/fees'))).toBe(false)
    const nav = screen.getByRole('navigation', { name: 'Admin navigation' })
    for (const label of ['Admissions', 'Fees', 'Results', 'Notices']) {
      expect(within(nav).queryByRole('link', { name: label })).not.toBeInTheDocument()
    }
    expect(within(nav).getByRole('link', { name: 'School site' })).toHaveAttribute(
      'href',
      '/admin/website',
    )
    expect(within(nav).getByRole('link', { name: 'Modules' })).toHaveAttribute(
      'href',
      '/admin/modules',
    )
  })

  it('shows active paid module links and renders the school modules overview', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const activeSchool = {
      ...schoolSummary,
      modules: { ...BASELINE_MODULES, results: true },
    }
    const activeMe = { ...mePayload, schools: [activeSchool], activeSchool }
    const moduleOverview = {
      core: {
        key: 'website',
        name: 'Website',
        description: 'A public school website with a builder and custom domains.',
        enabled: true,
      },
      modules: [
        {
          key: 'results',
          name: 'Results',
          description: 'Grading, term results and printable report cards.',
          enabled: true,
          status: 'ACTIVE',
          source: 'COMP',
          startsAt: '2027-01-01T00:00:00.000Z',
          endsAt: '2027-06-30T23:59:59.999Z',
          revokedAt: null,
          note: 'Pilot',
        },
        {
          key: 'sessionsFees',
          name: 'Sessions & School Fees',
          description: 'Session-scoped enrollment, term fee schedules and Remita fee collection.',
          enabled: false,
          status: 'INACTIVE',
          source: null,
          startsAt: null,
          endsAt: null,
          revokedAt: null,
          note: null,
        },
        {
          key: 'announcements',
          name: 'Announcements',
          description: 'School notices delivered to the right audience.',
          enabled: false,
          status: 'INACTIVE',
          source: null,
          startsAt: null,
          endsAt: null,
          revokedAt: null,
          note: null,
        },
        {
          key: 'admissions',
          name: 'Admissions',
          description: 'Online applications and an applicant review pipeline.',
          enabled: false,
          status: 'INACTIVE',
          source: null,
          startsAt: null,
          endsAt: null,
          revokedAt: null,
          note: null,
        },
      ],
      activation: {
        available: false,
        note: 'Paid module activation is paused until final module prices and academic period dates are configured.',
      },
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        const path = new URL(url).pathname
        if (path === '/api/auth/refresh') {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (path === '/api/auth/me') return jsonResponse(activeMe)
        if (path === '/api/schools/school-1/modules') return jsonResponse(moduleOverview)
        if (path.endsWith('/notifications/unread-count')) {
          return jsonResponse({ unreadCount: 0 })
        }
        throw new Error(`Unexpected request: ${path}`)
      }),
    )

    renderAt('/admin/modules')

    expect(await screen.findByRole('heading', { name: 'Modules', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('Always active')).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Results' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Sessions & School Fees' })).toBeInTheDocument()
    expect(screen.getByText(/Contact SAM to arrange activation\./i)).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Admin navigation' })
    expect(within(nav).getByRole('link', { name: 'Results' })).toHaveAttribute(
      'href',
      '/admin/results',
    )
    expect(within(nav).queryByRole('link', { name: 'Fees' })).not.toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: 'Admissions' })).not.toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'School site' })).toBeInTheDocument()
  })

  it('hides inactive paid module links for staff and students and redirects guarded routes', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const studentSchool = {
      id: 'school-1',
      name: 'Bright Stars Academy',
      slug: 'bright-stars-academy',
      role: 'STUDENT',
      modules: BASELINE_MODULES,
    }
    const studentUser = {
      id: 'student-user-1',
      email: 'ada@students.example.com',
      phone: '08012345678',
      name: 'Ada Student',
      platformRole: null,
      mustChangePassword: false,
    }
    const requestedPaths: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        const path = new URL(url).pathname
        requestedPaths.push(path)
        if (path === '/api/auth/refresh') {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (path === '/api/auth/me') {
          return jsonResponse({
            user: studentUser,
            schools: [studentSchool],
            activeSchool: studentSchool,
            onboarding: onboardingComplete,
          })
        }
        if (path.endsWith('/notifications/unread-count')) {
          return jsonResponse({ unreadCount: 0 })
        }
        throw new Error(`Unexpected request: ${path}`)
      }),
    )

    renderAt('/student/results')

    expect(await screen.findByRole('heading', { name: /welcome, ada/i })).toBeInTheDocument()
    expect(requestedPaths.some((path) => path.includes('/results'))).toBe(false)
    const nav = screen.getByRole('navigation', { name: 'Student navigation' })
    for (const label of ['Fees', 'Results', 'Announcements']) {
      expect(within(nav).queryByRole('link', { name: label })).not.toBeInTheDocument()
    }
    expect(within(nav).getByRole('link', { name: 'Channels' })).toBeInTheDocument()
  })

  it('creates an academic session from the academic setup page', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    let created = false
    const requests: Array<{ method: string; url: string; body?: string }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        requests.push({ method, url, body: init?.body as string | undefined })
        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) return jsonResponse(mePayload)
        if (url.endsWith('/academic/sessions') && method === 'GET') {
          return jsonResponse({
            sessions: created
              ? [
                  {
                    id: 'session-1',
                    schoolId: 'school-1',
                    name: '2025/2026',
                    startsAt: '2025-09-01T00:00:00.000Z',
                    endsAt: '2026-07-31T00:00:00.000Z',
                    terms: [],
                  },
                ]
              : [],
          })
        }
        if (url.endsWith('/academic/sessions') && method === 'POST') {
          created = true
          return jsonResponse(
            {
              id: 'session-1',
              schoolId: 'school-1',
              name: '2025/2026',
              startsAt: '2025-09-01T00:00:00.000Z',
              endsAt: '2026-07-31T00:00:00.000Z',
              terms: [],
            },
            201,
          )
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/academics')

    expect(
      await screen.findByRole('heading', { name: /academic setup/i }),
    ).toBeInTheDocument()
    await screen.findByText(/no sessions yet/i)

    await browser.type(screen.getByLabelText('Session name'), '2025/2026')
    await browser.type(screen.getAllByLabelText('Starts')[0]!, '2025-09-01')
    await browser.type(screen.getAllByLabelText('Ends')[0]!, '2026-07-31')
    await browser.click(screen.getByRole('button', { name: /add session/i }))

    expect(await screen.findByRole('heading', { name: '2025/2026' })).toBeInTheDocument()
    const post = requests.find(
      (request) => request.method === 'POST' && request.url.endsWith('/academic/sessions'),
    )
    expect(JSON.parse(post!.body!)).toEqual({
      name: '2025/2026',
      type: 'MAIN',
      feesEnabled: true,
      startsAt: '2025-09-01',
      endsAt: '2026-07-31',
    })
  })

  it('redirects users who must change password to the onboarding gate', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requests: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        requests.push(url)
        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) {
          return jsonResponse({
            ...mePayload,
            user: { ...user, mustChangePassword: true },
            onboarding: { ...onboardingComplete, required: true, mustChangePassword: true },
          })
        }
        throw new Error(`Unexpected request: ${url}`)
      }),
    )

    renderAt('/admin')

    expect(
      await screen.findByRole('heading', { name: /welcome to sam, ada/i }),
    ).toBeInTheDocument()
    expect(screen.getByText('Choose a new password')).toBeInTheDocument()
    expect(requests.some((url) => url.includes('/schools/'))).toBe(false)
  })

  it('walks a student through forced password change and channel verification', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    let mustChangePassword = true
    let channelVerified = false
    const channels: Array<Record<string, unknown>> = []
    const requests: Array<{ method: string; url: string; body?: unknown }> = []

    const studentUser = {
      id: 'student-user-1',
      email: null,
      phone: '08012345678',
      name: 'Ada Student',
      platformRole: null,
      mustChangePassword: true,
    }
    const studentSchool = {
      id: 'school-1',
      name: 'Bright Stars Academy',
      slug: 'bright-stars-academy',
      role: 'STUDENT',
      modules: BASELINE_MODULES,
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const rawBody = init?.body
        const body = typeof rawBody === 'string' ? (JSON.parse(rawBody) as unknown) : rawBody
        requests.push({ method, url, body })

        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) {
          return jsonResponse({
            user: { ...studentUser, mustChangePassword },
            schools: [studentSchool],
            activeSchool: studentSchool,
            onboarding: {
              required: mustChangePassword || !channelVerified,
              mustChangePassword,
              requiresChannel: true,
              hasVerifiedChannel: channelVerified,
            },
          })
        }
        if (url.endsWith('/auth/change-password') && method === 'POST') {
          mustChangePassword = false
          return jsonResponse({ message: 'Password updated' })
        }
        if (url.endsWith('/channels') && method === 'GET') {
          return jsonResponse({ channels })
        }
        if (url.endsWith('/channels') && method === 'POST') {
          const channel = {
            id: 'channel-1',
            type: 'SMS',
            value: '08012345678',
            relationship: 'SELF',
            verified: false,
            verifiedAt: null,
            createdAt: '2026-12-19T00:00:00.000Z',
          }
          channels.push(channel)
          return jsonResponse({ channel, otpSent: true, devOtp: '123456' }, 201)
        }
        if (url.endsWith('/channels/channel-1/verify') && method === 'POST') {
          channelVerified = true
          channels[0] = {
            ...channels[0],
            verified: true,
            verifiedAt: '2026-12-19T00:05:00.000Z',
          }
          return jsonResponse({ channel: channels[0] })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/student/onboarding/password')

    expect(
      await screen.findByRole('heading', { name: /choose your own password/i }),
    ).toBeInTheDocument()

    await browser.type(screen.getByLabelText('Initial password'), 'ADM001AdaObi')
    await browser.type(screen.getByLabelText('New password'), 'new-password-1')
    await browser.type(screen.getByLabelText('Confirm new password'), 'new-password-1')
    await browser.click(screen.getByRole('button', { name: /update password & continue/i }))

    expect(
      await screen.findByRole('heading', { name: /verify an announcement channel/i }),
    ).toBeInTheDocument()

    const changeCall = requests.find((request) => request.url.endsWith('/auth/change-password'))
    expect(changeCall?.body).toEqual({
      currentPassword: 'ADM001AdaObi',
      newPassword: 'new-password-1',
      refreshToken: 'refresh-2',
    })

    await screen.findByText(/no channels linked yet/i)
    await browser.selectOptions(screen.getByLabelText('Channel type'), 'SMS')
    await browser.type(screen.getByLabelText('Phone number'), '08012345678')
    await browser.click(screen.getByRole('button', { name: 'Add channel' }))

    await screen.findByText(/not verified yet/i)
    expect(screen.getByText('123456')).toBeInTheDocument()
    await browser.type(screen.getByPlaceholderText('123456'), '123456')
    await browser.click(screen.getByRole('button', { name: 'Verify channel' }))

    expect(await screen.findByRole('heading', { name: /welcome, ada/i })).toBeInTheDocument()

    const addCall = requests.find(
      (request) => request.method === 'POST' && request.url.endsWith('/channels'),
    )
    expect(addCall?.body).toEqual({ type: 'SMS', value: '08012345678' })
    const verifyCall = requests.find((request) =>
      request.url.endsWith('/channels/channel-1/verify'),
    )
    expect(verifyCall?.body).toEqual({ otp: '123456' })
  })

  it('accepts a staff invitation and enters the staff portal', async () => {
    const requests: Array<{ method: string; url: string; body?: unknown }> = []
    const inviteSchool = {
      id: 'school-1',
      name: 'Bright Stars Academy',
      slug: 'bright-stars-academy',
    }
    const staffSchool = { ...inviteSchool, role: 'STAFF', modules: BASELINE_MODULES }
    const staffUser = {
      id: 'staff-user-1',
      email: 'grace@example.com',
      phone: null,
      name: 'Grace Teacher',
      platformRole: null,
      mustChangePassword: false,
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const rawBody = init?.body
        const body = typeof rawBody === 'string' ? (JSON.parse(rawBody) as unknown) : rawBody
        requests.push({ method, url, body })

        if (url.endsWith('/invites/invite-token') && method === 'GET') {
          return jsonResponse({
            invite: {
              email: 'grace@example.com',
              role: 'STAFF',
              expiresAt: '2026-12-26T00:00:00.000Z',
              school: inviteSchool,
            },
          })
        }
        if (url.endsWith('/invites/invite-token/accept') && method === 'POST') {
          return jsonResponse({
            user: staffUser,
            schools: [staffSchool],
            activeSchool: staffSchool,
            school: staffSchool,
            onboarding: onboardingComplete,
            accessToken: 'access-1',
            refreshToken: 'refresh-2',
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/accept-invite?token=invite-token')

    expect(
      await screen.findByRole('heading', { name: /join bright stars academy/i }),
    ).toBeInTheDocument()

    await browser.type(screen.getByLabelText('Full name'), 'Grace Teacher')
    await browser.type(screen.getByLabelText('Password'), 'grace-password-1')
    await browser.type(screen.getByLabelText('Confirm password'), 'grace-password-1')
    await browser.click(screen.getByRole('button', { name: /accept invitation/i }))

    expect(await screen.findByRole('heading', { name: /welcome, grace/i })).toBeInTheDocument()
    const acceptCall = requests.find((request) => request.url.endsWith('/invites/invite-token/accept'))
    expect(acceptCall?.body).toEqual({
      name: 'Grace Teacher',
      password: 'grace-password-1',
    })
  })

  it('manages the student roster and imports students from Excel', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    vi.spyOn(window, 'confirm').mockReturnValue(true)

    const classArm = {
      id: 'class-1',
      schoolId: 'school-1',
      level: 'JSS 1',
      arm: 'A',
      createdAt: '2026-12-18T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z',
    }
    const students = [
      {
        id: 'student-1',
        userId: 'student-user-1',
        admissionNo: 'ADM001',
        fullName: 'Ada Student',
        email: null,
        phone: '08012345678',
        gender: 'Female',
        dateOfBirth: '2012-03-04',
        guardianName: 'Mr Obi',
        guardianPhone: '08087654321',
        status: 'ACTIVE',
        classArmId: 'class-1',
        classArm: { id: 'class-1', level: 'JSS 1', arm: 'A' },
        classLabel: 'JSS 1 A',
        importJobId: null,
        createdAt: '2026-12-19T00:00:00.000Z',
        updatedAt: '2026-12-19T00:00:00.000Z',
      },
    ]
    const studentCredential = {
      studentId: 'student-1',
      admissionNo: 'ADM001',
      fullName: 'Ada Student',
      classLabel: 'JSS 1 A',
      phone: '08012345678',
      initialPassword: 'ADM001AdaStudent',
      status: 'ACTIVE',
    }
    const importedCredential = {
      studentId: 'student-2',
      admissionNo: 'ADM002',
      fullName: 'Bola Student',
      classLabel: 'JSS 1 A',
      phone: '08022222222',
      initialPassword: 'ADM002BolaStudent',
      status: 'ACTIVE',
    }
    const requests: Array<{ method: string; url: string; body?: unknown }> = []

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const rawBody = init?.body
        const body = typeof rawBody === 'string' ? (JSON.parse(rawBody) as unknown) : rawBody
        requests.push({ method, url, body })

        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) return jsonResponse(mePayload)
        if (url.endsWith('/schools/school-1/academic/sessions') && method === 'GET') {
          return jsonResponse({
            sessions: [
              {
                id: 'sess-1',
                name: '2026/2027',
                type: 'MAIN',
                feesEnabled: true,
                startsAt: null,
                endsAt: null,
                terms: [],
              },
            ],
          })
        }
        if (url.endsWith('/schools/school-1/academic/classes') && method === 'GET') {
          return jsonResponse({ classes: [classArm] })
        }
        if (
          url.endsWith('/schools/school-1/students/student-1/reset-password') &&
          method === 'POST'
        ) {
          return jsonResponse({
            message: 'Password reset to the initial password recipe',
            temporaryPassword: 'ADM001AdaStudent',
          })
        }
        if (
          url.endsWith('/schools/school-1/students/student-1/credentials') &&
          method === 'GET'
        ) {
          return jsonResponse(studentCredential)
        }
        if (url.includes('/schools/school-1/students/credentials?jobId=job-1') && method === 'GET') {
          return jsonResponse({ credentials: [importedCredential] })
        }
        if (url.endsWith('/schools/school-1/students/import/validate') && method === 'POST') {
          return jsonResponse({
            rows: [
              {
                rowNumber: 2,
                admissionNo: 'ADM002',
                fullName: 'Bola Student',
                className: 'JSS 1 A',
                classArmId: 'class-1',
                classLabel: 'JSS 1 A',
                email: 'bola@example.com',
                phone: '08022222222',
                gender: 'Male',
                dateOfBirth: '2011-01-02',
                guardianName: null,
                guardianPhone: null,
                valid: true,
                errors: [],
              },
            ],
            summary: { total: 1, valid: 1, invalid: 0 },
          })
        }
        if (url.endsWith('/schools/school-1/students/import/commit') && method === 'POST') {
          return jsonResponse({ jobId: 'job-1', importedCount: 1 }, 201)
        }
        if (
          url.endsWith('/schools/school-1/students') ||
          url.includes('/schools/school-1/students?')
        ) {
          return jsonResponse({ students })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/students')

    expect(await screen.findByRole('heading', { name: 'Students' })).toBeInTheDocument()
    expect(await screen.findByText('Ada Student')).toBeInTheDocument()
    expect(screen.getByText('ADM001')).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: /reset password/i }))
    expect(
      await screen.findByText(/temporary password: ADM001AdaStudent/i),
    ).toBeInTheDocument()
    expect(
      requests.some(
        (request) =>
          request.method === 'POST' &&
          request.url.endsWith('/schools/school-1/students/student-1/reset-password'),
      ),
    ).toBe(true)

    await browser.click(screen.getByRole('button', { name: 'Credentials' }))
    expect(
      await screen.findByRole('heading', { name: /credentials — ada student/i }),
    ).toBeInTheDocument()
    expect(screen.getByText('ADM001AdaStudent')).toBeInTheDocument()

    await browser.click(screen.getByRole('tab', { name: /excel import/i }))
    const file = new File(['workbook'], 'students.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    await browser.upload(screen.getByLabelText(/completed excel file/i), file)
    await browser.click(screen.getByRole('button', { name: /validate file/i }))

    expect(await screen.findByText('Bola Student')).toBeInTheDocument()
    const validateCall = requests.find(
      (request) =>
        request.method === 'POST' &&
        request.url.endsWith('/schools/school-1/students/import/validate'),
    )
    expect(validateCall?.body).toBeInstanceOf(FormData)
    const validateForm = validateCall?.body as FormData
    expect(validateForm.get('passwordFields')).toBe('["admissionNo","fullName"]')
    expect((validateForm.get('file') as File).name).toBe('students.xlsx')

    await browser.click(screen.getByRole('button', { name: /import 1 student/i }))
    expect(
      await screen.findByRole('heading', { name: /imported student credentials/i }),
    ).toBeInTheDocument()
    expect(screen.getByText('ADM002BolaStudent')).toBeInTheDocument()

    const commitCall = requests.find(
      (request) =>
        request.method === 'POST' &&
        request.url.endsWith('/schools/school-1/students/import/commit'),
    )
    expect(commitCall?.body).toEqual({
      sessionId: 'sess-1',
      fileName: 'students.xlsx',
      passwordFields: ['admissionNo', 'fullName'],
      rows: [
        {
          rowNumber: 2,
          admissionNo: 'ADM002',
          fullName: 'Bola Student',
          className: 'JSS 1 A',
          email: 'bola@example.com',
          phone: '08022222222',
          gender: 'Male',
          dateOfBirth: '2011-01-02',
          guardianName: '',
          guardianPhone: '',
        },
      ],
    })
  })

  it('invites staff and assigns teaching classes and subjects', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')

    const classArm = {
      id: 'class-1',
      schoolId: 'school-1',
      level: 'JSS 1',
      arm: 'A',
      createdAt: '2026-12-18T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z',
    }
    const subject = {
      id: 'subject-1',
      schoolId: 'school-1',
      name: 'Mathematics',
      code: 'MTH',
      createdAt: '2026-12-18T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z',
    }
    const staffMember = {
      id: 'staff-profile-1',
      userId: 'staff-user-1',
      name: 'Grace Teacher',
      email: 'grace@example.com',
      phone: null,
      status: 'ACTIVE',
      membershipStatus: 'ACTIVE',
      joinedAt: '2026-12-19T00:00:00.000Z',
      assignmentCount: 0,
    }
    let invites: Array<Record<string, unknown>> = []
    let assignments: Array<Record<string, unknown>> = []
    const requests: Array<{ method: string; url: string; body?: unknown }> = []

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const rawBody = init?.body
        const body = typeof rawBody === 'string' ? (JSON.parse(rawBody) as unknown) : rawBody
        requests.push({ method, url, body })

        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
        }
        if (url.endsWith('/auth/me')) return jsonResponse(mePayload)
        if (url.endsWith('/schools/school-1/staff/invites') && method === 'GET') {
          return jsonResponse({ invites })
        }
        if (url.endsWith('/schools/school-1/staff/invites') && method === 'POST') {
          const invite = {
            id: 'invite-1',
            email: 'grace@example.com',
            role: 'STAFF',
            status: 'PENDING',
            expiresAt: '2026-12-26T00:00:00.000Z',
            acceptedAt: null,
            revokedAt: null,
            resendCount: 0,
            createdAt: '2026-12-19T00:00:00.000Z',
          }
          invites = [invite]
          return jsonResponse(
            {
              invite,
              inviteUrl: 'http://localhost:5173/accept-invite?token=raw-invite-token',
              devToken: 'raw-invite-token',
            },
            201,
          )
        }
        if (url.endsWith('/schools/school-1/staff/assignments') && method === 'GET') {
          return jsonResponse({ assignments })
        }
        if (url.endsWith('/schools/school-1/staff/assignments') && method === 'POST') {
          const assignment = {
            id: 'assignment-1',
            staffUserId: 'staff-user-1',
            staffName: 'Grace Teacher',
            staffEmail: 'grace@example.com',
            classArmId: 'class-1',
            classLabel: 'JSS 1 A',
            subjectId: 'subject-1',
            subjectName: 'Mathematics',
            subjectCode: 'MTH',
            createdAt: '2026-12-19T00:00:00.000Z',
          }
          assignments = [assignment]
          return jsonResponse(assignment, 201)
        }
        if (url.endsWith('/schools/school-1/staff') && method === 'GET') {
          return jsonResponse({ staff: [{ ...staffMember, assignmentCount: assignments.length }] })
        }
        if (url.endsWith('/schools/school-1/academic/classes') && method === 'GET') {
          return jsonResponse({ classes: [classArm] })
        }
        if (url.endsWith('/schools/school-1/academic/subjects') && method === 'GET') {
          return jsonResponse({ subjects: [subject] })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/staff')

    expect(
      await screen.findByRole('heading', { name: /staff & teaching assignments/i }),
    ).toBeInTheDocument()

    await browser.type(screen.getByLabelText('Staff email address'), 'grace@example.com')
    await browser.click(screen.getByRole('button', { name: /send invite/i }))

    expect(
      await screen.findByDisplayValue(
        'http://localhost:5173/accept-invite?token=raw-invite-token',
      ),
    ).toBeInTheDocument()
    const inviteCall = requests.find(
      (request) =>
        request.method === 'POST' &&
        request.url.endsWith('/schools/school-1/staff/invites'),
    )
    expect(inviteCall?.body).toEqual({ email: 'grace@example.com', expiresInDays: 7 })

    await screen.findByRole('option', { name: 'Grace Teacher' })
    await browser.selectOptions(screen.getByLabelText('Staff member'), 'staff-user-1')
    await browser.selectOptions(screen.getByLabelText('Class'), 'class-1')
    await browser.selectOptions(screen.getByLabelText('Subject'), 'subject-1')
    await browser.click(screen.getByRole('button', { name: /assign class/i }))

    expect(
      await screen.findByText(/assigned grace teacher to mathematics in jss 1 a/i),
    ).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '1 assignment' })).toBeInTheDocument()
    const assignmentCall = requests.find(
      (request) =>
        request.method === 'POST' &&
        request.url.endsWith('/schools/school-1/staff/assignments'),
    )
    expect(assignmentCall?.body).toEqual({
      staffUserId: 'staff-user-1',
      classArmId: 'class-1',
      subjectId: 'subject-1',
    })
  })
})
