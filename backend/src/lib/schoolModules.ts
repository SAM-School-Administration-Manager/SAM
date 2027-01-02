import type { Prisma, PrismaClient, SchoolModuleKey as DbSchoolModuleKey } from '@prisma/client'
import { recordAudit } from './audit.js'
import { AppError } from './errors.js'
import { prisma } from './prisma.js'

export type Db = PrismaClient | Prisma.TransactionClient

export const PAID_MODULE_KEYS = ['sessionsFees', 'admissions', 'results', 'announcements'] as const
export type PaidModuleKey = (typeof PAID_MODULE_KEYS)[number]

export const DEFAULT_MODULES = {
  sessionsFees: false,
  results: false,
  announcements: false,
  admissions: false,
  timetable: false,
  website: true,
} as const

export type ModuleKey = keyof typeof DEFAULT_MODULES
export type SchoolModules = Record<ModuleKey, boolean>

export const MODULE_LABELS: Record<ModuleKey, string> = {
  sessionsFees: 'Sessions & School Fees',
  results: 'Results',
  announcements: 'Announcements',
  admissions: 'Admissions',
  timetable: 'Timetable',
  website: 'Website',
}

export const MODULE_PREREQUISITES: Partial<Record<PaidModuleKey, PaidModuleKey>> = {
  admissions: 'sessionsFees',
  results: 'sessionsFees',
  announcements: 'sessionsFees',
}

const DEPENDENT_MODULES: Record<string, PaidModuleKey[]> = {
  sessionsFees: ['admissions', 'results', 'announcements'],
}

export const MODULE_CATALOG: ReadonlyArray<{
  key: PaidModuleKey
  name: string
  description: string
}> = [
  {
    key: 'sessionsFees',
    name: 'Sessions & School Fees',
    description:
      'Session-scoped classes, enrollment, term fee schedules and school-owned Remita fee collection.',
  },
  {
    key: 'results',
    name: 'Results',
    description: 'Grading, term results and printable report cards.',
  },
  {
    key: 'announcements',
    name: 'Announcements',
    description: 'School notices delivered to the right audience.',
  },
  {
    key: 'admissions',
    name: 'Admissions',
    description: 'Online applications and an applicant review pipeline.',
  },
]

export const PAID_KEY_TO_DB_MODULE_KEY: Record<PaidModuleKey, DbSchoolModuleKey> = {
  results: 'RESULTS',
  sessionsFees: 'SESSIONS_FEES',
  announcements: 'ANNOUNCEMENTS',
  admissions: 'ADMISSIONS',
}

export const DB_MODULE_KEY_TO_PAID_KEY: Record<DbSchoolModuleKey, PaidModuleKey> = {
  RESULTS: 'results',
  SESSIONS_FEES: 'sessionsFees',
  ANNOUNCEMENTS: 'announcements',
  ADMISSIONS: 'admissions',
}

export const MODULE_ACTIVATION_PENDING_NOTE =
  'Paid module activation is paused until final module prices and academic period dates are configured.'

export type SchoolModuleStatus = 'ACTIVE' | 'INACTIVE' | 'EXPIRED'

export type SchoolModuleAccess = {
  key: PaidModuleKey
  name: string
  description: string
  enabled: boolean
  status: SchoolModuleStatus
  source: 'PAID' | 'COMP' | null
  startsAt: string | null
  endsAt: string | null
  revokedAt: string | null
  note: string | null
  requires: PaidModuleKey | null
}

export type SchoolModulesOverview = {
  core: {
    key: 'website'
    name: string
    description: string
    enabled: true
  }
  modules: SchoolModuleAccess[]
  activation: {
    available: false
    note: string
  }
}

type EntitlementRow = {
  moduleKey: DbSchoolModuleKey
  startsAt: Date
  endsAt: Date | null
  revokedAt: Date | null
}

const entitlementSelect = {
  schoolId: true,
  moduleKey: true,
  startsAt: true,
  endsAt: true,
  revokedAt: true,
} as const

function isEntitlementActive(row: EntitlementRow, now: Date): boolean {
  return (
    row.revokedAt === null &&
    row.startsAt.getTime() <= now.getTime() &&
    (row.endsAt === null || row.endsAt.getTime() > now.getTime())
  )
}

export function deriveModules(rows: EntitlementRow[], now: Date = new Date()): SchoolModules {
  const resolved = { ...DEFAULT_MODULES } as SchoolModules
  for (const row of rows) {
    if (!isEntitlementActive(row, now)) continue
    const key = DB_MODULE_KEY_TO_PAID_KEY[row.moduleKey]
    if (key) resolved[key] = true
  }
  for (const key of PAID_MODULE_KEYS) {
    const prerequisite = MODULE_PREREQUISITES[key]
    if (prerequisite && !resolved[prerequisite]) {
      resolved[key] = false
    }
  }
  return resolved
}

export async function getEffectiveModules(
  schoolId: string,
  db: Db = prisma,
  now: Date = new Date(),
): Promise<SchoolModules> {
  const rows = await db.schoolModule.findMany({
    where: { schoolId },
    select: { moduleKey: true, startsAt: true, endsAt: true, revokedAt: true },
  })
  return deriveModules(rows, now)
}

export async function getEffectiveModulesForSchools(
  schoolIds: string[],
  db: Db = prisma,
  now: Date = new Date(),
): Promise<Map<string, SchoolModules>> {
  const result = new Map<string, SchoolModules>()
  for (const id of schoolIds) {
    result.set(id, { ...DEFAULT_MODULES })
  }
  if (schoolIds.length === 0) return result

  const rows = await db.schoolModule.findMany({
    where: { schoolId: { in: schoolIds } },
    select: entitlementSelect,
  })
  const grouped = new Map<string, EntitlementRow[]>()
  for (const row of rows) {
    const list = grouped.get(row.schoolId) ?? []
    list.push(row)
    grouped.set(row.schoolId, list)
  }
  for (const id of schoolIds) {
    result.set(id, deriveModules(grouped.get(id) ?? [], now))
  }
  return result
}

export async function getSchoolModulesOverview(
  schoolId: string,
  db: Db = prisma,
  now: Date = new Date(),
): Promise<SchoolModulesOverview> {
  const rows = await db.schoolModule.findMany({
    where: { schoolId },
    select: {
      moduleKey: true,
      source: true,
      startsAt: true,
      endsAt: true,
      revokedAt: true,
      note: true,
    },
  })
  const rowByKey = new Map(rows.map((row) => [row.moduleKey, row]))
  const effective = deriveModules(rows, now)

  return {
    core: {
      key: 'website',
      name: 'Website',
      description: 'A public school website with a builder and custom domains.',
      enabled: true,
    },
    modules: MODULE_CATALOG.map((definition) => {
      const row = rowByKey.get(PAID_KEY_TO_DB_MODULE_KEY[definition.key])
      const active = row ? isEntitlementActive(row, now) : false
      const status: SchoolModuleStatus = active
        ? effective[definition.key]
          ? 'ACTIVE'
          : 'INACTIVE'
        : row && !row.revokedAt && row.endsAt && row.endsAt.getTime() <= now.getTime()
          ? 'EXPIRED'
          : 'INACTIVE'
      return {
        ...definition,
        enabled: effective[definition.key],
        status,
        source: row?.source ?? null,
        startsAt: row?.startsAt.toISOString() ?? null,
        endsAt: row?.endsAt?.toISOString() ?? null,
        revokedAt: row?.revokedAt?.toISOString() ?? null,
        note: row?.note ?? null,
        requires: MODULE_PREREQUISITES[definition.key] ?? null,
      }
    }),
    activation: {
      available: false,
      note: MODULE_ACTIVATION_PENDING_NOTE,
    },
  }
}

export type GrantSchoolModuleInput = {
  moduleKey: PaidModuleKey
  endsAt: string
  reason?: string
}

export async function grantSchoolModule(
  schoolId: string,
  actorUserId: string,
  input: GrantSchoolModuleInput,
): Promise<SchoolModulesOverview> {
  const endsAt = new Date(input.endsAt)
  if (Number.isNaN(endsAt.getTime()) || endsAt.getTime() <= Date.now()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { path: 'endsAt', message: 'End date must be in the future' },
    ])
  }
  const moduleKey = PAID_KEY_TO_DB_MODULE_KEY[input.moduleKey]
  const note = input.reason?.trim() || null
  const now = new Date()

  await prisma.$transaction(async (tx) => {
    const school = await tx.school.findUnique({
      where: { id: schoolId },
      select: { id: true },
    })
    if (!school) {
      throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
    }

    const prerequisite = MODULE_PREREQUISITES[input.moduleKey]
    if (prerequisite) {
      const prerequisiteRow = await tx.schoolModule.findUnique({
        where: {
          schoolId_moduleKey: {
            schoolId,
            moduleKey: PAID_KEY_TO_DB_MODULE_KEY[prerequisite],
          },
        },
        select: entitlementSelect,
      })
      if (!prerequisiteRow || !isEntitlementActive(prerequisiteRow, now)) {
        throw new AppError(
          409,
          'MODULE_PREREQUISITE_REQUIRED',
          `${MODULE_LABELS[input.moduleKey]} requires ${MODULE_LABELS[prerequisite]} to be active first`,
          { prerequisite },
        )
      }
    }

    const existing = await tx.schoolModule.findUnique({
      where: { schoolId_moduleKey: { schoolId, moduleKey } },
    })
    const saved = await tx.schoolModule.upsert({
      where: { schoolId_moduleKey: { schoolId, moduleKey } },
      create: {
        schoolId,
        moduleKey,
        source: 'COMP',
        startsAt: now,
        endsAt,
        revokedAt: null,
        grantedByUserId: actorUserId,
        note,
      },
      update: {
        source: 'COMP',
        startsAt: now,
        endsAt,
        revokedAt: null,
        grantedByUserId: actorUserId,
        note,
      },
    })

    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'platform.module_granted',
      targetType: 'SchoolModule',
      targetId: saved.id,
      metadata: {
        moduleKey: input.moduleKey,
        source: 'COMP',
        startsAt: now.toISOString(),
        endsAt: endsAt.toISOString(),
        reason: note,
        previous: existing
          ? {
              source: existing.source,
              startsAt: existing.startsAt,
              endsAt: existing.endsAt,
              revokedAt: existing.revokedAt,
            }
          : null,
      },
    })
  })

  return getSchoolModulesOverview(schoolId)
}

export type RevokeSchoolModuleInput = {
  reason?: string
}

export async function revokeSchoolModule(
  schoolId: string,
  actorUserId: string,
  moduleKeyInput: PaidModuleKey,
  input: RevokeSchoolModuleInput,
): Promise<SchoolModulesOverview> {
  const moduleKey = PAID_KEY_TO_DB_MODULE_KEY[moduleKeyInput]
  const now = new Date()

  await prisma.$transaction(async (tx) => {
    const school = await tx.school.findUnique({
      where: { id: schoolId },
      select: { id: true },
    })
    if (!school) {
      throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
    }

    const existing = await tx.schoolModule.findUnique({
      where: { schoolId_moduleKey: { schoolId, moduleKey } },
    })
    if (!existing || !isEntitlementActive(existing, now)) {
      throw new AppError(409, 'MODULE_NOT_ACTIVE', 'Module is not active for this school')
    }

    const dependents = DEPENDENT_MODULES[moduleKeyInput] ?? []
    if (dependents.length > 0) {
      const dependentRows = await tx.schoolModule.findMany({
        where: {
          schoolId,
          moduleKey: { in: dependents.map((key) => PAID_KEY_TO_DB_MODULE_KEY[key]) },
        },
        select: { moduleKey: true, startsAt: true, endsAt: true, revokedAt: true },
      })
      const activeDependents = dependentRows
        .filter((row) => isEntitlementActive(row, now))
        .map((row) => DB_MODULE_KEY_TO_PAID_KEY[row.moduleKey])
      if (activeDependents.length > 0) {
        throw new AppError(
          409,
          'MODULE_REQUIRED_BY_DEPENDENTS',
          `${MODULE_LABELS[moduleKeyInput]} cannot be revoked while dependent modules are active`,
          { dependents: activeDependents },
        )
      }
    }

    const revoked = await tx.schoolModule.update({
      where: { id: existing.id },
      data: { revokedAt: now },
    })

    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'platform.module_revoked',
      targetType: 'SchoolModule',
      targetId: revoked.id,
      metadata: {
        moduleKey: moduleKeyInput,
        source: existing.source,
        startsAt: existing.startsAt.toISOString(),
        endsAt: existing.endsAt?.toISOString() ?? null,
        reason: input.reason?.trim() || null,
      },
    })
  })

  return getSchoolModulesOverview(schoolId)
}
