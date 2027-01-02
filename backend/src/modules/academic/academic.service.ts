import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import type {
  CreateClassInput,
  CreateSessionInput,
  CreateSubjectInput,
  CreateTermInput,
  UpdateClassInput,
  UpdateSessionInput,
  UpdateSubjectInput,
  UpdateTermInput,
} from './academic.schemas.js'

function assertDateRange(startsAt: Date | null | undefined, endsAt: Date | null | undefined) {
  if (startsAt && endsAt && startsAt > endsAt) {
    throw new AppError(400, 'VALIDATION_ERROR', 'End date must be on or after the start date', [
      { path: 'endsAt', message: 'End date must be on or after the start date' },
    ])
  }
}

async function ensureSessionBelongsToSchool(schoolId: string, sessionId: string) {
  const session = await prisma.academicSession.findFirst({
    where: { id: sessionId, schoolId },
    select: { id: true },
  })
  if (!session) {
    throw new AppError(404, 'SESSION_NOT_FOUND', 'Academic session not found')
  }
}

async function assertTermUnused(termId: string, code: 'SESSION_IN_USE' | 'TERM_IN_USE') {
  const where = { termId }
  const [scores, summaries, publications, studentTermFees] = await Promise.all([
    prisma.score.count({ where }),
    prisma.resultSummary.count({ where }),
    prisma.resultPublication.count({ where }),
    prisma.studentTermFee.count({ where }),
  ])
  const references = {
    scores,
    resultSummaries: summaries,
    resultPublications: publications,
    studentTermFees,
  }
  if (Object.values(references).some((count) => count > 0)) {
    throw new AppError(
      409,
      code,
      code === 'SESSION_IN_USE'
        ? 'This session contains terms with academic or financial records and cannot be deleted'
        : 'This term has academic or financial records and cannot be deleted',
      { references },
    )
  }
}

export async function listSessions(schoolId: string) {
  return prisma.academicSession.findMany({
    where: { schoolId },
    orderBy: [{ startsAt: 'desc' }, { name: 'asc' }],
    include: {
      terms: { orderBy: { name: 'asc' } },
      classArms: { orderBy: [{ level: 'asc' }, { arm: 'asc' }] },
      subjects: { orderBy: { name: 'asc' } },
      _count: { select: { studentEnrollments: true } },
    },
  })
}

export async function createSession(schoolId: string, input: CreateSessionInput) {
  assertDateRange(input.startsAt, input.endsAt)
  return prisma.academicSession.create({
    data: {
      schoolId,
      name: input.name,
      type: input.type,
      feesEnabled: input.feesEnabled,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
    },
    include: { terms: true },
  })
}

export async function updateSession(
  schoolId: string,
  sessionId: string,
  input: UpdateSessionInput,
) {
  const existing = await prisma.academicSession.findFirst({
    where: { id: sessionId, schoolId },
  })
  if (!existing) {
    throw new AppError(404, 'SESSION_NOT_FOUND', 'Academic session not found')
  }

  assertDateRange(
    input.startsAt === undefined ? existing.startsAt : input.startsAt,
    input.endsAt === undefined ? existing.endsAt : input.endsAt,
  )

  return prisma.academicSession.update({
    where: { id: sessionId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
      ...(input.endsAt !== undefined ? { endsAt: input.endsAt } : {}),
    },
    include: { terms: true },
  })
}

export async function deleteSession(schoolId: string, sessionId: string) {
  const session = await prisma.academicSession.findFirst({
    where: { id: sessionId, schoolId },
    select: { id: true, terms: { select: { id: true } } },
  })
  if (!session) {
    throw new AppError(404, 'SESSION_NOT_FOUND', 'Academic session not found')
  }
  for (const term of session.terms) {
    await assertTermUnused(term.id, 'SESSION_IN_USE')
  }
  const whereSession = { studentTermFee: { term: { sessionId: session.id } } }
  const [feeRrrs, feePayments, studentTermFees] = await Promise.all([
    prisma.feeRrr.count({ where: whereSession }),
    prisma.feePayment.count({ where: whereSession }),
    prisma.studentTermFee.count({ where: { term: { sessionId: session.id } } }),
  ])
  const financialReferences = {
    feeRrrs,
    feePayments,
    studentTermFees,
  }
  if (Object.values(financialReferences).some((count) => count > 0)) {
    throw new AppError(
      409,
      'SESSION_IN_USE',
      'This session has RRR, payment or financial records and cannot be deleted',
      { references: financialReferences },
    )
  }
  await prisma.academicSession.delete({ where: { id: session.id } })
}

export async function createTerm(schoolId: string, input: CreateTermInput) {
  await ensureSessionBelongsToSchool(schoolId, input.sessionId)

  return prisma.$transaction(async (tx) => {
    if (input.isCurrent) {
      await tx.term.updateMany({
        where: { schoolId, isCurrent: true },
        data: { isCurrent: false },
      })
    }
    return tx.term.create({
      data: {
        schoolId,
        sessionId: input.sessionId,
        name: input.name,
        startsAt: input.startsAt ?? null,
        endsAt: input.endsAt ?? null,
        isCurrent: input.isCurrent ?? false,
      },
      include: { session: { select: { id: true, name: true } } },
    })
  })
}

export async function updateTerm(schoolId: string, termId: string, input: UpdateTermInput) {
  const existing = await prisma.term.findFirst({ where: { id: termId, schoolId } })
  if (!existing) {
    throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
  }

  if (input.sessionId !== undefined && input.sessionId !== existing.sessionId) {
    await ensureSessionBelongsToSchool(schoolId, input.sessionId)
    const scheduleCount = await prisma.termFeeSchedule.count({ where: { termId } })
    if (scheduleCount > 0) {
      throw new AppError(
        409,
        'TERM_IN_USE',
        'A term with fee schedules cannot be moved to another session',
      )
    }
  }

  assertDateRange(
    input.startsAt === undefined ? existing.startsAt : input.startsAt,
    input.endsAt === undefined ? existing.endsAt : input.endsAt,
  )

  return prisma.$transaction(async (tx) => {
    if (input.isCurrent) {
      await tx.term.updateMany({
        where: { schoolId, isCurrent: true, id: { not: termId } },
        data: { isCurrent: false },
      })
    }
    return tx.term.update({
      where: { id: termId },
      data: {
        ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
        ...(input.endsAt !== undefined ? { endsAt: input.endsAt } : {}),
        ...(input.isCurrent !== undefined ? { isCurrent: input.isCurrent } : {}),
      },
      include: { session: { select: { id: true, name: true } } },
    })
  })
}

export async function deleteTerm(schoolId: string, termId: string) {
  const term = await prisma.term.findFirst({
    where: { id: termId, schoolId },
    select: { id: true },
  })
  if (!term) {
    throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
  }
  await assertTermUnused(term.id, 'TERM_IN_USE')
  const feeSchedules = await prisma.termFeeSchedule.count({ where: { termId } })
  if (feeSchedules > 0) {
    throw new AppError(
      409,
      'TERM_IN_USE',
      'This term has fee schedules and cannot be deleted',
      { references: { feeSchedules } },
    )
  }
  await prisma.term.delete({ where: { id: term.id } })
}

export async function listClasses(schoolId: string, sessionId?: string) {
  return prisma.classArm.findMany({
    where: { schoolId, ...(sessionId ? { sessionId } : {}) },
    include: { session: { select: { id: true, name: true, type: true } } },
    orderBy: [{ level: 'asc' }, { arm: 'asc' }],
  })
}

export async function createClass(schoolId: string, input: CreateClassInput) {
  await ensureSessionBelongsToSchool(schoolId, input.sessionId)
  return prisma.classArm.create({
    data: {
      schoolId,
      sessionId: input.sessionId,
      level: input.level,
      arm: input.arm ?? '',
    },
    include: { session: { select: { id: true, name: true, type: true } } },
  })
}

export async function updateClass(schoolId: string, classId: string, input: UpdateClassInput) {
  const existing = await prisma.classArm.findFirst({ where: { id: classId, schoolId } })
  if (!existing) {
    throw new AppError(404, 'CLASS_NOT_FOUND', 'Class not found')
  }

  return prisma.classArm.update({
    where: { id: classId },
    data: {
      ...(input.level !== undefined ? { level: input.level } : {}),
      ...(input.arm !== undefined ? { arm: input.arm } : {}),
    },
  })
}

export async function deleteClass(schoolId: string, classId: string) {
  const existing = await prisma.classArm.findFirst({
    where: { id: classId, schoolId },
    select: { id: true },
  })
  if (!existing) {
    throw new AppError(404, 'CLASS_NOT_FOUND', 'Class not found')
  }
  const where = { classArmId: existing.id }
  const [
    enrollments,
    scores,
    summaries,
    publications,
    feeSchedules,
    studentTermFees,
    admissions,
    slots,
    assignments,
    announcements,
  ] = await Promise.all([
    prisma.studentEnrollment.count({ where }),
    prisma.score.count({ where }),
    prisma.resultSummary.count({ where }),
    prisma.resultPublication.count({ where }),
    prisma.termFeeSchedule.count({ where }),
    prisma.studentTermFee.count({ where }),
    prisma.admissionApplication.count({ where: { classAppliedId: existing.id } }),
    prisma.timetableSlot.count({ where }),
    prisma.teachingAssignment.count({ where }),
    prisma.announcement.count({ where }),
  ])
  const references = {
    enrollments,
    scores,
    resultSummaries: summaries,
    resultPublications: publications,
    feeSchedules,
    studentTermFees,
    admissions,
    timetableSlots: slots,
    teachingAssignments: assignments,
    announcements,
  }
  if (Object.values(references).some((count) => count > 0)) {
    throw new AppError(
      409,
      'CLASS_IN_USE',
      'This class is linked to enrollments, fee schedules, timetables or records and cannot be deleted',
      { references },
    )
  }
  await prisma.classArm.delete({ where: { id: existing.id } })
}

export async function listSubjects(schoolId: string, sessionId?: string) {
  return prisma.subject.findMany({
    where: { schoolId, ...(sessionId ? { sessionId } : {}) },
    include: { session: { select: { id: true, name: true, type: true } } },
    orderBy: { name: 'asc' },
  })
}

export async function createSubject(schoolId: string, input: CreateSubjectInput) {
  await ensureSessionBelongsToSchool(schoolId, input.sessionId)
  return prisma.subject.create({
    data: {
      schoolId,
      sessionId: input.sessionId,
      name: input.name,
      code: input.code || null,
    },
    include: { session: { select: { id: true, name: true, type: true } } },
  })
}

export async function updateSubject(
  schoolId: string,
  subjectId: string,
  input: UpdateSubjectInput,
) {
  const existing = await prisma.subject.findFirst({ where: { id: subjectId, schoolId } })
  if (!existing) {
    throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Subject not found')
  }

  return prisma.subject.update({
    where: { id: subjectId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.code !== undefined ? { code: input.code || null } : {}),
    },
  })
}

export async function deleteSubject(schoolId: string, subjectId: string) {
  const existing = await prisma.subject.findFirst({
    where: { id: subjectId, schoolId },
    select: { id: true },
  })
  if (!existing) {
    throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Subject not found')
  }
  const [scores, slots, assignments] = await Promise.all([
    prisma.score.count({ where: { subjectId: existing.id } }),
    prisma.timetableSlot.count({ where: { subjectId: existing.id } }),
    prisma.teachingAssignment.count({ where: { subjectId: existing.id } }),
  ])
  const references = { scores, timetableSlots: slots, teachingAssignments: assignments }
  if (Object.values(references).some((count) => count > 0)) {
    throw new AppError(
      409,
      'SUBJECT_IN_USE',
      'This subject is linked to scores, timetables or teaching assignments and cannot be deleted',
      { references },
    )
  }
  await prisma.subject.delete({ where: { id: existing.id } })
}
