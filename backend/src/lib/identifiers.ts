export function normalizeAdmissionNo(input: string): string {
  return input.trim().toUpperCase()
}

export function normalizeClassLabel(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}
