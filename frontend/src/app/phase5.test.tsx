import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../lib/AuthProvider'
import { clearTokens } from '../lib/tokenStore'
import type {
  DomainInfo,
  DomainInstructions,
  PublicSchoolResponse,
  SiteBlock,
  SiteBlockConfig,
  SitePage,
} from '../lib/types'
import { AppRoutes } from './AppRoutes'

const hostState = vi.hoisted(() => ({ hostname: 'localhost' }))

vi.mock('../lib/slug', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/slug')>()
  return {
    ...actual,
    currentSchoolSlug: (override?: string) => actual.currentSchoolSlug(override ?? hostState.hostname),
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
      const body =
        typeof rawBody === 'string'
          ? JSON.parse(rawBody) as unknown
          : rawBody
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

const adminUser = {
  id: 'user-1',
  email: 'ada@example.com',
  phone: null,
  name: 'Ada Obi',
  platformRole: null,
  mustChangePassword: false,
}

const mePayload = {
  user: adminUser,
  schools: [adminSchool],
  activeSchool: adminSchool,
  onboarding: onboardingComplete,
}

const publicSchool: PublicSchoolResponse = {
  school: {
    id: 'school-1',
    name: 'Demo Academy',
    slug: 'demo',
    theme: {
      logoUrl: null,
      primaryColor: '#123456',
      secondaryColor: '#F1A501',
    },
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
    { id: 'page-about', slug: 'about', title: 'About', isHome: false },
  ],
  homePageSlug: 'home',
}

const defaultSettings = {
  primaryColor: '#181E4B',
  secondaryColor: '#F1A501',
  contactEmail: 'ada@example.com',
  contactPhone: null,
  address: null,
  motto: null,
}

const schoolDetail = {
  id: 'school-1',
  name: 'Bright Stars Academy',
  slug: 'bright-stars-academy',
  status: 'ACTIVE',
  settings: defaultSettings,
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

function makePage(overrides: Partial<SitePage> = {}): SitePage {
  return {
    id: 'page-1',
    schoolId: 'school-1',
    slug: 'home',
    title: 'Home',
    status: 'DRAFT',
    isHome: true,
    seoTitle: null,
    seoDescription: null,
    blocksCount: 2,
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
    ...overrides,
  }
}

function makeBlock(overrides: Partial<SiteBlock> = {}): SiteBlock {
  return {
    id: 'block-1',
    pageId: 'page-1',
    type: 'hero',
    order: 0,
    config: { heading: 'Welcome to Bright Stars', subheading: 'A great place to learn.' },
    visible: true,
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
    ...overrides,
  }
}

const secondaryBlock = makeBlock({
  id: 'block-2',
  type: 'richText',
  order: 1,
  config: { heading: 'Our values', body: 'Curiosity and kindness.' },
})

const domainInstructions: DomainInstructions = {
  hostname: 'www.example.edu.ng',
  cnameTarget: 'bright-stars-academy.localhost',
  aTarget: null,
  records: [{ type: 'CNAME', name: 'www.example.edu.ng', value: 'bright-stars-academy.localhost' }],
  instructions: ['Create a CNAME record for www.example.edu.ng pointing to bright-stars-academy.localhost.'],
}

const subdomainInstructions: DomainInstructions = {
  hostname: 'bright-stars-academy.localhost',
  cnameTarget: 'bright-stars-academy.localhost',
  aTarget: null,
  records: [
    {
      type: 'CNAME',
      name: 'bright-stars-academy.localhost',
      value: 'bright-stars-academy.localhost',
    },
  ],
  instructions: ['Your school subdomain is active automatically.'],
}

function adminHandler(state: {
  pages: SitePage[]
  blocks: SiteBlock[]
  settings: Record<string, unknown>
  domains: DomainInfo[]
}) {
  return (request: RecordedRequest): Response => {
    const { method, path, body } = request

    if (path.endsWith('/auth/refresh')) {
      return jsonResponse({ accessToken: 'access-1', refreshToken: 'refresh-2' })
    }
    if (path.endsWith('/auth/me')) return jsonResponse(mePayload)
    if (path.endsWith('/uploads') && method === 'POST') {
      expect(body).toBeInstanceOf(FormData)
      expect((body as FormData).get('file')).toBeInstanceOf(File)
      return jsonResponse(
        {
          file: {
            url: 'http://localhost:5000/uploads/site/logo.png',
            key: 'site/logo.png',
            size: 64,
            mimeType: 'image/png',
          },
        },
        201,
      )
    }
    if (path.endsWith('/schools/school-1') && method === 'GET') {
      return jsonResponse({ ...schoolDetail, settings: state.settings })
    }
    if (path.endsWith('/schools/school-1') && method === 'PATCH') {
      const payload = body as { settings: Record<string, unknown> }
      state.settings = { ...state.settings, ...payload.settings }
      return jsonResponse({ ...schoolDetail, settings: state.settings })
    }

    if (path.endsWith('/schools/school-1/site/pages') && method === 'GET') {
      return jsonResponse({
        pages: state.pages.map((page) => ({
          ...page,
          blocksCount: state.blocks.filter((block) => block.pageId === page.id).length,
        })),
      })
    }
    if (path.endsWith('/schools/school-1/site/pages') && method === 'POST') {
      const payload = body as { title: string; slug?: string; isHome?: boolean }
      const page = makePage({
        id: 'page-new',
        title: payload.title,
        slug: payload.slug ?? 'new-page',
        status: 'DRAFT',
        isHome: payload.isHome ?? false,
        blocksCount: 0,
      })
      state.pages = [...state.pages, page]
      return jsonResponse(page, 201)
    }

    const reorderMatch = /\/site\/pages\/([^/]+)\/reorder$/.exec(path)
    if (reorderMatch && method === 'POST') {
      const { blockIds } = body as { blockIds: string[] }
      expect(blockIds).toHaveLength(state.blocks.length)
      state.blocks = blockIds.map(
        (id, index) => state.blocks.find((block) => block.id === id)! && {
          ...state.blocks.find((block) => block.id === id)!,
          order: index,
        },
      )
      return jsonResponse({ blocks: state.blocks })
    }

    const pageBlocksMatch = /\/site\/pages\/([^/]+)\/blocks$/.exec(path)
    if (pageBlocksMatch && method === 'POST') {
      const payload = body as {
        type: SiteBlock['type']
        config?: SiteBlockConfig
        visible?: boolean
      }
      const block = makeBlock({
        id: 'block-new',
        pageId: pageBlocksMatch[1]!,
        type: payload.type,
        order: state.blocks.length,
        config: payload.config ?? {},
        visible: payload.visible ?? true,
      })
      state.blocks = [...state.blocks, block]
      return jsonResponse(block, 201)
    }

    const pageMatch = /\/site\/pages\/([^/]+)$/.exec(path)
    if (pageMatch) {
      const pageId = pageMatch[1]!
      const page = state.pages.find((item) => item.id === pageId)
      if (!page) return jsonResponse({ error: { code: 'PAGE_NOT_FOUND', message: 'Page not found' } }, 404)
      if (method === 'GET') {
        return jsonResponse({
          page,
          blocks: state.blocks
            .filter((block) => block.pageId === pageId)
            .sort((a, b) => a.order - b.order),
        })
      }
      if (method === 'PATCH') {
        Object.assign(page, body as Partial<SitePage>)
        return jsonResponse(page)
      }
      if (method === 'DELETE') {
        state.pages = state.pages.filter((item) => item.id !== pageId)
        state.blocks = state.blocks.filter((block) => block.pageId !== pageId)
        return jsonResponse(null, 204)
      }
    }

    const blockMatch = /\/site\/blocks\/([^/]+)$/.exec(path)
    if (blockMatch) {
      const blockId = blockMatch[1]!
      const block = state.blocks.find((item) => item.id === blockId)
      if (!block) return jsonResponse({ error: { code: 'BLOCK_NOT_FOUND', message: 'Block not found' } }, 404)
      if (method === 'PATCH') {
        Object.assign(block, body as Partial<SiteBlock>)
        return jsonResponse(block)
      }
      if (method === 'DELETE') {
        state.blocks = state.blocks.filter((item) => item.id !== blockId)
        return jsonResponse(null, 204)
      }
    }

    if (path.endsWith('/schools/school-1/domains') && method === 'GET') {
      return jsonResponse({
        baseDomain: 'localhost',
        subdomain: {
          hostname: 'bright-stars-academy.localhost',
          type: 'SUBDOMAIN',
          status: 'VERIFIED',
          instructions: subdomainInstructions,
        },
        domains: state.domains.map((domain) => ({
          ...domain,
          instructions: domainInstructions,
        })),
      })
    }
    if (path.endsWith('/schools/school-1/domains') && method === 'POST') {
      const { hostname } = body as { hostname: string }
      const domain: DomainInfo = {
        id: 'domain-1',
        schoolId: 'school-1',
        hostname,
        type: 'CUSTOM',
        status: 'PENDING',
        createdAt: '2026-12-20T00:00:00.000Z',
        updatedAt: '2026-12-20T00:00:00.000Z',
        instructions: domainInstructions,
      }
      state.domains = [domain]
      return jsonResponse({ domain, instructions: domainInstructions }, 201)
    }
    const verifyMatch = /\/domains\/([^/]+)\/verify$/.exec(path)
    if (verifyMatch && method === 'POST') {
      const domain = state.domains.find((item) => item.id === verifyMatch[1]!)!
      domain.status = 'VERIFIED'
      return jsonResponse({
        domain,
        instructions: domainInstructions,
        verification: {
          verified: true,
          method: 'CNAME',
          checkedAt: '2026-12-26T00:00:00.000Z',
          cnameRecords: ['bright-stars-academy.localhost'],
          aRecords: [],
          expected: { cnameTarget: 'bright-stars-academy.localhost', aTarget: null },
        },
      })
    }
    const deleteDomainMatch = /\/domains\/([^/]+)$/.exec(path)
    if (deleteDomainMatch && method === 'DELETE') {
      state.domains = state.domains.filter((item) => item.id !== deleteDomainMatch[1]!)
      return jsonResponse(null, 204)
    }

    throw new Error(`Unexpected request: ${method} ${path}`)
  }
}

describe('phase 5 — public school site and website builder', () => {
  beforeEach(() => {
    clearTokens()
    window.localStorage.clear()
    hostState.hostname = 'localhost'
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders the marketing landing page on the root domain', () => {
    renderAt('/')
    expect(
      screen.getByRole('heading', { name: /give your school a digital home/i }),
    ).toBeInTheDocument()
  })

  it('renders the tenant public home from published blocks without auth headers', async () => {
    hostState.hostname = 'demo.localhost'
    const requests = installFetch((request) => {
      if (request.path === '/api/public/school') {
        return jsonResponse(publicSchool)
      }
      if (request.path === '/api/public/sites/demo/pages/home') {
        return jsonResponse({
          school: publicSchool.school,
          page: {
            id: 'page-home',
            slug: 'home',
            title: 'Home',
            isHome: true,
            seoTitle: 'Demo Academy Home',
            seoDescription: null,
            updatedAt: '2026-12-26T00:00:00.000Z',
            blocks: [
              {
                id: 'b1',
                type: 'hero',
                order: 0,
                config: {
                  heading: 'Welcome to Demo Academy',
                  subheading: 'Learn <b>safely</b> with us',
                  primaryLabel: 'Admissions',
                  primaryHref: '/admissions',
                },
              },
              {
                id: 'b2',
                type: 'announcements',
                order: 1,
                config: { heading: 'Latest announcements', limit: 3 },
              },
              {
                id: 'b3',
                type: 'loginButton',
                order: 2,
                config: { heading: 'Portal', buttonLabel: 'Sign in to portal' },
              },
            ],
          },
        })
      }
      if (request.path === '/api/public/sites/demo/announcements') {
        return jsonResponse({
          announcements: [
            {
              id: 'a1',
              title: 'Public: Open Day',
              body: 'Join us on Friday.',
              publishedAt: '2026-12-20T00:00:00.000Z',
            },
          ],
        })
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    const { container } = renderAt('/')

    expect(await screen.findByRole('heading', { name: 'Welcome to Demo Academy' })).toBeInTheDocument()
    expect(await screen.findByText('Public: Open Day')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in to portal' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about')
    expect(screen.getByRole('link', { name: 'Portal login' })).toHaveAttribute('href', '/login')
    expect(screen.getByText('hello@demo.edu.ng')).toBeInTheDocument()
    expect(screen.getByText('Excellence in every learner')).toBeInTheDocument()
    expect(document.title).toBe('Demo Academy Home — Demo Academy')

    // Safe text rendering — HTML tags in config are escaped as text, not parsed.
    expect(screen.getByText('Learn <b>safely</b> with us')).toBeInTheDocument()
    expect(container.querySelector('b')).toBeNull()

    expect(requests.length).toBeGreaterThanOrEqual(3)
    for (const request of requests) {
      expect(request.headers.Authorization).toBeUndefined()
    }
    const schoolCall = requests.find((request) => request.path === '/api/public/school')
    expect(schoolCall?.url).toContain('host=demo.localhost%3A5173')
  })

  it('shows a friendly unavailable state for draft pages and unknown school hosts', async () => {
    hostState.hostname = 'demo.localhost'
    installFetch((request) => {
      if (request.path === '/api/public/school') return jsonResponse(publicSchool)
      if (request.path === '/api/public/sites/demo/pages/draft-news') {
        return jsonResponse(
          { error: { code: 'PAGE_NOT_FOUND', message: 'Page not found' } },
          404,
        )
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/draft-news')
    expect(await screen.findByRole('heading', { name: 'School site unavailable' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to login' })).toHaveAttribute('href', '/login')
  })

  it('shows the unavailable state when the public school profile cannot be resolved', async () => {
    hostState.hostname = 'suspended.localhost'
    installFetch((request) => {
      if (request.path === '/api/public/school') {
        return jsonResponse(
          { error: { code: 'SCHOOL_NOT_FOUND', message: 'School site not found' } },
          404,
        )
      }
      throw new Error(`Unexpected request: ${request.method} ${request.path}`)
    })

    renderAt('/')
    expect(await screen.findByRole('heading', { name: 'School site unavailable' })).toBeInTheDocument()
  })

  it('loads admin website pages/blocks, adds a block, saves draft and publishes', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const state = {
      pages: [makePage(), makePage({ id: 'page-2', slug: 'about', title: 'About', isHome: false })],
      blocks: [makeBlock(), secondaryBlock],
      settings: { ...defaultSettings },
      domains: [] as DomainInfo[],
    }
    const requests = installFetch(adminHandler(state))
    const browser = userEvent.setup()

    renderAt('/admin/website')

    expect(await screen.findByRole('heading', { name: 'School website' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /^1\s*Hero$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^2\s*Rich text$/ })).toBeInTheDocument()
    expect(screen.getByLabelText('Heading')).toHaveValue('Welcome to Bright Stars')

    await browser.click(screen.getByRole('button', { name: '+ Rich text' }))
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    const headingField = screen.getByLabelText('Heading')
    await browser.clear(headingField)
    await browser.type(headingField, 'Admissions information')
    await browser.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => {
      expect(
        requests.some(
          (request) =>
            request.method === 'POST' &&
            request.path === '/api/schools/school-1/site/pages/page-1/blocks' &&
            (request.body as { type?: string }).type === 'richText',
        ),
      ).toBe(true)
    })
    const createBlock = requests.find(
      (request) =>
        request.method === 'POST' &&
        request.path === '/api/schools/school-1/site/pages/page-1/blocks',
    )
    expect(createBlock?.body).toMatchObject({
      type: 'richText',
      config: { heading: 'Admissions information' },
      visible: true,
    })
    const reorderAfterAdd = requests.filter(
      (request) => request.method === 'POST' && request.path.endsWith('/reorder'),
    )
    expect(reorderAfterAdd.at(-1)?.body).toEqual({
      blockIds: ['block-1', 'block-2', 'block-new'],
    })

    expect(await screen.findByText('Draft saved.')).toBeInTheDocument()
    await browser.click(screen.getByRole('button', { name: 'Publish' }))

    expect(await screen.findByText('Page published.')).toBeInTheDocument()
    const publishCall = requests.find(
      (request) =>
        request.method === 'PATCH' &&
        request.path === '/api/schools/school-1/site/pages/page-1' &&
        (request.body as { status?: string }).status === 'PUBLISHED',
    )
    expect(publishCall).toBeDefined()
  })

  it('reorders blocks with up/down buttons and sends the new order to the API', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const state = {
      pages: [makePage()],
      blocks: [makeBlock(), secondaryBlock],
      settings: { ...defaultSettings },
      domains: [] as DomainInfo[],
    }
    const requests = installFetch(adminHandler(state))
    const browser = userEvent.setup()

    renderAt('/admin/website')
    expect(await screen.findByRole('button', { name: /^1\s*Hero$/ })).toBeInTheDocument()

    await browser.click(screen.getByRole('button', { name: 'Move Rich text block up' }))
    await browser.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => {
      const reorder = requests.find(
        (request) => request.method === 'POST' && request.path.endsWith('/reorder'),
      )
      expect(reorder?.body).toEqual({ blockIds: ['block-2', 'block-1'] })
    })

    expect(await screen.findByText('Draft saved.')).toBeInTheDocument()
    const blockRows = screen.getAllByRole('button', { name: /Drag .* block/ })
    expect(within(blockRows[0]!.parentElement!).getByText('Rich text')).toBeInTheDocument()
  })

  it('uploads a theme logo and saves theme settings', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const state = {
      pages: [makePage()],
      blocks: [makeBlock()],
      settings: { ...defaultSettings },
      domains: [] as DomainInfo[],
    }
    const requests = installFetch(adminHandler(state))
    const browser = userEvent.setup()

    renderAt('/admin/website')
    expect(await screen.findByRole('heading', { name: 'School website' })).toBeInTheDocument()
    await browser.click(screen.getByRole('tab', { name: 'Theme' }))
    expect(await screen.findByLabelText('Logo URL')).toBeInTheDocument()

    const logo = new File(['png-bytes'], 'logo.png', { type: 'image/png' })
    await browser.upload(screen.getByLabelText('Upload logo', { selector: 'input' }), logo)

    await waitFor(() => {
      expect(screen.getByAltText('School logo preview')).toHaveAttribute(
        'src',
        'http://localhost:5000/uploads/site/logo.png',
      )
    })
    const uploadCall = requests.find((request) => request.path === '/api/uploads')
    expect(uploadCall?.headers.Authorization).toBe('Bearer access-1')

    await browser.click(screen.getByRole('button', { name: 'Save theme' }))
    expect(await screen.findByText('Theme settings saved.')).toBeInTheDocument()
    const patch = requests.find(
      (request) =>
        request.method === 'PATCH' && request.path === '/api/schools/school-1',
    )
    const patchBody = patch?.body as { settings: Record<string, unknown> } | undefined
    expect(patchBody?.settings).toMatchObject({
      logoUrl: 'http://localhost:5000/uploads/site/logo.png',
      primaryColor: '#181E4B',
    })
  })

  it('adds, verifies and deletes a custom domain', async () => {
    window.localStorage.setItem('sam.refreshToken', 'refresh-1')
    const state = {
      pages: [makePage()],
      blocks: [makeBlock()],
      settings: { ...defaultSettings },
      domains: [] as DomainInfo[],
    }
    const requests = installFetch(adminHandler(state))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const browser = userEvent.setup()

    renderAt('/admin/website')
    expect(await screen.findByRole('heading', { name: 'School website' })).toBeInTheDocument()
    await browser.click(screen.getByRole('tab', { name: 'Domains' }))
    expect(
      await screen.findByRole('heading', { name: 'Your built-in school address' }),
    ).toBeInTheDocument()
    expect(
      screen.getAllByText('bright-stars-academy.localhost', { selector: 'p' }).length,
    ).toBeGreaterThan(1)

    await browser.type(screen.getByLabelText('Domain name'), 'www.example.edu.ng')
    await browser.click(screen.getByRole('button', { name: 'Add domain' }))
    expect(await screen.findByRole('heading', { name: 'www.example.edu.ng' })).toBeInTheDocument()
    expect(
      screen.getAllByText('bright-stars-academy.localhost', { selector: 'td' }).length,
    ).toBeGreaterThan(0)
    const addCall = requests.find(
      (request) =>
        request.method === 'POST' && request.path === '/api/schools/school-1/domains',
    )
    expect(addCall?.body).toEqual({ hostname: 'www.example.edu.ng' })

    await browser.click(screen.getByRole('button', { name: 'Verify' }))
    expect(await screen.findByText(/Verified via CNAME record/i)).toBeInTheDocument()
    expect(screen.getByText(/CNAME records found:/i)).toHaveTextContent(
      'bright-stars-academy.localhost',
    )
    expect(
      requests.some(
        (request) =>
          request.method === 'POST' &&
          request.path === '/api/schools/school-1/domains/domain-1/verify',
      ),
    ).toBe(true)

    await browser.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('No custom domains linked yet.')).toBeInTheDocument()
    expect(
      requests.some(
        (request) =>
          request.method === 'DELETE' &&
          request.path === '/api/schools/school-1/domains/domain-1',
      ),
    ).toBe(true)
  })
})
