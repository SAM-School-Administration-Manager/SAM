import { currentSchoolSlug, rootDomain, schoolHostname } from './slug'

export function currentHostname(hostnameOverride?: string): string {
  if (hostnameOverride !== undefined) return hostnameOverride.toLowerCase()
  if (typeof window === 'undefined') return ''
  return window.location.hostname.toLowerCase()
}

export function currentHost(hostOverride?: string): string {
  if (hostOverride !== undefined) return hostOverride.toLowerCase()
  if (typeof window === 'undefined') return ''
  const hostname = currentHostname()
  const port = window.location.port ? `:${window.location.port}` : ''
  return `${hostname}${port}`
}

/** Dev subdomains like `demo.localhost` are tenant hosts. */
export function isTenantHost(hostnameOverride?: string): boolean {
  return currentSchoolSlug(hostnameOverride) !== null
}

export function tenantSchoolSlug(hostnameOverride?: string): string | null {
  return currentSchoolSlug(hostnameOverride)
}

export function publicSiteUrl(slug: string, path = '/'): string {
  const protocol =
    typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'https:' : 'http:'
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${protocol}//${schoolHostname(slug)}${normalized}`
}

export function publicSiteHref(path = '/', slug?: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  if (slug && !isTenantHost()) return publicSiteUrl(slug, normalized)
  return normalized
}

export function isRootHost(hostnameOverride?: string): boolean {
  const hostname = currentHostname(hostnameOverride)
  return hostname === rootDomain().toLowerCase() || hostname === `www.${rootDomain().toLowerCase()}`
}
