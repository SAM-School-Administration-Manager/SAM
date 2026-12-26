export const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/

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

/** Keeps user typing fluid: allows a trailing hyphen until submit validation runs. */
export function sanitizeSlugInput(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
}

export function buildSuggestedSlug(input: string): string {
  let slug = normalizeSlug(input).slice(0, 40).replace(/-+$/g, '')
  if (slug.length < 3) {
    slug = slug.length > 0 ? `${slug}-school` : ''
  }
  return slug
}

export function rootDomain(): string {
  return import.meta.env.VITE_ROOT_DOMAIN || 'localhost'
}

export function schoolHostname(slug: string): string {
  return `${slug}.${rootDomain()}`
}

/** Returns the school slug when the app is loaded on a school subdomain. */
export function currentSchoolSlug(hostnameOverride?: string): string | null {
  if (hostnameOverride === undefined && typeof window === 'undefined') return null
  const hostname = (hostnameOverride ?? window.location.hostname).toLowerCase()
  const root = rootDomain().toLowerCase()
  if (!hostname || hostname === root) return null
  if (!hostname.endsWith(`.${root}`)) return null
  const prefix = hostname.slice(0, -(root.length + 1))
  const label = prefix.split('.')[0]
  if (!label || label === 'www' || label === 'admin' || label === 'app') return null
  return label
}
