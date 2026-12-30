import type { ModuleKey } from '../../lib/schoolModules.js'

/**
 * PLACEHOLDER MODULE PRICING — the owner will provide final per-module prices,
 * billing rules and any free/core module mapping. These values exist only so
 * the pay-per-module pricing UI and API can be built and tested end to end.
 * Do not treat them as commercial pricing.
 */
export const PLACEHOLDER_PRICING_NOTE =
  'Module prices shown are placeholders awaiting final per-module pricing configuration.'

export type ModulePricingPublic = {
  key: ModuleKey
  name: string
  description: string
  highlights: string[]
  /** PLACEHOLDER PRICING (whole NGN per term). */
  pricePerTerm: number
  /** PLACEHOLDER PRICING (whole NGN per year). */
  pricePerYear: number
  isPlaceholder: true
  sortOrder: number
}

const MODULE_PRICING_PLACEHOLDERS: readonly ModulePricingPublic[] = [
  {
    key: 'results',
    name: 'Results',
    description: 'Grading, term results and printable report cards.',
    highlights: ['Grading schemes and score entry', 'Results publishing and fee gating', 'Report card exports'],
    pricePerTerm: 25_000,
    pricePerYear: 250_000,
    isPlaceholder: true,
    sortOrder: 1,
  },
  {
    key: 'fees',
    name: 'Fees',
    description: 'Fee schedules, student invoices and online collection.',
    highlights: ['Fee items and class billing', 'Paystack collection and receipts', 'Payment reconciliation'],
    pricePerTerm: 30_000,
    pricePerYear: 300_000,
    isPlaceholder: true,
    sortOrder: 2,
  },
  {
    key: 'announcements',
    name: 'Announcements',
    description: 'School notices delivered to the right audience.',
    highlights: ['Staff, student and guardian notices', 'Email, SMS and WhatsApp delivery', 'Public news feed'],
    pricePerTerm: 15_000,
    pricePerYear: 150_000,
    isPlaceholder: true,
    sortOrder: 3,
  },
  {
    key: 'admissions',
    name: 'Admissions',
    description: 'Online applications and an applicant review pipeline.',
    highlights: ['Public application forms', 'Review and decision pipeline', 'Convert accepted applicants to students'],
    pricePerTerm: 20_000,
    pricePerYear: 200_000,
    isPlaceholder: true,
    sortOrder: 4,
  },
  {
    key: 'timetable',
    name: 'Timetable',
    description: 'Class periods, subject slots and teacher schedules.',
    highlights: ['Configurable period structure', 'Class and teacher timetables', 'Conflict checks'],
    pricePerTerm: 15_000,
    pricePerYear: 150_000,
    isPlaceholder: true,
    sortOrder: 5,
  },
  {
    key: 'website',
    name: 'Website',
    description: 'A public school website with a builder and custom domains.',
    highlights: ['Page builder and publishing', 'School subdomain and custom domain', 'Public site settings'],
    pricePerTerm: 20_000,
    pricePerYear: 200_000,
    isPlaceholder: true,
    sortOrder: 6,
  },
]

export function listModulePricing(): ModulePricingPublic[] {
  return MODULE_PRICING_PLACEHOLDERS.map((module) => ({
    ...module,
    highlights: [...module.highlights],
  })).sort((a, b) => a.sortOrder - b.sortOrder)
}
