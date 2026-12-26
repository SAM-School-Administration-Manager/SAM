export const PASSWORD_RECIPE_FIELDS = [
  'admissionNo',
  'fullName',
  'phone',
  'dateOfBirth',
  'gender',
  'guardianName',
  'guardianPhone',
] as const

export type PasswordRecipeField = (typeof PASSWORD_RECIPE_FIELDS)[number]

export const PASSWORD_RECIPE_FIELD_LABELS: Record<PasswordRecipeField, string> = {
  admissionNo: 'Admission number',
  fullName: 'Full name',
  phone: 'Phone number',
  dateOfBirth: 'Date of birth',
  gender: 'Gender',
  guardianName: 'Guardian name',
  guardianPhone: 'Guardian phone',
}

export type PasswordRecipeSource = {
  admissionNo: string
  fullName: string
  phone?: string | null
  dateOfBirth?: Date | string | null
  gender?: string | null
  guardianName?: string | null
  guardianPhone?: string | null
}

function compactName(value: string): string {
  return value.trim().replace(/\s+/g, '')
}

function digitsOnly(value: string): string {
  return value.replace(/\D+/g, '')
}

function datePart(value: Date | string | null | undefined): string {
  if (!value) return ''
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}${month}${day}`
}

export function buildInitialPassword(
  source: PasswordRecipeSource,
  fields: PasswordRecipeField[],
): string {
  return fields
    .map((field) => {
      switch (field) {
        case 'admissionNo':
          return source.admissionNo.trim()
        case 'fullName':
          return compactName(source.fullName)
        case 'phone':
          return source.phone ? digitsOnly(source.phone) : ''
        case 'dateOfBirth':
          return datePart(source.dateOfBirth)
        case 'gender':
          return source.gender ? compactName(source.gender) : ''
        case 'guardianName':
          return source.guardianName ? compactName(source.guardianName) : ''
        case 'guardianPhone':
          return source.guardianPhone ? digitsOnly(source.guardianPhone) : ''
      }
    })
    .join('')
}

export const MIN_INITIAL_PASSWORD_LENGTH = 8
export const MAX_INITIAL_PASSWORD_LENGTH = 128
