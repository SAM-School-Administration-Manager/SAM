import type { Prisma } from '@prisma/client'

type Db = Prisma.TransactionClient

export const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/

const RESERVED_SLUGS = new Set([
  'www',
  'api',
  'app',
  'admin',
  'platform',
  'signup',
  'login',
  'logout',
  'mail',
  'email',
  'smtp',
  'docs',
  'help',
  'support',
  'status',
  'blog',
  'pricing',
  'assets',
  'static',
  'cdn',
  'dashboard',
  'auth',
  'account',
  'portal',
  'billing',
  'system',
  'root',
])

export function normalizeSlug(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function isValidSlug(slug: string): boolean {
  return SLUG_REGEX.test(slug)
}

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug)
}

export type SlugAvailability =
  | { slug: string; available: true }
  | { slug: string; available: false; reason: 'invalid' | 'reserved' | 'taken' }

export async function checkSlugAvailability(db: Db, slug: string): Promise<SlugAvailability> {
  if (!isValidSlug(slug)) {
    return { slug, available: false, reason: 'invalid' }
  }
  if (isReservedSlug(slug)) {
    return { slug, available: false, reason: 'reserved' }
  }
  const existing = await db.school.findUnique({ where: { slug }, select: { id: true } })
  if (existing) {
    return { slug, available: false, reason: 'taken' }
  }
  return { slug, available: true }
}

export async function generateAvailableSlug(db: Db, raw: string): Promise<string> {
  let base = normalizeSlug(raw).slice(0, 36).replace(/-+$/g, '')
  if (base.length < 3) {
    base = base.length > 0 ? `${base}-school` : 'school'
  }
  if (isReservedSlug(base)) {
    base = `${base}-school`
  }

  for (let suffix = 1; suffix <= 50; suffix += 1) {
    const candidate = suffix === 1 ? base : `${base}-${suffix}`
    const check = await checkSlugAvailability(db, candidate)
    if (check.available) {
      return candidate
    }
  }

  throw new Error('Unable to generate an available school slug')
}
