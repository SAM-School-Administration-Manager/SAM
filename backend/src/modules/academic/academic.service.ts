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

export async function listSessions(schoolId: string) {
  return prisma.academicSession.findMany({
    where: { schoolId },
    orderBy: [{ startsAt: 'desc' }, { name: 'asc' }],
    include: { terms: { orderBy: { name: 'asc' } } },
  })
}

export async function createSession(schoolId: string, input: CreateSessionInput) {
  return prisma.academicSession.create({
    data: { schoolId, ...input },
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
    data: input,
    include: { terms: true },
  })
}

export async function deleteSession(schoolId: string, sessionId: string) {
  const result = await prisma.academicSession.deleteMany({ where: { id: sessionId, schoolId } })
  if (result.count === 0) {
    throw new AppError(404, 'SESSION_NOT_FOUND', 'Academic session not found')
  }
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
      data: { schoolId, ...input },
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
      data: input,
      include: { session: { select: { id: true, name: true } } },
    })
  })
}

export async function deleteTerm(schoolId: string, termId: string) {
  const result = await prisma.term.deleteMany({ where: { id: termId, schoolId } })
  if (result.count === 0) {
    throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
  }
}

export async function listClasses(schoolId: string) {
  return prisma.classArm.findMany({
    where: { schoolId },
    orderBy: [{ level: 'asc' }, { arm: 'asc' }],
  })
}

export async function createClass(schoolId: string, input: CreateClassInput) {
  return prisma.classArm.create({
    data: { schoolId, level: input.level, arm: input.arm ?? '' },
  })
}

export async function updateClass(schoolId: string, classId: string, input: UpdateClassInput) {
  const existing = await prisma.classArm.findFirst({ where: { id: classId, schoolId } })
  if (!existing) {
    throw new AppError(404, 'CLASS_NOT_FOUND', 'Class not found')
  }

  return prisma.classArm.update({
    where: { id: classId },
    data: input,
  })
}

export async function deleteClass(schoolId: string, classId: string) {
  const result = await prisma.classArm.deleteMany({ where: { id: classId, schoolId } })
  if (result.count === 0) {
    throw new AppError(404, 'CLASS_NOT_FOUND', 'Class not found')
  }
}

export async function listSubjects(schoolId: string) {
  return prisma.subject.findMany({
    where: { schoolId },
    orderBy: { name: 'asc' },
  })
}

export async function createSubject(schoolId: string, input: CreateSubjectInput) {
  return prisma.subject.create({
    data: { schoolId, name: input.name, code: input.code || null },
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
  const result = await prisma.subject.deleteMany({ where: { id: subjectId, schoolId } })
  if (result.count === 0) {
    throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Subject not found')
  }
}
