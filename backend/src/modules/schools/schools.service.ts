import type { Prisma } from '@prisma/client'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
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

export async function getSchool(schoolId: string) {
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: schoolSelect })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  return school
}

export async function updateSchool(schoolId: string, actorUserId: string, input: UpdateSchoolInput) {
  const current = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { settings: true },
  })
  if (!current) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }

  const currentSettings =
    typeof current.settings === 'object' && current.settings !== null && !Array.isArray(current.settings)
      ? (current.settings as Record<string, unknown>)
      : {}

  const settingsUpdates = input.settings
    ? Object.fromEntries(
        Object.entries(input.settings).filter(([, value]) => value !== undefined),
      )
    : undefined
  const nextSettings =
    settingsUpdates && Object.keys(settingsUpdates).length > 0
      ? { ...currentSettings, ...settingsUpdates }
      : undefined

  const changedFields: string[] = []
  if (input.name !== undefined) changedFields.push('name')
  if (settingsUpdates) {
    for (const key of Object.keys(settingsUpdates)) {
      changedFields.push(`settings.${key}`)
    }
  }

  return prisma.$transaction(async (tx) => {
    const school = await tx.school.update({
      where: { id: schoolId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(nextSettings !== undefined ? { settings: nextSettings as Prisma.InputJsonValue } : {}),
      },
      select: schoolSelect,
    })

    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'school.updated',
      targetType: 'School',
      targetId: schoolId,
      metadata: { fields: changedFields },
    })

    return school
  })
}

export async function getSlugAvailability(slug: string): Promise<SlugAvailability> {
  return checkSlugAvailability(prisma, slug)
}
