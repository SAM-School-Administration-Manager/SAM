import type { Prisma } from '@prisma/client'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { resolveModules } from '../../lib/schoolModules.js'
import { checkSlugAvailability, type SlugAvailability } from '../../lib/slug.js'
import type { UpdateSchoolInput } from './schools.schemas.js'

const schoolSelect = {
  id: true,
  name: true,
  slug: true,
  status: true,
  settings: true,
  modules: true,
  createdAt: true,
  updatedAt: true,
} as const

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function withResolvedModules<T extends { modules: Prisma.JsonValue }>(school: T) {
  return { ...school, modules: resolveModules(school.modules) }
}

export async function getSchool(schoolId: string) {
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: schoolSelect })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  return withResolvedModules(school)
}

export async function updateSchool(schoolId: string, actorUserId: string, input: UpdateSchoolInput) {
  const current = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { settings: true, modules: true },
  })
  if (!current) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }

  const settingsUpdates = input.settings
    ? Object.fromEntries(
        Object.entries(input.settings).filter(([, value]) => value !== undefined),
      )
    : undefined
  const nextSettings =
    settingsUpdates && Object.keys(settingsUpdates).length > 0
      ? { ...asRecord(current.settings), ...settingsUpdates }
      : undefined

  const moduleUpdates = input.modules
    ? Object.fromEntries(Object.entries(input.modules).filter(([, value]) => value !== undefined))
    : undefined
  const nextModules =
    moduleUpdates && Object.keys(moduleUpdates).length > 0
      ? { ...resolveModules(current.modules), ...moduleUpdates }
      : undefined

  const changedFields: string[] = []
  if (input.name !== undefined) changedFields.push('name')
  if (settingsUpdates) {
    for (const key of Object.keys(settingsUpdates)) {
      changedFields.push(`settings.${key}`)
    }
  }
  if (moduleUpdates) {
    for (const key of Object.keys(moduleUpdates)) {
      changedFields.push(`modules.${key}`)
    }
  }

  return prisma.$transaction(async (tx) => {
    const school = await tx.school.update({
      where: { id: schoolId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(nextSettings !== undefined ? { settings: nextSettings as Prisma.InputJsonValue } : {}),
        ...(nextModules !== undefined ? { modules: nextModules as Prisma.InputJsonValue } : {}),
      },
      select: schoolSelect,
    })

    if (input.settings?.mgtEmails !== undefined) {
      await tx.schoolNotificationSetting.upsert({
        where: { schoolId },
        create: { schoolId, mgtEmails: input.settings.mgtEmails },
        update: { mgtEmails: input.settings.mgtEmails },
      })
    }

    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'school.updated',
      targetType: 'School',
      targetId: schoolId,
      metadata: { fields: changedFields },
    })

    return withResolvedModules(school)
  })
}

export async function getSlugAvailability(slug: string): Promise<SlugAvailability> {
  return checkSlugAvailability(prisma, slug)
}
