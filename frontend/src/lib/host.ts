import { currentSchoolSlug, rootDomain, schoolHostname } from './slug'

function stripPort(value: string): string {
  const trimmed = value.trim().toLowerCase()
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']')
    return end >= 0 ? trimmed.slice(0, end + 1) : trimmed
  }
  return trimmed.split(':')[0] ?? ''
}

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
  const port = typeof window !== 'undefined' && window.location.port ? `:${window.location.port}` : ''
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${protocol}//${schoolHostname(slug)}${port}${normalized}`
}

export function publicSiteHref(path = '/', slug?: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  if (slug && !isTenantHost()) return publicSiteUrl(slug, normalized)
  return normalized
}

export function isRootHost(hostnameOverride?: string): boolean {
  const hostname = stripPort(currentHostname(hostnameOverride))
  return hostname === rootDomain().toLowerCase() || hostname === `www.${rootDomain().toLowerCase()}`
}

/**
 * Returns true for custom-domain hosts (e.g. www.school.edu.ng or local *.test domains),
 * excluding the marketing root, platform subdomains (*.localhost / *.<root>) and bare IPs.
 */
export function isCustomDomainHost(hostnameOverride?: string): boolean {
  const hostname = stripPort(currentHostname(hostnameOverride))
  if (!hostname) return false
  if (currentSchoolSlug(hostname) !== null) return false

  const root = rootDomain().toLowerCase()
  if (hostname === root || hostname === `www.${root}`) return false
  if (hostname.endsWith(`.${root}`)) return false
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return false
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname) || hostname.startsWith('[')) return false
  return true
}
