import { Prisma, type SiteBlock } from '@prisma/client'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { resolveModules } from '../../lib/schoolModules.js'
import { normalizeSlug } from '../../lib/slug.js'
import { isSiteBlockType, validateBlockConfig } from './site.blocks.js'
import { ensureDefaultSitePages } from './site.defaults.js'
import type {
  CreateSiteBlockInput,
  CreateSitePageInput,
  ReorderSiteBlocksInput,
  UpdateSiteBlockInput,
  UpdateSitePageInput,
} from './site.schemas.js'

export const DEFAULT_PRIMARY_COLOR = '#181E4B'
export const DEFAULT_SECONDARY_COLOR = '#F1A501'

const RESERVED_PAGE_SLUGS = new Set([
  'login',
  'signup',
  'logout',
  'admin',
  'staff',
  'student',
  'onboarding',
  'accept-invite',
  'forgot-password',
  'reset-password',
  'api',
  'uploads',
  'health',
  'www',
  'app',
])

const publicSchoolSelect = {
  id: true,
  name: true,
  slug: true,
  status: true,
  settings: true,
  modules: true,
} as const

type PublicSchoolRow = Prisma.SchoolGetPayload<{ select: typeof publicSchoolSelect }>

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function validationError(path: string, message: string) {
  return new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [{ path, message }])
}

function serializeBlock(block: SiteBlock) {
  return {
    id: block.id,
    pageId: block.pageId,
    type: block.type,
    order: block.order,
    config: asRecord(block.config),
    visible: block.visible,
    createdAt: block.createdAt,
    updatedAt: block.updatedAt,
  }
}

type PageWithCount = Prisma.SitePageGetPayload<{
  include: { _count: { select: { blocks: true } } }
}>

function serializePage(page: PageWithCount) {
  return {
    id: page.id,
    schoolId: page.schoolId,
    slug: page.slug,
    title: page.title,
    status: page.status,
    isHome: page.isHome,
    seoTitle: page.seoTitle,
    seoDescription: page.seoDescription,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
    blocksCount: page._count.blocks,
  }
}

async function findPageForSchool(schoolId: string, pageId: string) {
  const page = await prisma.sitePage.findFirst({
    where: { id: pageId, schoolId },
    include: { _count: { select: { blocks: true } } },
  })
  if (!page) {
    throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found')
  }
  return page
}

function assertPageSlugAllowed(slug: string) {
  if (RESERVED_PAGE_SLUGS.has(slug)) {
    throw validationError('slug', 'That page URL is reserved. Please choose another.')
  }
}

async function assertPageSlugAvailable(
  schoolId: string,
  slug: string,
  excludePageId?: string,
): Promise<void> {
  const existing = await prisma.sitePage.findFirst({
    where: {
      schoolId,
      slug,
      ...(excludePageId ? { id: { not: excludePageId } } : {}),
    },
    select: { id: true },
  })
  if (existing) {
    throw new AppError(409, 'PAGE_SLUG_TAKEN', 'Another page in this school already uses that URL')
  }
}

async function generateUniquePageSlug(schoolId: string, title: string): Promise<string> {
  let base = normalizeSlug(title).slice(0, 48).replace(/-+$/g, '')
  if (!base) base = 'page'
  if (RESERVED_PAGE_SLUGS.has(base)) base = `${base}-page`

  for (let suffix = 1; suffix <= 100; suffix += 1) {
    const candidate = suffix === 1 ? base : `${base}-${suffix}`
    const existing = await prisma.sitePage.findFirst({
      where: { schoolId, slug: candidate },
      select: { id: true },
    })
    if (!existing) return candidate
  }
  throw new AppError(500, 'SLUG_GENERATION_FAILED', 'Could not generate a page URL')
}

export async function listSitePages(schoolId: string) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, name: true },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  await ensureDefaultSitePages(prisma, school.id, school.name)

  const pages = await prisma.sitePage.findMany({
    where: { schoolId },
    include: { _count: { select: { blocks: true } } },
    orderBy: [{ isHome: 'desc' }, { createdAt: 'asc' }],
  })
  return { pages: pages.map(serializePage) }
}

export async function createSitePage(
  schoolId: string,
  actorUserId: string,
  input: CreateSitePageInput,
) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, name: true },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  await ensureDefaultSitePages(prisma, school.id, school.name)

  let slug: string
  if (input.slug) {
    assertPageSlugAllowed(input.slug)
    await assertPageSlugAvailable(schoolId, input.slug)
    slug = input.slug
  } else {
    slug = await generateUniquePageSlug(schoolId, input.title)
  }

  const page = await prisma.$transaction(async (tx) => {
    if (input.isHome) {
      await tx.sitePage.updateMany({
        where: { schoolId, isHome: true },
        data: { isHome: false },
      })
    }
    const created = await tx.sitePage.create({
      data: {
        schoolId,
        slug,
        title: input.title,
        status: 'DRAFT',
        isHome: input.isHome ?? false,
        seoTitle: input.seoTitle ?? null,
        seoDescription: input.seoDescription ?? null,
      },
      include: { _count: { select: { blocks: true } } },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'site.page_created',
      targetType: 'SitePage',
      targetId: created.id,
      metadata: { slug: created.slug, isHome: created.isHome },
    })
    return created
  })

  return serializePage(page)
}

export async function getSitePage(schoolId: string, pageId: string) {
  const page = await findPageForSchool(schoolId, pageId)
  const blocks = await prisma.siteBlock.findMany({
    where: { pageId: page.id },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  })
  return {
    page: serializePage(page),
    blocks: blocks.map(serializeBlock),
  }
}

export async function updateSitePage(
  schoolId: string,
  actorUserId: string,
  pageId: string,
  input: UpdateSitePageInput,
) {
  const existing = await findPageForSchool(schoolId, pageId)

  if (input.slug !== undefined && input.slug !== existing.slug) {
    assertPageSlugAllowed(input.slug)
    await assertPageSlugAvailable(schoolId, input.slug, existing.id)
  }
  if (input.isHome === false && existing.isHome) {
    throw new AppError(
      409,
      'HOME_PAGE_REQUIRED',
      'Set another page as home before removing the home flag from this page',
    )
  }

  const page = await prisma.$transaction(async (tx) => {
    if (input.isHome === true && !existing.isHome) {
      await tx.sitePage.updateMany({
        where: { schoolId, isHome: true, id: { not: existing.id } },
        data: { isHome: false },
      })
    }
    const updated = await tx.sitePage.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle } : {}),
        ...(input.seoDescription !== undefined ? { seoDescription: input.seoDescription } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.isHome !== undefined ? { isHome: input.isHome } : {}),
      },
      include: { _count: { select: { blocks: true } } },
    })
    const statusChanged = input.status !== undefined && input.status !== existing.status
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: statusChanged
        ? input.status === 'PUBLISHED'
          ? 'site.page_published'
          : 'site.page_unpublished'
        : 'site.page_updated',
      targetType: 'SitePage',
      targetId: updated.id,
      metadata: {
        fields: Object.keys(input),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    })
    return updated
  })

  return serializePage(page)
}

export async function deleteSitePage(schoolId: string, actorUserId: string, pageId: string) {
  const existing = await findPageForSchool(schoolId, pageId)
  if (existing.isHome) {
    throw new AppError(
      409,
      'HOME_PAGE_REQUIRED',
      'Set another page as home before deleting this page',
    )
  }
  const pageCount = await prisma.sitePage.count({ where: { schoolId } })
  if (pageCount <= 1) {
    throw new AppError(409, 'LAST_PAGE', 'A school site must keep at least one page')
  }

  await prisma.$transaction(async (tx) => {
    await tx.sitePage.delete({ where: { id: existing.id } })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'site.page_deleted',
      targetType: 'SitePage',
      targetId: existing.id,
      metadata: { title: existing.title, slug: existing.slug },
    })
  })
}

async function findBlockForSchool(schoolId: string, blockId: string) {
  const block = await prisma.siteBlock.findFirst({
    where: { id: blockId, page: { schoolId } },
    include: { page: { select: { id: true, schoolId: true } } },
  })
  if (!block) {
    throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found')
  }
  return block
}

export async function createSiteBlock(
  schoolId: string,
  actorUserId: string,
  pageId: string,
  input: CreateSiteBlockInput,
) {
  const page = await prisma.sitePage.findFirst({
    where: { id: pageId, schoolId },
    select: { id: true },
  })
  if (!page) {
    throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found')
  }

  const rawConfig = input.config === undefined ? {} : input.config
  const validated = validateBlockConfig(input.type, rawConfig)
  if (!validated.ok) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', validated.issues)
  }

  const block = await prisma.$transaction(async (tx) => {
    const last = await tx.siteBlock.findFirst({
      where: { pageId: page.id },
      orderBy: { order: 'desc' },
      select: { order: true },
    })
    const created = await tx.siteBlock.create({
      data: {
        pageId: page.id,
        type: input.type,
        order: (last?.order ?? -1) + 1,
        config: validated.config as Prisma.InputJsonValue,
        visible: input.visible ?? true,
      },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'site.block_created',
      targetType: 'SiteBlock',
      targetId: created.id,
      metadata: { pageId: page.id, type: created.type },
    })
    return created
  })

  return serializeBlock(block)
}

export async function updateSiteBlock(
  schoolId: string,
  actorUserId: string,
  blockId: string,
  input: UpdateSiteBlockInput,
) {
  const existing = await findBlockForSchool(schoolId, blockId)

  let nextConfig: Record<string, unknown> | undefined
  if (input.config !== undefined) {
    if (!isSiteBlockType(existing.type)) {
      throw new AppError(400, 'UNKNOWN_BLOCK_TYPE', 'Unsupported block type')
    }
    const validated = validateBlockConfig(existing.type, input.config)
    if (!validated.ok) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', validated.issues)
    }
    nextConfig = validated.config
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (input.order !== undefined && input.order !== existing.order) {
      const siblings = await tx.siteBlock.findMany({
        where: { pageId: existing.pageId },
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      })
      const withoutTarget = siblings.filter((block) => block.id !== existing.id)
      const targetIndex = Math.max(0, Math.min(input.order, withoutTarget.length))
      withoutTarget.splice(targetIndex, 0, existing)

      for (let index = 0; index < withoutTarget.length; index += 1) {
        const sibling = withoutTarget[index]!
        await tx.siteBlock.update({
          where: { id: sibling.id },
          data: { order: index },
        })
      }
      const positioned = withoutTarget[targetIndex]!
      const result = await tx.siteBlock.update({
        where: { id: existing.id },
        data: {
          order: targetIndex,
          ...(nextConfig !== undefined
            ? { config: nextConfig as Prisma.InputJsonValue }
            : {}),
          ...(input.visible !== undefined ? { visible: input.visible } : {}),
        },
      })
      return result
    }

    return tx.siteBlock.update({
      where: { id: existing.id },
      data: {
        ...(nextConfig !== undefined ? { config: nextConfig as Prisma.InputJsonValue } : {}),
        ...(input.visible !== undefined ? { visible: input.visible } : {}),
      },
    })
  })

  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'site.block_updated',
    targetType: 'SiteBlock',
    targetId: updated.id,
    metadata: {
      fields: Object.keys(input),
      pageId: existing.pageId,
    },
  })

  return serializeBlock(updated)
}

export async function deleteSiteBlock(schoolId: string, actorUserId: string, blockId: string) {
  const existing = await findBlockForSchool(schoolId, blockId)
  await prisma.$transaction(async (tx) => {
    await tx.siteBlock.delete({ where: { id: existing.id } })
    const remaining = await tx.siteBlock.findMany({
      where: { pageId: existing.pageId },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, order: true },
    })
    for (let index = 0; index < remaining.length; index += 1) {
      if (remaining[index]!.order !== index) {
        await tx.siteBlock.update({
          where: { id: remaining[index]!.id },
          data: { order: index },
        })
      }
    }
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'site.block_deleted',
      targetType: 'SiteBlock',
      targetId: existing.id,
      metadata: { pageId: existing.pageId, type: existing.type },
    })
  })
}

export async function duplicateSiteBlock(schoolId: string, actorUserId: string, blockId: string) {
  const existing = await findBlockForSchool(schoolId, blockId)

  const duplicate = await prisma.$transaction(async (tx) => {
    await tx.siteBlock.updateMany({
      where: { pageId: existing.pageId, order: { gt: existing.order } },
      data: { order: { increment: 1 } },
    })
    const created = await tx.siteBlock.create({
      data: {
        pageId: existing.pageId,
        type: existing.type,
        order: existing.order + 1,
        config: asRecord(existing.config) as Prisma.InputJsonValue,
        visible: existing.visible,
      },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'site.block_duplicated',
      targetType: 'SiteBlock',
      targetId: created.id,
      metadata: { pageId: existing.pageId, sourceBlockId: existing.id, type: existing.type },
    })
    return created
  })

  return serializeBlock(duplicate)
}

export async function reorderSiteBlocks(
  schoolId: string,
  actorUserId: string,
  pageId: string,
  input: ReorderSiteBlocksInput,
) {
  const page = await prisma.sitePage.findFirst({
    where: { id: pageId, schoolId },
    select: { id: true },
  })
  if (!page) {
    throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found')
  }

  const blocks = await prisma.siteBlock.findMany({
    where: { pageId: page.id },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  })
  const uniqueIds = new Set(input.blockIds)
  const existingIds = new Set(blocks.map((block) => block.id))
  if (
    uniqueIds.size !== input.blockIds.length ||
    input.blockIds.length !== blocks.length ||
    input.blockIds.some((id) => !existingIds.has(id))
  ) {
    throw validationError(
      'blockIds',
      'Block ids must match every block on this page exactly once',
    )
  }

  const blockById = new Map(blocks.map((block) => [block.id, block]))
  const orderedBlocks = await prisma.$transaction(async (tx) => {
    const result: SiteBlock[] = []
    for (let index = 0; index < input.blockIds.length; index += 1) {
      const block = blockById.get(input.blockIds[index]!)!
      const updated =
        block.order === index
          ? block
          : await tx.siteBlock.update({
              where: { id: block.id },
              data: { order: index },
            })
      result.push(updated)
    }
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'site.blocks_reordered',
      targetType: 'SitePage',
      targetId: page.id,
      metadata: { blockIds: input.blockIds },
    })
    return result
  })

  return { blocks: orderedBlocks.map(serializeBlock) }
}

export function normalizeHost(rawHost: string | null | undefined): string {
  if (!rawHost) return ''
  let host = rawHost.trim().toLowerCase()
  const commaIndex = host.indexOf(',')
  if (commaIndex >= 0) host = host.slice(0, commaIndex).trim()
  if (!host) return ''

  if (host.includes('://')) {
    try {
      host = new URL(host).host.toLowerCase()
    } catch {
      return ''
    }
  }

  if (host.startsWith('[')) {
    const end = host.indexOf(']')
    if (end >= 0) host = host.slice(0, end + 1)
  } else if (host.includes(':')) {
    host = host.split(':')[0]!
  }
  return host.replace(/\.+$/g, '')
}

export async function resolveSchoolByHost(
  rawHost: string | null | undefined,
): Promise<PublicSchoolRow | null> {
  const host = normalizeHost(rawHost)
  if (!host) return null

  const baseDomain = normalizeHost(env.APP_BASE_DOMAIN)
  if (!baseDomain || host === baseDomain) return null

  if (host.endsWith(`.${baseDomain}`)) {
    const prefix = host.slice(0, -(baseDomain.length + 1))
    if (!prefix || prefix.includes('.')) return null
    if (['www', 'api', 'admin', 'app'].includes(prefix)) return null
    const school = await prisma.school.findUnique({
      where: { slug: prefix },
      select: publicSchoolSelect,
    })
    return school && school.status === 'ACTIVE' ? school : null
  }

  const domain = await prisma.domain.findUnique({
    where: { hostname: host },
    include: { school: { select: publicSchoolSelect } },
  })
  if (!domain || domain.status !== 'VERIFIED' || domain.school.status !== 'ACTIVE') {
    return null
  }
  return domain.school
}

function buildPublicSchool(school: PublicSchoolRow) {
  const settings = asRecord(school.settings)
  const text = (value: unknown): string | null =>
    typeof value === 'string' && value.trim() !== '' ? value.trim() : null
  const color = (value: unknown, fallback: string): string =>
    typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : fallback

  const logoUrl = text(settings.logoUrl)
  const primaryColor = color(settings.primaryColor, DEFAULT_PRIMARY_COLOR)
  const secondaryColor = color(settings.secondaryColor, DEFAULT_SECONDARY_COLOR)

  return {
    id: school.id,
    name: school.name,
    slug: school.slug,
    theme: { logoUrl, primaryColor, secondaryColor },
    settings: {
      logoUrl,
      primaryColor,
      secondaryColor,
      contactEmail: text(settings.contactEmail),
      contactPhone: text(settings.contactPhone),
      address: text(settings.address),
      motto: text(settings.motto),
    },
    modules: resolveModules(school.modules),
  }
}

function websiteEnabled(school: PublicSchoolRow): boolean {
  return resolveModules(school.modules).website
}

async function publishedNavigation(schoolId: string) {
  const pages = await prisma.sitePage.findMany({
    where: { schoolId, status: 'PUBLISHED' },
    select: { id: true, slug: true, title: true, isHome: true },
    orderBy: { createdAt: 'asc' },
  })
  const navigation = [...pages].sort((a, b) => Number(b.isHome) - Number(a.isHome))
  const homePageSlug =
    navigation.find((page) => page.isHome)?.slug ?? navigation[0]?.slug ?? null
  return { navigation, homePageSlug }
}

export async function getPublicSchoolProfile(rawHost: string | null | undefined) {
  const school = await resolveSchoolByHost(rawHost)
  if (!school || !websiteEnabled(school)) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School site not found')
  }
  await ensureDefaultSitePages(prisma, school.id, school.name)
  const { navigation, homePageSlug } = await publishedNavigation(school.id)
  return {
    school: buildPublicSchool(school),
    navigation,
    homePageSlug,
  }
}

export async function getPublicPage(schoolSlug: string, pageSlug: string) {
  const school = await prisma.school.findUnique({
    where: { slug: schoolSlug.trim().toLowerCase() },
    select: publicSchoolSelect,
  })
  if (!school || school.status !== 'ACTIVE' || !websiteEnabled(school)) {
    throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found')
  }

  const findPage = () =>
    prisma.sitePage.findFirst({
      where: { schoolId: school.id, slug: pageSlug.trim().toLowerCase(), status: 'PUBLISHED' },
      include: {
        blocks: {
          where: { visible: true },
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
          select: { id: true, type: true, order: true, config: true },
        },
      },
    })

  let page = await findPage()
  if (!page) {
    await ensureDefaultSitePages(prisma, school.id, school.name)
    page = await findPage()
  }
  if (!page) {
    throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found')
  }

  return {
    school: buildPublicSchool(school),
    page: {
      id: page.id,
      slug: page.slug,
      title: page.title,
      isHome: page.isHome,
      seoTitle: page.seoTitle,
      seoDescription: page.seoDescription,
      updatedAt: page.updatedAt,
      blocks: page.blocks.map((block) => ({
        id: block.id,
        type: block.type,
        order: block.order,
        config: asRecord(block.config),
      })),
    },
  }
}

export async function exportSiteContent(schoolId: string, actorUserId: string) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: {
      id: true,
      name: true,
      slug: true,
      settings: true,
      modules: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  const pages = await prisma.sitePage.findMany({
    where: { schoolId },
    include: { blocks: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] } },
    orderBy: [{ isHome: 'desc' }, { createdAt: 'asc' }],
  })
  const settings = asRecord(school.settings)
  const text = (value: unknown): string | null =>
    typeof value === 'string' && value.trim() !== '' ? value.trim() : null
  const color = (value: unknown, fallback: string): string =>
    typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : fallback
  const theme = {
    logoUrl: text(settings.logoUrl),
    primaryColor: color(settings.primaryColor, DEFAULT_PRIMARY_COLOR),
    secondaryColor: color(settings.secondaryColor, DEFAULT_SECONDARY_COLOR),
  }

  const payload = {
    exportedAt: new Date().toISOString(),
    school: {
      id: school.id,
      name: school.name,
      slug: school.slug,
      settings,
      theme,
      modules: resolveModules(school.modules),
      createdAt: school.createdAt,
      updatedAt: school.updatedAt,
    },
    pages: pages.map((page) => ({
      id: page.id,
      slug: page.slug,
      title: page.title,
      status: page.status,
      isHome: page.isHome,
      seoTitle: page.seoTitle,
      seoDescription: page.seoDescription,
      createdAt: page.createdAt,
      updatedAt: page.updatedAt,
      blocks: page.blocks.map((block) => ({
        id: block.id,
        type: block.type,
        order: block.order,
        visible: block.visible,
        config: block.config,
        createdAt: block.createdAt,
        updatedAt: block.updatedAt,
      })),
    })),
  }

  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'site.exported',
    targetType: 'School',
    targetId: schoolId,
    metadata: {
      pageCount: pages.length,
      blockCount: pages.reduce((sum, page) => sum + page.blocks.length, 0),
    },
  })

  return { payload, fileName: `site-${school.slug}.json` }
}

export async function listPublicAnnouncements(schoolSlug: string, limit: number) {
  const school = await prisma.school.findUnique({
    where: { slug: schoolSlug.trim().toLowerCase() },
    select: publicSchoolSelect,
  })
  if (!school || school.status !== 'ACTIVE' || !websiteEnabled(school)) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School site not found')
  }
  if (!resolveModules(school.modules).announcements) {
    return { announcements: [] }
  }

  const announcements = await prisma.announcement.findMany({
    where: {
      schoolId: school.id,
      scope: 'SCHOOL',
      status: 'PUBLISHED',
      isPublic: true,
    },
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    take: limit,
    select: { id: true, title: true, body: true, publishedAt: true, createdAt: true },
  })

  return {
    announcements: announcements.map((announcement) => ({
      id: announcement.id,
      title: announcement.title,
      body: announcement.body,
      publishedAt: announcement.publishedAt ?? announcement.createdAt,
    })),
  }
}
