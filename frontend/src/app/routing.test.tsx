import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../lib/AuthProvider'
import { clearTokens } from '../lib/tokenStore'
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

const schoolSummary = {
  id: 'school-1',
  name: 'Bright Stars Academy',
  slug: 'bright-stars-academy',
  role: 'SCHOOL_ADMIN',
}

const mePayload = {
  user,
  schools: [schoolSummary],
  activeSchool: schoolSummary,
}

const schoolDetail = {
  id: 'school-1',
  name: 'Bright Stars Academy',
  slug: 'bright-stars-academy',
  status: 'ACTIVE',
  settings: { contactEmail: 'ada@example.com' },
  modules: {},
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
          return jsonResponse({ ...mePayload, user: { ...user, mustChangePassword: true } })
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
})
