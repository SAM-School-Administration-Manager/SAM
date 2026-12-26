import { Prisma, type PrismaClient } from '@prisma/client'
import { recordAudit } from './audit.js'
import { prisma } from './prisma.js'
import { DEFAULT_MODULES, resolveModules, type SchoolModules } from './schoolModules.js'

export const MODULE_DEFAULTS_KEY = 'module_defaults'

type Db = PrismaClient | Prisma.TransactionClient

export async function getModuleDefaults(db: Db = prisma): Promise<SchoolModules> {
  const setting = await db.platformSetting.findUnique({
    where: { key: MODULE_DEFAULTS_KEY },
  })
  if (!setting) return { ...DEFAULT_MODULES }
  return resolveModules(setting.value)
}

export function cleanModuleUpdates(input: Partial<SchoolModules>): Partial<SchoolModules> {
  const updates: Partial<SchoolModules> = {}
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === 'boolean') {
      updates[key as keyof SchoolModules] = value
    }
  }
  return updates
}

export async function updateModuleDefaults(
  actorUserId: string,
  input: Partial<SchoolModules>,
): Promise<SchoolModules> {
  return prisma.$transaction(async (tx) => {
    const current = await getModuleDefaults(tx)
    const next = { ...current, ...cleanModuleUpdates(input) }
    await tx.platformSetting.upsert({
      where: { key: MODULE_DEFAULTS_KEY },
      create: { key: MODULE_DEFAULTS_KEY, value: next as Prisma.InputJsonValue },
      update: { value: next as Prisma.InputJsonValue },
    })
    await recordAudit(tx, {
      actorUserId,
      action: 'platform.module_defaults_updated',
      targetType: 'PlatformSetting',
      targetId: MODULE_DEFAULTS_KEY,
      metadata: { previous: current, defaults: next },
    })
    return next
  })
}
