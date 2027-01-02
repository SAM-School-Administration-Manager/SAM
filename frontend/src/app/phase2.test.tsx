import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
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

function errorResponse(status: number, code: string, message: string): Response {
  return jsonResponse({ error: { code, message } }, status)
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
  user: {
    id: string
    email: string | null
    phone: string | null
    name: string
    platformRole: null
    mustChangePassword: boolean
  },
  school: typeof adminSchool,
) {
  return {
    user,
    schools: [school],
    activeSchool: school,
    onboarding: onboardingComplete,
  }
}

const pagination = { page: 1, pageSize: 50, total: 1, totalPages: 1 }

function makeAnnouncement(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ann-1',
    schoolId: 'school-1',
    authorId: 'user-1',
    author: { id: 'user-1', name: 'Ada Obi', email: 'ada@example.com' },
    authorName: 'Ada Obi',
    authorEmail: 'ada@example.com',
    scope: 'SCHOOL',
    classArmId: null,
    classArm: null,
    classLabel: null,
    subject: null,
    title: 'Midterm break',
    body: 'School closes on Friday.',
    attachments: null,
    status: 'PUBLISHED',
    publishedAt: '2026-12-20T09:00:00.000Z',
    isPublic: false,
    createdAt: '2026-12-20T08:00:00.000Z',
    updatedAt: '2026-12-20T09:00:00.000Z',
    ...overrides,
  }
}

function makeNotification(overrides: Record<string, unknown> = {}) {
  return {
    id: 'notif-1',
    schoolId: 'school-1',
    announcementId: 'ann-1',
    type: 'ANNOUNCEMENT',
    title: 'Midterm break',
    body: 'School closes on Friday.',
    link: '/student/announcements',
    read: false,
    readAt: null,
    createdAt: '2026-12-20T09:00:00.000Z',
    ...overrides,
  }
}

type RecordedRequest = { method: string; url: string; body?: unknown }

function parseBody(init?: RequestInit): unknown {
  if (typeof init?.body !== 'string') return init?.body
  return JSON.parse(init.body) as unknown
}

describe('Phase 2 announcements, notifications and recovery', () => {
  beforeEach(() => {
    clearTokens()
    window.localStorage.clear()
  })

  it('shows the forgot password link on login and sends reset instructions', async () => {
    const browser = userEvent.setup()
    const first = renderAt('/login')
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password',
    )
    first.unmount()

    const requests: RecordedRequest[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        requests.push({ method, url, body: parseBody(init) })
        if (url.endsWith('/auth/forgot-password') && method === 'POST') {
          return jsonResponse({
            message: 'If an account exists, password reset instructions will be sent.',
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    renderAt('/forgot-password')
    expect(
      screen.getByRole('heading', { name: /forgot your password\?/i }),
    ).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: /send reset instructions/i }))
    expect(
      screen.getByText('Enter your email address or admission number'),
    ).toBeInTheDocument()

    await browser.type(screen.getByLabelText(/email address or admission number/i), 'ada@example.com')
    await browser.click(screen.getByRole('button', { name: /send reset instructions/i }))

    expect(
      await screen.findByText(
        'If an account exists, password reset instructions will be sent.',
      ),
    ).toBeInTheDocument()
    const call = requests.find((request) => request.url.endsWith('/auth/forgot-password'))
    expect(call?.body).toEqual({ identifier: 'ada@example.com' })
  })

  it('validates and submits a new password from a reset link', async () => {
    const requests: RecordedRequest[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        requests.push({ method, url, body: parseBody(init) })
        if (url.endsWith('/auth/reset-password') && method === 'POST') {
          return jsonResponse({ message: 'Password reset successfully' })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/reset-password?token=reset-token-1')

    await browser.type(screen.getByLabelText('New password'), 'new-password-1')
    await browser.type(screen.getByLabelText('Confirm new password'), 'different-password')
    await browser.click(screen.getByRole('button', { name: 'Reset password' }))
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument()
    expect(requests).toHaveLength(0)

    await browser.clear(screen.getByLabelText('Confirm new password'))
    await browser.type(screen.getByLabelText('Confirm new password'), 'new-password-1')
    await browser.click(screen.getByRole('button', { name: 'Reset password' }))

    expect(await screen.findByText('Password reset successfully')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /continue to log in/i })).toHaveAttribute(
      'href',
      '/login',
    )
    const call = requests.find((request) => request.url.endsWith('/auth/reset-password'))
    expect(call?.body).toEqual({ token: 'reset-token-1', password: 'new-password-1' })
  })

  it('lets an admin compose, filter, inspect delivery and manage MGT emails', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requests: RecordedRequest[] = []
    const published = makeAnnouncement({ delivery: { queued: 1, sent: 2, failed: 1, total: 4 } })
    const draft = makeAnnouncement({
      id: 'ann-2',
      title: 'Draft notice',
      status: 'DRAFT',
      publishedAt: null,
    })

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
          return jsonResponse({ unreadCount: 1 })
        }
        if (url.includes('/schools/school-1/notifications?pageSize=20')) {
          return jsonResponse({
            notifications: [makeNotification({ id: 'notif-bell', title: 'Bell notice' })],
            unreadCount: 1,
            pagination,
          })
        }
        if (
          url.endsWith('/schools/school-1/notifications/notif-bell/read') &&
          method === 'POST'
        ) {
          return jsonResponse({
            notification: makeNotification({
              id: 'notif-bell',
              title: 'Bell notice',
              read: true,
              readAt: '2026-12-20T10:00:00.000Z',
            }),
            unreadCount: 0,
          })
        }
        if (url.endsWith('/schools/school-1/announcements/assigned-classes')) {
          return jsonResponse({
            classes: [
              {
                id: 'class-1',
                sessionId: 'sess-1',
                session: { id: 'sess-1', name: '2026/2027', type: 'MAIN' },
                level: 'JSS 1',
                arm: 'A',
                label: 'JSS 1 A',
              },
            ],
          })
        }
        if (url.endsWith('/schools/school-1/academic/sessions')) {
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
        if (
          url.includes('/schools/school-1/announcements?') &&
          method === 'GET'
        ) {
          return jsonResponse({ announcements: [published, draft], pagination })
        }
        if (url.endsWith('/schools/school-1/announcements') && method === 'POST') {
          const payload = body as Record<string, unknown>
          return jsonResponse(
            makeAnnouncement({
              id: 'ann-new',
              title: payload.title,
              body: payload.body,
              scope: payload.scope,
              status: payload.status,
              publishedAt:
                payload.status === 'PUBLISHED' ? '2026-12-20T09:00:00.000Z' : null,
            }),
            201,
          )
        }
        if (
          url.endsWith('/schools/school-1/announcements/ann-1/delivery') &&
          method === 'GET'
        ) {
          return jsonResponse({
            announcementId: 'ann-1',
            title: 'Midterm break',
            status: 'PUBLISHED',
            publishedAt: '2026-12-20T09:00:00.000Z',
            counts: { queued: 1, sent: 2, failed: 1, total: 4 },
            notificationCount: 2,
            failures: [
              {
                id: 'outbox-1',
                recipient: 'parent@example.com',
                provider: 'EMAIL',
                kind: 'ANNOUNCEMENT',
                status: 'FAILED',
                attempts: 3,
                maxAttempts: 5,
                lastError: 'SMTP timeout',
                nextAttemptAt: null,
                sentAt: null,
                createdAt: '2026-12-20T09:00:00.000Z',
                updatedAt: '2026-12-20T09:05:00.000Z',
                recipientUserId: 'user-2',
                channelId: 'channel-1',
              },
            ],
          })
        }
        if (url.endsWith('/schools/school-1/notification-settings') && method === 'GET') {
          return jsonResponse({
            mgtEmails: ['owner@example.com'],
            source: 'setting',
            fallbackMgtEmails: [],
          })
        }
        if (url.endsWith('/schools/school-1/notification-settings') && method === 'PUT') {
          const payload = body as { mgtEmails: string[] }
          return jsonResponse({ mgtEmails: payload.mgtEmails })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/admin/announcements')

    expect(
      await screen.findByRole('heading', { name: 'Announcements', level: 1 }),
    ).toBeInTheDocument()
    expect(await screen.findByText('Midterm break')).toBeInTheDocument()

    await browser.selectOptions(screen.getByLabelText('Scope filter'), 'STAFF')
    await waitFor(() =>
      expect(
        requests.some(
          (request) =>
            request.method === 'GET' &&
            request.url.includes('/schools/school-1/announcements?') &&
            request.url.includes('scope=STAFF'),
        ),
      ).toBe(true),
    )

    await browser.selectOptions(screen.getByLabelText('Audience'), 'SCHOOL')
    await browser.selectOptions(screen.getByLabelText('Session'), 'sess-1')
    await browser.type(screen.getByLabelText('Title'), 'Sports day')
    await browser.type(screen.getByLabelText('Message'), 'Wear house colours.')
    await browser.click(screen.getByRole('button', { name: 'Publish now' }))

    expect(await screen.findByText('Announcement published.')).toBeInTheDocument()
    const createCall = requests.find(
      (request) =>
        request.method === 'POST' && request.url.endsWith('/schools/school-1/announcements'),
    )
    expect(createCall?.body).toEqual({
      scope: 'SCHOOL',
      sessionId: 'sess-1',
      classArmId: null,
      subject: null,
      title: 'Sports day',
      body: 'Wear house colours.',
      isPublic: false,
      status: 'PUBLISHED',
    })

    await browser.click(screen.getByRole('button', { name: 'View delivery Midterm break' }))
    expect(await screen.findByText('In-app notifications delivered: 2')).toBeInTheDocument()
    expect(screen.getByText(/SMTP timeout/)).toBeInTheDocument()

    const mgtInput = screen.getByLabelText(/MGT emails/i)
    await browser.clear(mgtInput)
    await browser.type(mgtInput, 'owner@example.com, principal@example.com')
    await browser.click(screen.getByRole('button', { name: 'Save MGT emails' }))

    expect(await screen.findByText('MGT email settings saved.')).toBeInTheDocument()
    const settingsCall = requests.find(
      (request) =>
        request.method === 'PUT' &&
        request.url.endsWith('/schools/school-1/notification-settings'),
    )
    expect(settingsCall?.body).toEqual({
      mgtEmails: ['owner@example.com', 'principal@example.com'],
    })

    await browser.click(screen.getByRole('button', { name: /notifications, 1 unread/i }))
    const dialog = await screen.findByRole('dialog', { name: 'Notifications' })
    expect(await within(dialog).findByText('Bell notice')).toBeInTheDocument()
    await browser.click(within(dialog).getByRole('button', { name: 'Mark as read' }))
    await waitFor(() =>
      expect(
        requests.some((request) =>
          request.url.endsWith('/schools/school-1/notifications/notif-bell/read'),
        ),
      ).toBe(true),
    )
  })

  it('lets staff post to an assigned class, manage own notices, read the feed and inbox', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requests: RecordedRequest[] = []
    let notificationRead = false

    const mineDraft = makeAnnouncement({
      id: 'ann-draft',
      authorId: 'staff-user-1',
      authorName: 'Grace Teacher',
      title: 'Class test',
      scope: 'CLASS',
      classArmId: 'class-1',
      classLabel: 'JSS 1 A',
      status: 'DRAFT',
      publishedAt: null,
    })
    const minePublished = makeAnnouncement({
      id: 'ann-pub',
      authorId: 'staff-user-1',
      authorName: 'Grace Teacher',
      title: 'Homework club',
      scope: 'CLASS',
      classArmId: 'class-1',
      classLabel: 'JSS 1 A',
    })
    const feedItem = {
      ...makeAnnouncement({ id: 'ann-feed', title: 'School resumption' }),
      notificationId: 'notif-feed',
      read: false,
      readAt: null,
    }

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
          return jsonResponse({ unreadCount: notificationRead ? 0 : 1 })
        }
        if (url.endsWith('/schools/school-1/announcements/assigned-classes')) {
          return jsonResponse({
            classes: [
              {
                id: 'class-1',
                sessionId: 'sess-1',
                session: { id: 'sess-1', name: '2026/2027', type: 'MAIN' },
                level: 'JSS 1',
                arm: 'A',
                label: 'JSS 1 A',
              },
            ],
          })
        }
        if (url.endsWith('/schools/school-1/academic/sessions')) {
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
        if (url.endsWith('/schools/school-1/announcements/mine')) {
          return jsonResponse({ announcements: [mineDraft, minePublished] })
        }
        if (url.endsWith('/schools/school-1/announcements/feed?pageSize=50')) {
          return jsonResponse({ announcements: [feedItem], pagination })
        }
        if (url.endsWith('/schools/school-1/announcements') && method === 'POST') {
          const payload = body as Record<string, unknown>
          return jsonResponse(
            makeAnnouncement({
              id: 'ann-created',
              authorId: 'staff-user-1',
              authorName: 'Grace Teacher',
              title: payload.title,
              body: payload.body,
              scope: 'CLASS',
              classArmId: 'class-1',
              classLabel: 'JSS 1 A',
              status: 'PUBLISHED',
            }),
            201,
          )
        }
        if (
          url.endsWith('/schools/school-1/announcements/ann-draft/publish') &&
          method === 'POST'
        ) {
          return jsonResponse({ ...mineDraft, status: 'PUBLISHED' })
        }
        if (
          url.endsWith('/schools/school-1/announcements/ann-feed/read') &&
          method === 'POST'
        ) {
          return jsonResponse({ read: true, readAt: '2026-12-20T10:00:00.000Z' })
        }
        if (
          url.includes('/schools/school-1/notifications?pageSize=50') &&
          method === 'GET'
        ) {
          return jsonResponse({
            notifications: [
              makeNotification({
                id: 'notif-1',
                title: 'Midterm break notice',
                read: notificationRead,
                readAt: notificationRead ? '2026-12-20T10:00:00.000Z' : null,
              }),
            ],
            unreadCount: notificationRead ? 0 : 1,
            pagination,
          })
        }
        if (
          url.endsWith('/schools/school-1/notifications/notif-1/read') &&
          method === 'POST'
        ) {
          notificationRead = true
          return jsonResponse({
            notification: makeNotification({ read: true }),
            unreadCount: 0,
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/staff/announcements')

    expect(
      await screen.findByRole('heading', { name: 'Announcements', level: 1 }),
    ).toBeInTheDocument()

    await screen.findByRole('option', { name: /2026\/2027/ })
    await browser.selectOptions(screen.getByLabelText('Session'), 'sess-1')
    await screen.findByRole('option', { name: 'JSS 1 A' })
    await browser.selectOptions(screen.getByLabelText('Class'), 'class-1')
    await browser.type(screen.getByLabelText('Title'), 'Science fair')
    await browser.type(screen.getByLabelText('Message'), 'Bring your projects.')
    await browser.click(screen.getByRole('button', { name: 'Publish now' }))

    expect(await screen.findByText('Announcement published.')).toBeInTheDocument()
    const createCall = requests.find(
      (request) =>
        request.method === 'POST' && request.url.endsWith('/schools/school-1/announcements'),
    )
    expect(createCall?.body).toEqual({
      scope: 'CLASS',
      sessionId: 'sess-1',
      classArmId: 'class-1',
      subject: null,
      title: 'Science fair',
      body: 'Bring your projects.',
      status: 'PUBLISHED',
    })

    await screen.findByText('Class test')
    await browser.click(screen.getByRole('button', { name: 'Publish Class test' }))
    await waitFor(() =>
      expect(
        requests.some((request) =>
          request.url.endsWith('/schools/school-1/announcements/ann-draft/publish'),
        ),
      ).toBe(true),
    )

    await screen.findByText('School resumption')
    await browser.click(screen.getByRole('button', { name: 'Mark as read: School resumption' }))
    await waitFor(() =>
      expect(
        requests.some((request) =>
          request.url.endsWith('/schools/school-1/announcements/ann-feed/read'),
        ),
      ).toBe(true),
    )

    const inboxHeading = await screen.findByRole('heading', { name: 'Your notifications' })
    const inbox = inboxHeading.closest('section')!
    expect(await within(inbox).findByText('Midterm break notice')).toBeInTheDocument()
    await browser.click(within(inbox).getByRole('button', { name: 'Mark as read' }))
    await waitFor(() =>
      expect(
        requests.some((request) =>
          request.url.endsWith('/schools/school-1/notifications/notif-1/read'),
        ),
      ).toBe(true),
    )
  })

  it('lets a student read announcements and notifications through the bell and inbox', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requests: RecordedRequest[] = []
    let announcementRead = false
    let notificationRead = false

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
          return jsonResponse({ unreadCount: notificationRead ? 0 : 1 })
        }
        if (url.endsWith('/schools/school-1/announcements/feed?pageSize=50')) {
          return jsonResponse({
            announcements: [
              {
                ...makeAnnouncement({ id: 'ann-s1', title: 'School resumption' }),
                notificationId: 'notif-s1',
                read: announcementRead,
                readAt: announcementRead ? '2026-12-20T10:00:00.000Z' : null,
              },
            ],
            pagination,
          })
        }
        if (
          url.endsWith('/schools/school-1/announcements/ann-s1/read') &&
          method === 'POST'
        ) {
          announcementRead = true
          return jsonResponse({ read: true, readAt: '2026-12-20T10:00:00.000Z' })
        }
        if (
          url.includes('/schools/school-1/notifications?pageSize=50') &&
          method === 'GET'
        ) {
          return jsonResponse({
            notifications: [
              makeNotification({
                id: 'notif-s1',
                title: 'Resumption notice',
                read: notificationRead,
                readAt: notificationRead ? '2026-12-20T10:00:00.000Z' : null,
              }),
            ],
            unreadCount: notificationRead ? 0 : 1,
            pagination,
          })
        }
        if (
          url.endsWith('/schools/school-1/notifications/notif-s1/read') &&
          method === 'POST'
        ) {
          notificationRead = true
          return jsonResponse({
            notification: makeNotification({ id: 'notif-s1', read: true }),
            unreadCount: 0,
          })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/student/announcements')

    expect(
      await screen.findByRole('heading', { name: 'Announcements', level: 1 }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: /notifications, 1 unread/i }),
    ).toBeInTheDocument()

    await screen.findByText('School resumption')
    await browser.click(screen.getByRole('button', { name: 'Mark as read: School resumption' }))
    await waitFor(() =>
      expect(
        requests.some((request) =>
          request.url.endsWith('/schools/school-1/announcements/ann-s1/read'),
        ),
      ).toBe(true),
    )

    const inboxHeading = await screen.findByRole('heading', { name: 'Your notifications' })
    const inbox = inboxHeading.closest('section')!
    expect(await within(inbox).findByText('Resumption notice')).toBeInTheDocument()
    await browser.click(within(inbox).getByRole('button', { name: 'Mark as read' }))
    await waitFor(() =>
      expect(
        requests.some((request) =>
          request.url.endsWith('/schools/school-1/notifications/notif-s1/read'),
        ),
      ).toBe(true),
    )
  })

  it('manages channel relationships and surfaces the last verified channel guard', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const requests: RecordedRequest[] = []
    let channels: Array<Record<string, unknown>> = [
      {
        id: 'channel-1',
        type: 'SMS',
        value: '08012345678',
        relationship: 'SELF',
        verified: true,
        verifiedAt: '2026-12-19T00:00:00.000Z',
        createdAt: '2026-12-19T00:00:00.000Z',
      },
      {
        id: 'channel-2',
        type: 'EMAIL',
        value: 'ada@example.com',
        relationship: 'SELF',
        verified: false,
        verifiedAt: null,
        createdAt: '2026-12-19T00:00:00.000Z',
      },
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
        if (url.endsWith('/auth/me')) return jsonResponse(mePayload(studentUser, studentSchool))
        if (url.endsWith('/schools/school-1/notifications/unread-count')) {
          return jsonResponse({ unreadCount: 0 })
        }
        if (url.endsWith('/channels') && method === 'GET') {
          return jsonResponse({ channels })
        }
        if (url.endsWith('/channels') && method === 'POST') {
          const payload = body as {
            type: string
            value: string
            relationship?: string
          }
          const channel = {
            id: 'channel-3',
            type: payload.type,
            value: payload.value,
            relationship: payload.relationship ?? 'SELF',
            verified: false,
            verifiedAt: null,
            createdAt: '2026-12-20T00:00:00.000Z',
          }
          channels = [...channels, channel]
          return jsonResponse(
            { channel, verified: false, otpSent: true, devOtp: '123456' },
            201,
          )
        }
        if (url.endsWith('/channels/channel-1') && method === 'DELETE') {
          return errorResponse(
            403,
            'LAST_VERIFIED_CHANNEL',
            'You must keep at least one verified recovery channel. Add and verify another channel before removing this one.',
          )
        }
        if (url.endsWith('/channels/channel-2') && method === 'DELETE') {
          channels = channels.filter((channel) => channel.id !== 'channel-2')
          return jsonResponse({ message: 'Channel removed' })
        }
        throw new Error(`Unexpected request: ${method} ${url}`)
      }),
    )

    const browser = userEvent.setup()
    renderAt('/student/channels')

    expect(await screen.findByText('08012345678')).toBeInTheDocument()
    expect(
      screen.getByText(/link a guardian or student contact to your account/i),
    ).toBeInTheDocument()

    await browser.selectOptions(screen.getByLabelText('Channel type'), 'SMS')
    await browser.selectOptions(screen.getByLabelText('Relationship'), 'GUARDIAN')
    await browser.type(screen.getByLabelText('Phone number'), '08099999999')
    await browser.click(screen.getByRole('button', { name: 'Add channel' }))

    expect(await screen.findByText('08099999999')).toBeInTheDocument()
    expect(
      await screen.findByText('This is a guardian contact channel linked to your account.'),
    ).toBeInTheDocument()
    const addCall = requests.find(
      (request) => request.method === 'POST' && request.url.endsWith('/channels'),
    )
    expect(addCall?.body).toEqual({
      type: 'SMS',
      value: '08099999999',
      relationship: 'GUARDIAN',
    })

    await browser.click(screen.getByRole('button', { name: 'Remove 08012345678' }))
    expect(
      await screen.findByText(
        'You must keep at least one verified recovery channel. Add and verify another channel before removing this one.',
      ),
    ).toBeInTheDocument()
    expect(
      requests.some(
        (request) =>
          request.method === 'DELETE' && request.url.endsWith('/channels/channel-1'),
      ),
    ).toBe(true)

    await browser.click(screen.getByRole('button', { name: 'Remove ada@example.com' }))
    expect(await screen.findByText('Email channel removed.')).toBeInTheDocument()
    expect(
      requests.some(
        (request) =>
          request.method === 'DELETE' && request.url.endsWith('/channels/channel-2'),
      ),
    ).toBe(true)
  })
})
