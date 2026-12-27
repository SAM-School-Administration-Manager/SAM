import { afterEach, describe, expect, it, vi } from 'vitest'
import { isCustomDomainHost, publicSiteUrl } from './host'

describe('host helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps the current browser port in public site preview URLs for local dev', () => {
    vi.stubGlobal('window', { location: { protocol: 'http:', port: '5173' } })
    expect(publicSiteUrl('demo')).toBe('http://demo.localhost:5173/')
    expect(publicSiteUrl('demo', '/about')).toBe('http://demo.localhost:5173/about')
  })

  it('omits the port in production preview URLs', () => {
    vi.stubGlobal('window', { location: { protocol: 'https:', port: '' } })
    expect(publicSiteUrl('demo', '/admissions')).toBe('https://demo.localhost/admissions')
  })

  it('recognizes custom domains and excludes platform, localhost and IP hosts', () => {
    expect(isCustomDomainHost('www.example.edu.ng')).toBe(true)
    expect(isCustomDomainHost('school.test')).toBe(true)
    expect(isCustomDomainHost('School.Test:5173')).toBe(true)

    expect(isCustomDomainHost('localhost')).toBe(false)
    expect(isCustomDomainHost('demo.localhost')).toBe(false)
    expect(isCustomDomainHost('www.localhost')).toBe(false)
    expect(isCustomDomainHost('api.localhost')).toBe(false)
    expect(isCustomDomainHost('127.0.0.1')).toBe(false)
    expect(isCustomDomainHost('[::1]')).toBe(false)
    expect(isCustomDomainHost('')).toBe(false)
  })
})
