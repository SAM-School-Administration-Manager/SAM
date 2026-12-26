/**
 * Normalizes Nigerian and international phone numbers to E.164-ish `+...` form.
 * Returns null when the value is not a recognizable phone number.
 */
export function normalizePhone(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null

  let compact = raw.replace(/[\s\-().]/g, '')
  if (compact.startsWith('00')) {
    compact = `+${compact.slice(2)}`
  }

  // Nigerian local format: 08012345678
  if (/^0\d{10}$/.test(compact)) {
    return `+234${compact.slice(1)}`
  }
  // Nigerian format without plus: 2348012345678
  if (/^234\d{10}$/.test(compact)) {
    return `+${compact}`
  }
  // International format with plus.
  if (/^\+[1-9]\d{7,14}$/.test(compact)) {
    return compact
  }

  return null
}

export function looksLikeEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim())
}
