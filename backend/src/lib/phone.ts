export function normalizePhone(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const compact = trimmed.replace(/[\s\-().]/g, '')
  if (/^0[789][01]\d{8}$/.test(compact)) {
    return `+234${compact.slice(1)}`
  }
  if (/^[789][01]\d{8}$/.test(compact)) {
    return `+234${compact}`
  }
  if (/^234[789][01]\d{8}$/.test(compact)) {
    return `+${compact}`
  }
  if (/^\+[1-9]\d{7,14}$/.test(compact)) {
    return compact
  }
  return null
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}
