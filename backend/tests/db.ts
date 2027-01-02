import { PrismaClient, type SchoolModuleKey } from '@prisma/client'

export const testPrisma = new PrismaClient()

export type PaidTestModule = 'results' | 'sessionsFees' | 'announcements' | 'admissions'

const PAID_TEST_MODULE_KEYS: Record<PaidTestModule, SchoolModuleKey> = {
  results: 'RESULTS',
  sessionsFees: 'SESSIONS_FEES',
  announcements: 'ANNOUNCEMENTS',
  admissions: 'ADMISSIONS',
}

export const ALL_PAID_TEST_MODULES: PaidTestModule[] = [
  'results',
  'sessionsFees',
  'announcements',
  'admissions',
]

export async function grantTestModules(
  schoolId: string,
  modules: PaidTestModule | PaidTestModule[] = ALL_PAID_TEST_MODULES,
  options: {
    source?: 'PAID' | 'COMP'
    startsAt?: Date
    endsAt?: Date | null
    revokedAt?: Date | null
    grantedByUserId?: string | null
    note?: string | null
  } = {},
) {
  const keys = Array.isArray(modules) ? modules : [modules]
  const now = new Date()
  for (const key of keys) {
    const moduleKey = PAID_TEST_MODULE_KEYS[key]
    await testPrisma.schoolModule.upsert({
      where: { schoolId_moduleKey: { schoolId, moduleKey } },
      create: {
        schoolId,
        moduleKey,
        source: options.source ?? 'COMP',
        startsAt: options.startsAt ?? now,
        endsAt: options.endsAt ?? null,
        revokedAt: options.revokedAt ?? null,
        grantedByUserId: options.grantedByUserId ?? null,
        note: options.note ?? null,
      },
      update: {
        source: options.source ?? 'COMP',
        startsAt: options.startsAt ?? now,
        endsAt: options.endsAt ?? null,
        revokedAt: options.revokedAt ?? null,
        grantedByUserId: options.grantedByUserId ?? null,
        note: options.note ?? null,
      },
    })
  }
}
