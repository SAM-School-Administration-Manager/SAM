import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../lib/AuthProvider'
import { clearTokens } from '../lib/tokenStore'
import { BASELINE_MODULES } from '../test/fixtures'
import { AppRoutes } from './AppRoutes'

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => data,
  } as Response
}

const mePayload = {
  user: {
    id: 'u1',
    name: 'Ada Obi',
    email: 'ada@example.com',
    phone: null,
    platformRole: null,
    mustChangePassword: false,
  },
  schools: [
    {
      id: 'school-1',
      name: 'Bright Stars',
      slug: 'bright-stars',
      role: 'SCHOOL_ADMIN',
      modules: BASELINE_MODULES,
    },
  ],
  activeSchool: {
    id: 'school-1',
    name: 'Bright Stars',
    slug: 'bright-stars',
    role: 'SCHOOL_ADMIN',
    modules: BASELINE_MODULES,
  },
  onboarding: {
    required: false,
    mustChangePassword: false,
    requiresChannel: false,
    hasVerifiedChannel: true,
  },
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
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

function installMockFetch(populated: boolean) {
  const settings = populated
    ? { motto: 'Knowledge first', logoUrl: 'https://example.com/logo.png' }
    : {}
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/refresh')) return jsonResponse({ accessToken: 'a1', refreshToken: 'r2' })
      if (url.endsWith('/auth/me')) return jsonResponse(mePayload)
      if (url.endsWith('/schools/school-1/billing')) {
        return jsonResponse({
          plan: { name: 'Starter' },
          subscription: { status: 'ACTIVE' },
          usage: { activeStudents: populated ? 25 : 0 },
        })
      }
      if (url.endsWith('/schools/school-1/academic/sessions')) {
        return jsonResponse({
          sessions: populated ? [{ id: 's1', name: '2026/2027', terms: [{ id: 't1', name: 'Term 1' }] }] : [],
        })
      }
      if (url.endsWith('/schools/school-1/academic/classes')) {
        return jsonResponse({ classes: populated ? [{ id: 'c1', arms: [{ id: 'a1' }] }] : [] })
      }
      if (url.endsWith('/schools/school-1/academic/subjects')) {
        return jsonResponse({ subjects: populated ? [{ id: 'sub1' }] : [] })
      }
      if (url.endsWith('/schools/school-1/staff')) {
        return jsonResponse({ staff: populated ? [{ id: 'st1' }] : [] })
      }
      if (url.endsWith('/schools/school-1/site/pages')) {
        return jsonResponse({ pages: [{ id: 'p1', status: populated ? 'PUBLISHED' : 'DRAFT' }] })
      }
      if (url.endsWith('/schools/school-1')) {
        return jsonResponse({
          id: 'school-1',
          name: 'Bright Stars',
          slug: 'bright-stars',
          status: 'ACTIVE',
          settings,
          modules: BASELINE_MODULES,
          createdAt: '2026-01-01T00:00:00.000Z',
        })
      }
      return jsonResponse({}, 404)
    }),
  )
}

describe('real setup checklist progress (no build-phase placeholders)', () => {
  beforeEach(() => {
    clearTokens()
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows only 1 of 6 complete for a brand-new school and removes Phase-0 stub copy', async () => {
    installMockFetch(false)
    renderAt('/admin')
    expect(await screen.findByText('1 of 6 complete')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/arrive in Phase|school admin shell|arrives in Phase/i)
    expect(screen.getByRole('link', { name: 'Open billing' })).toBeInTheDocument()
  })

  it('computes 6 of 6 complete from real school data on dashboard and onboarding', async () => {
    installMockFetch(true)
    const first = renderAt('/admin')
    expect(await screen.findByText('6 of 6 complete')).toBeInTheDocument()
    expect(screen.getByText('Your school setup is complete.')).toBeInTheDocument()
    expect(screen.getByText(/You are on the Starter plan/)).toBeInTheDocument()
    first.unmount()

    renderAt('/onboarding')
    expect(await screen.findByText('6 of 6 done')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/Phase 1|Phase 5|as each phase unlocks/i)
    expect(screen.getAllByRole('link', { name: 'School settings' }).length).toBeGreaterThan(0)
  })
})
