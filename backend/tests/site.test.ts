import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { hashPassword } from '../src/lib/password.js'
import { grantTestModules, testPrisma } from './db.js'

const dnsMocks = vi.hoisted(() => ({
  lookupCname: vi.fn<(_hostname: string) => Promise<string[]>>(async () => []),
  lookupA: vi.fn<(_hostname: string) => Promise<string[]>>(async () => []),
  lookupSystemA: vi.fn<(_hostname: string) => Promise<string[]>>(async () => []),
}))

vi.mock('../src/lib/dns.js', () => ({
  lookupCname: dnsMocks.lookupCname,
  lookupA: dnsMocks.lookupA,
  lookupSystemA: dnsMocks.lookupSystemA,
}))

type AdminSession = {
  user: { id: string }
  activeSchool: { id: string; slug: string }
  accessToken: string
}

async function signup(email = 'site-admin@example.com', schoolName = 'Oak Ridge School') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: 'password123',
    schoolName,
  })
  expect(res.status).toBe(201)
  const admin = res.body as AdminSession
  await grantTestModules(admin.activeSchool.id, ['announcements', 'sessionsFees'])
  return admin
}

async function createStaff(admin: AdminSession, email = 'staff@example.com') {
  const passwordHash = await hashPassword('password123')
  const user = await testPrisma.user.create({
    data: { email, name: 'Staff One', passwordHash },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STAFF' },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: 'password123' })
  expect(login.status).toBe(200)
  return login.body.accessToken as string
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

async function enableCustomDomains(admin: AdminSession) {
  const starter = await testPrisma.plan.findUniqueOrThrow({ where: { code: 'starter' } })
  await testPrisma.subscription.update({
    where: { schoolId: admin.activeSchool.id },
    data: { planId: starter.id },
  })
}

const pngBuffer = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001',
  'hex',
)

describe('Phase 5 — public site, page builder and domains', () => {
  beforeEach(() => {
    dnsMocks.lookupCname.mockReset()
    dnsMocks.lookupA.mockReset()
    dnsMocks.lookupSystemA.mockReset()
    dnsMocks.lookupCname.mockResolvedValue([])
    dnsMocks.lookupA.mockResolvedValue([])
    dnsMocks.lookupSystemA.mockResolvedValue([])
  })

  it('seeds default pages on signup and exposes published site via subdomain host', async () => {
    const admin = await signup()
    const pages = await testPrisma.sitePage.findMany({
      where: { schoolId: admin.activeSchool.id },
      include: { blocks: true },
      orderBy: { createdAt: 'asc' },
    })
    expect(pages.map((page) => page.slug)).toEqual(
      expect.arrayContaining(['home', 'about', 'contact', 'admissions']),
    )
    expect(pages.every((page) => page.status === 'PUBLISHED')).toBe(true)
    expect(pages.find((page) => page.isHome)?.slug).toBe('home')
    expect(pages.find((page) => page.slug === 'home')?.blocks.length).toBeGreaterThan(0)

    const profile = await request(app)
      .get('/api/public/school')
      .query({ host: `${admin.activeSchool.slug}.localhost:5173` })
    expect(profile.status).toBe(200)
    expect(profile.body.school.name).toBe('Oak Ridge School')
    expect(profile.body.homePageSlug).toBe('home')
    expect(profile.body.navigation.length).toBe(4)
    expect(profile.body.school).not.toHaveProperty('settings.paystackSubaccountCode')
    expect(profile.body.school).not.toHaveProperty('settings.mgtEmails')

    const home = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/pages/home`,
    )
    expect(home.status).toBe(200)
    expect(home.body.page.blocks[0].type).toBe('hero')
  })

  it('hides draft pages and hidden blocks from public, then publishes them', async () => {
    const admin = await signup()
    const created = await request(app)
      .post(`/api/schools/${admin.activeSchool.id}/site/pages`)
      .set(auth(admin.accessToken))
      .send({ title: 'Admissions FAQ', slug: 'faq' })
    expect(created.status).toBe(201)
    const pageId = created.body.id as string

    const hidden = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/pages/faq`,
    )
    expect(hidden.status).toBe(404)

    const block = await request(app)
      .post(`/api/schools/${admin.activeSchool.id}/site/pages/${pageId}/blocks`)
      .set(auth(admin.accessToken))
      .send({
        type: 'richText',
        config: { heading: 'Answer', body: 'Visible text' },
      })
    expect(block.status).toBe(201)
    const hiddenBlock = await request(app)
      .post(`/api/schools/${admin.activeSchool.id}/site/pages/${pageId}/blocks`)
      .set(auth(admin.accessToken))
      .send({
        type: 'richText',
        config: { heading: 'Secret', body: 'Hidden text' },
        visible: false,
      })
    expect(hiddenBlock.status).toBe(201)

    const publish = await request(app)
      .patch(`/api/schools/${admin.activeSchool.id}/site/pages/${pageId}`)
      .set(auth(admin.accessToken))
      .send({ status: 'PUBLISHED' })
    expect(publish.status).toBe(200)

    const publicPage = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/pages/faq`,
    )
    expect(publicPage.status).toBe(200)
    expect(publicPage.body.page.blocks).toHaveLength(1)
    expect(publicPage.body.page.blocks[0].config.heading).toBe('Answer')

    const adminPage = await request(app)
      .get(`/api/schools/${admin.activeSchool.id}/site/pages/${pageId}`)
      .set(auth(admin.accessToken))
    expect(adminPage.body.blocks).toHaveLength(2)
    expect(adminPage.body.blocks.some((b: { visible: boolean }) => b.visible === false)).toBe(true)
  })

  it('validates page slugs, home flag and block config, and persists reorder/duplicate', async () => {
    const admin = await signup()
    const base = `/api/schools/${admin.activeSchool.id}/site`

    const reserved = await request(app)
      .post(`${base}/pages`)
      .set(auth(admin.accessToken))
      .send({ title: 'Login', slug: 'login' })
    expect(reserved.status).toBe(400)

    const duplicateSlug = await request(app)
      .post(`${base}/pages`)
      .set(auth(admin.accessToken))
      .send({ title: 'Another Home', slug: 'home' })
    expect(duplicateSlug.status).toBe(409)

    const page = await request(app)
      .post(`${base}/pages`)
      .set(auth(admin.accessToken))
      .send({ title: 'Gallery Page' })
    expect(page.status).toBe(201)
    expect(page.body.slug).toBe('gallery-page')
    const pageId = page.body.id as string

    const badConfig = await request(app)
      .post(`${base}/pages/${pageId}/blocks`)
      .set(auth(admin.accessToken))
      .send({ type: 'hero', config: { imageUrl: 'javascript:alert(1)' } })
    expect(badConfig.status).toBe(400)

    const unknownField = await request(app)
      .post(`${base}/pages/${pageId}/blocks`)
      .set(auth(admin.accessToken))
      .send({ type: 'hero', config: { unexpected: true } })
    expect(unknownField.status).toBe(400)

    const badTextColor = await request(app)
      .post(`${base}/pages/${pageId}/blocks`)
      .set(auth(admin.accessToken))
      .send({ type: 'hero', config: { textColor: 'white' } })
    expect(badTextColor.status).toBe(400)

    const first = await request(app)
      .post(`${base}/pages/${pageId}/blocks`)
      .set(auth(admin.accessToken))
      .send({ type: 'hero', config: { heading: 'First', textColor: '#FFFFFF' } })
    const second = await request(app)
      .post(`${base}/pages/${pageId}/blocks`)
      .set(auth(admin.accessToken))
      .send({ type: 'contact', config: { heading: 'Second' } })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)

    const invalidReorder = await request(app)
      .post(`${base}/pages/${pageId}/reorder`)
      .set(auth(admin.accessToken))
      .send({ blockIds: [first.body.id] })
    expect(invalidReorder.status).toBe(400)

    const reordered = await request(app)
      .post(`${base}/pages/${pageId}/reorder`)
      .set(auth(admin.accessToken))
      .send({ blockIds: [second.body.id, first.body.id] })
    expect(reordered.status).toBe(200)
    expect(reordered.body.blocks.map((b: { id: string }) => b.id)).toEqual([
      second.body.id,
      first.body.id,
    ])
    expect(reordered.body.blocks.map((b: { order: number }) => b.order)).toEqual([0, 1])

    const duplicated = await request(app)
      .post(`${base}/blocks/${second.body.id}/duplicate`)
      .set(auth(admin.accessToken))
    expect(duplicated.status).toBe(201)
    expect(duplicated.body.order).toBe(1)
    expect(duplicated.body.type).toBe('contact')

    const homePage = await testPrisma.sitePage.findFirstOrThrow({
      where: { schoolId: admin.activeSchool.id, isHome: true },
    })
    const deleteHome = await request(app)
      .delete(`${base}/pages/${homePage.id}`)
      .set(auth(admin.accessToken))
    expect(deleteHome.status).toBe(409)

    const deletePage = await request(app)
      .delete(`${base}/pages/${pageId}`)
      .set(auth(admin.accessToken))
    expect(deletePage.status).toBe(204)
  })

  it('enforces roles and tenant isolation for site APIs', async () => {
    const adminA = await signup('admin-a@example.com', 'Alpha School')
    const adminB = await signup('admin-b@example.com', 'Beta School')
    const staffToken = await createStaff(adminA)

    const siteA = await request(app)
      .get(`/api/schools/${adminA.activeSchool.id}/site/pages`)
      .set(auth(staffToken))
    expect(siteA.status).toBe(403)
    expect(siteA.body.error.code).toBe('FORBIDDEN')

    const pageB = await testPrisma.sitePage.findFirstOrThrow({
      where: { schoolId: adminB.activeSchool.id },
    })
    const crossSchool = await request(app)
      .get(`/api/schools/${adminA.activeSchool.id}/site/pages/${pageB.id}`)
      .set(auth(adminA.accessToken))
    expect(crossSchool.status).toBe(404)

    const crossBlock = await request(app)
      .patch(`/api/schools/${adminA.activeSchool.id}/blocks/${pageB.id}`)
      .set(auth(adminA.accessToken))
      .send({ visible: false })
    expect(crossBlock.status).toBe(404)
  })

  it('resolves custom verified domains and hides unverified/suspended hosts', async () => {
    const admin = await signup()
    await enableCustomDomains(admin)
    const pending = await request(app)
      .post(`/api/schools/${admin.activeSchool.id}/domains`)
      .set(auth(admin.accessToken))
      .send({ hostname: 'www.ridge.example.com' })
    expect(pending.status).toBe(201)
    const domainId = pending.body.domain.id as string
    expect(pending.body.instructions.cnameTarget).toBe(`${admin.activeSchool.slug}.localhost`)

    const beforeVerify = await request(app)
      .get('/api/public/school')
      .query({ host: 'www.ridge.example.com' })
    expect(beforeVerify.status).toBe(404)

    dnsMocks.lookupCname.mockResolvedValue([`${admin.activeSchool.slug}.localhost.`])
    const verified = await request(app)
      .post(`/api/schools/${admin.activeSchool.id}/domains/${domainId}/verify`)
      .set(auth(admin.accessToken))
    expect(verified.status).toBe(200)
    expect(verified.body.domain.status).toBe('VERIFIED')
    expect(verified.body.verification.method).toBe('CNAME')

    const viaCustom = await request(app)
      .get('/api/public/school')
      .query({ host: 'www.ridge.example.com:443' })
    expect(viaCustom.status).toBe(200)
    expect(viaCustom.body.school.slug).toBe(admin.activeSchool.slug)

    await testPrisma.school.update({
      where: { id: admin.activeSchool.id },
      data: { status: 'SUSPENDED' },
    })
    const suspended = await request(app)
      .get('/api/public/school')
      .query({ host: 'www.ridge.example.com' })
    expect(suspended.status).toBe(404)
  })

  it('validates custom domain additions and supports A-record verification and deletion', async () => {
    const admin = await signup()
    await enableCustomDomains(admin)
    const base = `/api/schools/${admin.activeSchool.id}/domains`

    const platformDomain = await request(app)
      .post(base)
      .set(auth(admin.accessToken))
      .send({ hostname: 'anything.localhost' })
    expect(platformDomain.status).toBe(400)

    const invalid = await request(app)
      .post(base)
      .set(auth(admin.accessToken))
      .send({ hostname: 'not a domain' })
    expect(invalid.status).toBe(400)

    const added = await request(app)
      .post(base)
      .set(auth(admin.accessToken))
      .send({ hostname: 'admissions.ridge.edu.ng' })
    expect(added.status).toBe(201)
    const domainId = added.body.domain.id as string

    const duplicate = await request(app)
      .post(base)
      .set(auth(admin.accessToken))
      .send({ hostname: 'admissions.ridge.edu.ng' })
    expect(duplicate.status).toBe(409)

    dnsMocks.lookupCname.mockResolvedValue([])
    dnsMocks.lookupA.mockResolvedValue(['127.0.0.1'])
    const failed = await request(app)
      .post(`${base}/${domainId}/verify`)
      .set(auth(admin.accessToken))
    expect(failed.status).toBe(200)
    expect(failed.body.domain.status).toBe('VERIFIED')
    expect(failed.body.verification.method).toBe('A')

    const removed = await request(app)
      .delete(`${base}/${domainId}`)
      .set(auth(admin.accessToken))
    expect(removed.status).toBe(204)
    expect(await testPrisma.domain.findUnique({ where: { id: domainId } })).toBeNull()
  })

  it('only uses the OS hosts resolver for domain verification in development', async () => {
    const admin = await signup('hosts-admin@example.com', 'Hosts Test School')
    await enableCustomDomains(admin)
    const base = `/api/schools/${admin.activeSchool.id}/domains`
    const added = await request(app)
      .post(base)
      .set(auth(admin.accessToken))
      .send({ hostname: 'school.test' })
    expect(added.status).toBe(201)
    expect(added.body.instructions.records).toContainEqual({
      type: 'A',
      name: 'school.test',
      value: '127.0.0.1',
    })
    const domainId = added.body.domain.id as string

    dnsMocks.lookupA.mockImplementation(async (hostname: string) =>
      hostname === 'localhost' ? ['127.0.0.1'] : [],
    )
    dnsMocks.lookupSystemA.mockImplementation(async (hostname: string) =>
      hostname === 'school.test' ? ['127.0.0.1'] : [],
    )

    const outsideDev = await request(app)
      .post(`${base}/${domainId}/verify`)
      .set(auth(admin.accessToken))
    expect(outsideDev.status).toBe(200)
    expect(outsideDev.body.domain.status).toBe('FAILED')
    expect(dnsMocks.lookupSystemA).not.toHaveBeenCalled()

    const originalEnv = env.NODE_ENV
    try {
      env.NODE_ENV = 'development'
      const inDev = await request(app)
        .post(`${base}/${domainId}/verify`)
        .set(auth(admin.accessToken))
      expect(inDev.status).toBe(200)
      expect(inDev.body.domain.status).toBe('VERIFIED')
      expect(inDev.body.verification.method).toBe('A')
      expect(dnsMocks.lookupSystemA).toHaveBeenCalledWith('school.test')
    } finally {
      env.NODE_ENV = originalEnv
    }
  })

  it('validates theme settings and returns only public announcements', async () => {
    const admin = await signup()
    const badColor = await request(app)
      .patch(`/api/schools/${admin.activeSchool.id}`)
      .set(auth(admin.accessToken))
      .send({ settings: { primaryColor: 'red' } })
    expect(badColor.status).toBe(400)

    const updated = await request(app)
      .patch(`/api/schools/${admin.activeSchool.id}`)
      .set(auth(admin.accessToken))
      .send({
        settings: {
          primaryColor: '#123456',
          secondaryColor: '#F1A501',
          logoUrl: 'https://example.com/logo.png',
          contactEmail: 'office@ridge.example.com',
          motto: 'Excellence',
        },
      })
    expect(updated.status).toBe(200)

    const profile = await request(app)
      .get('/api/public/school')
      .query({ host: `${admin.activeSchool.slug}.localhost` })
    expect(profile.status).toBe(200)
    expect(profile.body.school.theme.primaryColor).toBe('#123456')
    expect(profile.body.school.settings.motto).toBe('Excellence')

    const session = await testPrisma.academicSession.create({
      data: { schoolId: admin.activeSchool.id, name: '2026/2027', type: 'MAIN', feesEnabled: true },
    })
    await testPrisma.announcement.create({
      data: {
        schoolId: admin.activeSchool.id,
        authorId: admin.user.id,
        scope: 'SCHOOL',
        sessionId: session.id,
        status: 'PUBLISHED',
        isPublic: true,
        title: 'Public Notice',
        body: 'School reopens Monday.',
        publishedAt: new Date(),
      },
    })
    await testPrisma.announcement.create({
      data: {
        schoolId: admin.activeSchool.id,
        authorId: admin.user.id,
        scope: 'SCHOOL',
        sessionId: session.id,
        status: 'PUBLISHED',
        isPublic: false,
        title: 'Internal Notice',
        body: 'Staff only.',
        publishedAt: new Date(),
      },
    })
    const news = await request(app).get(
      `/api/public/sites/${admin.activeSchool.slug}/announcements`,
    )
    expect(news.status).toBe(200)
    expect(news.body.announcements).toHaveLength(1)
    expect(news.body.announcements[0].title).toBe('Public Notice')
  })

  it('uploads valid school images and rejects unsupported/malformed files', async () => {
    const admin = await signup()

    const valid = await request(app)
      .post('/api/uploads')
      .set(auth(admin.accessToken))
      .attach('file', pngBuffer, { filename: 'logo.png', contentType: 'image/png' })
    expect(valid.status).toBe(201)
    expect(valid.body.file.url).toMatch(/\/uploads\/site\/.+\.png$/)
    expect(valid.body.file.mimeType).toBe('image/png')

    const invalid = await request(app)
      .post('/api/uploads')
      .set(auth(admin.accessToken))
      .attach('file', Buffer.from('<svg onload="alert(1)"/>'), {
        filename: 'evil.svg',
        contentType: 'image/svg+xml',
      })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('UNSUPPORTED_FILE_TYPE')
  })
})
