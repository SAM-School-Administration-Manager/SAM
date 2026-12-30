import type { MembershipRole } from '@prisma/client'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { DAYS_OF_WEEK, type ReplacePeriodsInput, type ReplaceSlotsInput } from './timetable.schemas.js'

export type TimetableActor = {
  userId: string
  role: MembershipRole
}

export type TeacherConflict = {
  dayOfWeek: number
  periodId: string
  staffId: string
  staffName: string
  classArmIds: string[]
}

const slotInclude = {
  period: { select: { id: true, label: true, startTime: true, endTime: true, order: true } },
  subject: { select: { id: true, name: true, code: true } },
  staff: { select: { id: true, name: true } },
} as const

function formatClassLabel(level: string, arm: string): string {
  return arm ? `${level} ${arm}` : level
}

function validationError(details: Array<{ path: string; message: string }>): AppError {
  return new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details)
}

export function listDays() {
  return DAYS_OF_WEEK.map((day) => ({ ...day }))
}

export async function listPeriods(schoolId: string) {
  const periods = await prisma.timetablePeriod.findMany({
    where: { schoolId },
    orderBy: [{ order: 'asc' }],
    select: { id: true, label: true, startTime: true, endTime: true, order: true },
  })
  return { days: listDays(), periods }
}

export async function replacePeriods(
  schoolId: string,
  actorUserId: string,
  input: ReplacePeriodsInput,
) {
  const details: Array<{ path: string; message: string }> = []
  const labels = new Set<string>()
  input.periods.forEach((period, index) => {
    const labelKey = period.label.toLowerCase()
    if (labels.has(labelKey)) {
      details.push({ path: `periods.${index}.label`, message: 'Period labels must be unique' })
    }
    labels.add(labelKey)
    if (period.startTime >= period.endTime) {
      details.push({
        path: `periods.${index}.endTime`,
        message: 'End time must be after start time',
      })
    }
  })

  const sortedOrders = input.periods.map((period) => period.order).sort((a, b) => a - b)
  const firstOrder = sortedOrders[0]!
  if (firstOrder !== 0 && firstOrder !== 1) {
    details.push({ path: 'periods.0.order', message: 'Period order must start at 0 or 1' })
  } else if (sortedOrders.some((order, index) => order !== firstOrder + index)) {
    details.push({ path: 'periods', message: 'Period order must be contiguous' })
  }
  if (details.length > 0) throw validationError(details)

  const ordered = [...input.periods].sort((a, b) => a.order - b.order)
  const stored = await prisma.timetablePeriod.findMany({
    where: { schoolId },
    select: { id: true, label: true },
  })
  const storedIds = new Set(stored.map((period) => period.id))
  const existingByLabel = new Map(
    stored.map((period) => [period.label.toLowerCase(), period.id]),
  )
  const usedExisting = new Set<string>()
  const plans = ordered.map((period, index) => {
    let matchedId: string | null = null
    if (period.id) {
      if (!storedIds.has(period.id)) {
        details.push({ path: `periods.${index}.id`, message: 'Period not found in this school' })
      } else if (usedExisting.has(period.id)) {
        details.push({ path: `periods.${index}.id`, message: 'Each period can be saved only once' })
      } else {
        matchedId = period.id
      }
    } else {
      const byLabel = existingByLabel.get(period.label.toLowerCase())
      if (byLabel && !usedExisting.has(byLabel)) {
        matchedId = byLabel
      }
    }
    if (matchedId) usedExisting.add(matchedId)
    return { period, index, matchedId }
  })
  if (details.length > 0) throw validationError(details)

  const removedIds = stored
    .map((period) => period.id)
    .filter((id) => !usedExisting.has(id))

  const periods = await prisma.$transaction(async (tx) => {
    if (removedIds.length > 0) {
      const usedInSlots = await tx.timetableSlot.groupBy({
        by: ['periodId'],
        where: { schoolId, periodId: { in: removedIds } },
        _count: { _all: true },
      })
      if (usedInSlots.length > 0) {
        throw new AppError(
          409,
          'PERIOD_IN_USE',
          'Remove timetable slots that use a period before deleting that period',
          { periodIds: usedInSlots.map((row) => row.periodId) },
        )
      }
      await tx.timetablePeriod.deleteMany({ where: { schoolId, id: { in: removedIds } } })
    }

    const matched = plans.filter(
      (plan): plan is typeof plan & { matchedId: string } => plan.matchedId !== null,
    )
    // Stage matched rows on temporary unique label/order values so swaps and
    // renames do not trip the unique constraints while keeping period IDs
    // (and therefore existing timetable slots) intact.
    for (const plan of matched) {
      await tx.timetablePeriod.update({
        where: { id: plan.matchedId },
        data: { label: `__tmp_period_${plan.matchedId}`, order: 1000 + plan.index },
      })
    }
    for (const plan of matched) {
      await tx.timetablePeriod.update({
        where: { id: plan.matchedId },
        data: {
          label: plan.period.label,
          startTime: plan.period.startTime,
          endTime: plan.period.endTime,
          order: plan.index,
        },
      })
    }
    const fresh = plans.filter((plan) => plan.matchedId === null)
    if (fresh.length > 0) {
      await tx.timetablePeriod.createMany({
        data: fresh.map((plan) => ({
          schoolId,
          label: plan.period.label,
          startTime: plan.period.startTime,
          endTime: plan.period.endTime,
          order: plan.index,
        })),
      })
    }
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'timetable.periods_updated',
      targetType: 'School',
      targetId: schoolId,
      metadata: { periodCount: ordered.length },
    })
    return tx.timetablePeriod.findMany({
      where: { schoolId },
      orderBy: [{ order: 'asc' }],
      select: { id: true, label: true, startTime: true, endTime: true, order: true },
    })
  })

  return { days: listDays(), periods }
}

export async function computeTeacherConflicts(schoolId: string): Promise<TeacherConflict[]> {
  const slots = await prisma.timetableSlot.findMany({
    where: { schoolId, staffId: { not: null } },
    select: {
      dayOfWeek: true,
      periodId: true,
      staffId: true,
      classArmId: true,
      staff: { select: { name: true } },
    },
  })

  const groups = new Map<
    string,
    {
      dayOfWeek: number
      periodId: string
      staffId: string
      staffName: string
      classArmIds: Set<string>
      slotCount: number
    }
  >()
  for (const slot of slots) {
    if (!slot.staffId) continue
    const key = `${slot.dayOfWeek}:${slot.periodId}:${slot.staffId}`
    const group = groups.get(key) ?? {
      dayOfWeek: slot.dayOfWeek,
      periodId: slot.periodId,
      staffId: slot.staffId,
      staffName: slot.staff?.name ?? 'Staff',
      classArmIds: new Set<string>(),
      slotCount: 0,
    }
    group.classArmIds.add(slot.classArmId)
    group.slotCount += 1
    groups.set(key, group)
  }

  return Array.from(groups.values())
    .filter((group) => group.slotCount > 1)
    .map((group) => ({
      dayOfWeek: group.dayOfWeek,
      periodId: group.periodId,
      staffId: group.staffId,
      staffName: group.staffName,
      classArmIds: Array.from(group.classArmIds).sort(),
    }))
    .sort(
      (a, b) =>
        a.dayOfWeek - b.dayOfWeek ||
        a.periodId.localeCompare(b.periodId) ||
        a.staffName.localeCompare(b.staffName),
    )
}

async function assertCanViewClass(
  schoolId: string,
  actor: TimetableActor,
  classArmId: string,
) {
  const classArm = await prisma.classArm.findFirst({
    where: { id: classArmId, schoolId },
    select: { id: true, level: true, arm: true },
  })
  if (!classArm) {
    throw new AppError(404, 'CLASS_NOT_FOUND', 'Class not found in this school')
  }

  if (actor.role === 'SCHOOL_ADMIN') return classArm

  if (actor.role === 'STUDENT') {
    const profile = await prisma.studentProfile.findUnique({
      where: { userId: actor.userId },
      select: { schoolId: true, classArmId: true },
    })
    if (profile?.schoolId !== schoolId || profile.classArmId !== classArmId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only view your own class timetable')
    }
    return classArm
  }

  const [assignment, slot] = await Promise.all([
    prisma.teachingAssignment.findFirst({
      where: { schoolId, staffUserId: actor.userId, classArmId },
      select: { id: true },
    }),
    prisma.timetableSlot.findFirst({
      where: { schoolId, staffId: actor.userId, classArmId },
      select: { id: true },
    }),
  ])
  if (!assignment && !slot) {
    throw new AppError(403, 'FORBIDDEN', 'You can only view timetables for classes assigned to you')
  }
  return classArm
}

async function buildClassView(schoolId: string, classArmId: string) {
  const [classArm, periods, slots, schoolConflicts] = await Promise.all([
    prisma.classArm.findFirstOrThrow({
      where: { id: classArmId, schoolId },
      select: { id: true, level: true, arm: true },
    }),
    prisma.timetablePeriod.findMany({
      where: { schoolId },
      orderBy: [{ order: 'asc' }],
      select: { id: true, label: true, startTime: true, endTime: true, order: true },
    }),
    prisma.timetableSlot.findMany({
      where: { schoolId, classArmId },
      include: slotInclude,
      orderBy: [{ dayOfWeek: 'asc' }, { period: { order: 'asc' } }],
    }),
    computeTeacherConflicts(schoolId),
  ])

  return {
    days: listDays(),
    periods,
    classArm: { ...classArm, label: formatClassLabel(classArm.level, classArm.arm) },
    slots,
    conflicts: schoolConflicts.filter((conflict) => conflict.classArmIds.includes(classArmId)),
  }
}

export async function getClassTimetable(
  schoolId: string,
  actor: TimetableActor,
  classArmId: string,
) {
  await assertCanViewClass(schoolId, actor, classArmId)
  return buildClassView(schoolId, classArmId)
}

export async function replaceSlots(
  schoolId: string,
  actorUserId: string,
  classArmId: string,
  input: ReplaceSlotsInput,
) {
  const classArm = await prisma.classArm.findFirst({
    where: { id: classArmId, schoolId },
    select: { id: true },
  })
  if (!classArm) {
    throw new AppError(404, 'CLASS_NOT_FOUND', 'Class not found in this school')
  }

  const seenCells = new Set<string>()
  const details: Array<{ path: string; message: string }> = []
  input.slots.forEach((slot, index) => {
    const key = `${slot.dayOfWeek}:${slot.periodId}`
    if (seenCells.has(key)) {
      details.push({
        path: `slots.${index}`,
        message: 'A class can have only one slot per day and period',
      })
    }
    seenCells.add(key)
  })
  if (details.length > 0) throw validationError(details)

  const [periodIds, subjectIds, staffIds] = await Promise.all([
    prisma.timetablePeriod
      .findMany({ where: { schoolId }, select: { id: true } })
      .then((rows) => new Set(rows.map((row) => row.id))),
    prisma.subject
      .findMany({ where: { schoolId }, select: { id: true } })
      .then((rows) => new Set(rows.map((row) => row.id))),
    prisma.membership
      .findMany({
        where: { schoolId, role: 'STAFF', status: 'ACTIVE' },
        select: { userId: true },
      })
      .then((rows) => new Set(rows.map((row) => row.userId))),
  ])

  input.slots.forEach((slot, index) => {
    if (!periodIds.has(slot.periodId)) {
      details.push({ path: `slots.${index}.periodId`, message: 'Period not found in this school' })
    }
    if (!subjectIds.has(slot.subjectId)) {
      details.push({ path: `slots.${index}.subjectId`, message: 'Subject not found in this school' })
    }
    if (slot.staffId && !staffIds.has(slot.staffId)) {
      details.push({
        path: `slots.${index}.staffId`,
        message: 'Teacher must be an active staff member of this school',
      })
    }
  })
  if (details.length > 0) throw validationError(details)

  await prisma.$transaction(async (tx) => {
    await tx.timetableSlot.deleteMany({ where: { schoolId, classArmId } })
    if (input.slots.length > 0) {
      await tx.timetableSlot.createMany({
        data: input.slots.map((slot) => ({
          schoolId,
          classArmId,
          dayOfWeek: slot.dayOfWeek,
          periodId: slot.periodId,
          subjectId: slot.subjectId,
          staffId: slot.staffId ?? null,
        })),
      })
    }
  })

  const [view, conflicts] = await Promise.all([
    buildClassView(schoolId, classArmId),
    computeTeacherConflicts(schoolId),
  ])
  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'timetable.slots_updated',
    targetType: 'ClassArm',
    targetId: classArmId,
    metadata: { slotCount: view.slots.length, conflictCount: conflicts.length },
  })
  return { slots: view.slots, conflicts }
}

export async function getMySchedule(schoolId: string, actor: TimetableActor) {
  if (actor.role === 'STUDENT') {
    const profile = await prisma.studentProfile.findUnique({
      where: { userId: actor.userId },
      select: { schoolId: true, classArmId: true },
    })
    if (!profile || profile.schoolId !== schoolId) {
      throw new AppError(403, 'FORBIDDEN', 'Student profile not found in this school')
    }
    if (!profile.classArmId) {
      return {
        days: listDays(),
        periods: (await listPeriods(schoolId)).periods,
        classArm: null,
        slots: [],
        conflicts: [],
      }
    }
    return buildClassView(schoolId, profile.classArmId)
  }

  if (actor.role !== 'STAFF') {
    throw new AppError(403, 'FORBIDDEN', 'This view is available to staff and students')
  }

  const [slots, periods] = await Promise.all([
    prisma.timetableSlot.findMany({
      where: { schoolId, staffId: actor.userId },
      include: {
        ...slotInclude,
        classArm: { select: { id: true, level: true, arm: true } },
      },
      orderBy: [{ dayOfWeek: 'asc' }, { period: { order: 'asc' } }],
    }),
    prisma.timetablePeriod.findMany({
      where: { schoolId },
      orderBy: [{ order: 'asc' }],
      select: { id: true, label: true, startTime: true, endTime: true, order: true },
    }),
  ])

  return {
    days: listDays(),
    periods,
    slots: slots.map((slot) => ({
      ...slot,
      classArm: {
        ...slot.classArm,
        label: formatClassLabel(slot.classArm.level, slot.classArm.arm),
      },
    })),
  }
}
