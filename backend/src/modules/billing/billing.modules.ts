import type { PaidModuleKey } from '../../lib/schoolModules.js'

/**
 * PLACEHOLDER MODULE PRICING — the owner will provide final per-module prices,
 * billing rules and any free/core module mapping. These values exist only so
 * the pay-per-module pricing UI and API can be built and tested end to end.
 * Do not treat them as commercial pricing.
 */
export const PLACEHOLDER_PRICING_NOTE =
  'Module prices shown are placeholders awaiting final per-module pricing configuration.'

export type ModulePricingPublic = {
  key: PaidModuleKey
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
    key: 'sessionsFees',
    name: 'Sessions & School Fees',
    description: 'Session-scoped enrollment, term fee schedules and school-owned Remita fee collection.',
    highlights: ['Session terms, classes and enrollment', 'Per-term fee schedules with publish lock', 'Remita RRR collection and receipts'],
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
]

export function listModulePricing(): ModulePricingPublic[] {
  return MODULE_PRICING_PLACEHOLDERS.map((module) => ({
    ...module,
    highlights: [...module.highlights],
  })).sort((a, b) => a.sortOrder - b.sortOrder)
}
