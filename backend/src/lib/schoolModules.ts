import type { Prisma } from '@prisma/client'

export const DEFAULT_MODULES = {
  results: true,
  fees: true,
  announcements: true,
  admissions: true,
  timetable: true,
  website: true,
} as const

export type ModuleKey = keyof typeof DEFAULT_MODULES
export type SchoolModules = Record<ModuleKey, boolean>

export function resolveModules(value: Prisma.JsonValue | null | undefined): SchoolModules {
  const stored =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const resolved = { ...DEFAULT_MODULES } as SchoolModules
  for (const key of Object.keys(DEFAULT_MODULES) as ModuleKey[]) {
    if (typeof stored[key] === 'boolean') {
      resolved[key] = stored[key] as boolean
    }
  }
  return resolved
}
