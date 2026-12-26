import { describe, expect, it } from 'vitest'
import {
  buildSuggestedSlug,
  currentSchoolSlug,
  isValidSlug,
  normalizeSlug,
  sanitizeSlugInput,
  schoolHostname,
} from './slug'

describe('slug helpers', () => {
  it('normalizes names like the API', () => {
    expect(normalizeSlug("  École & St. Mary’s  ")).toBe('ecole-st-mary-s')
    expect(normalizeSlug('Bright Stars Academy')).toBe('bright-stars-academy')
    expect(normalizeSlug('  --Hello   World--  ')).toBe('hello-world')
  })

  it('validates the school slug format', () => {
    expect(isValidSlug('oakridge')).toBe(true)
    expect(isValidSlug('oak-ridge-2')).toBe(true)
    expect(isValidSlug('ab')).toBe(false)
    expect(isValidSlug('-oakridge')).toBe(false)
    expect(isValidSlug('oakridge-')).toBe(false)
    expect(isValidSlug('oak ridge')).toBe(false)
    expect(isValidSlug('a'.repeat(41))).toBe(false)
  })

  it('suggests safe slugs from short or empty names', () => {
    expect(buildSuggestedSlug('A1')).toBe('a1-school')
    expect(buildSuggestedSlug('A')).toBe('a-school')
    expect(buildSuggestedSlug('')).toBe('')
    expect(buildSuggestedSlug('  Bright Stars Academy ')).toBe('bright-stars-academy')
  })

  it('sanitizes slug input while allowing a trailing hyphen', () => {
    expect(sanitizeSlugInput('Oak Ridge')).toBe('oak-ridge')
    expect(sanitizeSlugInput('Oak ')).toBe('oak-')
    expect(sanitizeSlugInput('--Oak  Ridge--')).toBe('oak-ridge--'.replace('--', '-'))
    expect(sanitizeSlugInput('  My School! ')).toBe('my-school-')
  })

  it('builds school hostnames', () => {
    expect(schoolHostname('oakridge')).toBe('oakridge.localhost')
  })

  it('detects the school slug from a school subdomain', () => {
    expect(currentSchoolSlug('oakridge.localhost')).toBe('oakridge')
    expect(currentSchoolSlug('Oakridge.LOCALHOST')).toBe('oakridge')
    expect(currentSchoolSlug('localhost')).toBeNull()
    expect(currentSchoolSlug('www.localhost')).toBeNull()
    expect(currentSchoolSlug('admin.localhost')).toBeNull()
    expect(currentSchoolSlug('app.localhost')).toBeNull()
    expect(currentSchoolSlug('example.com')).toBeNull()
  })
})
