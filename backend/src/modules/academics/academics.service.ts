import { Prisma } from '@prisma/client'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import type {
  CreateClassArmInput,
  CreateSessionInput,
  CreateSubjectInput,
  CreateTermInput,
  UpdateClassArmInput,
  UpdateSessionInput,
  UpdateSubjectInput,
  UpdateTermInput,
} from './academics.schemas.js'

function isUniqueError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

function sessionSelect() {
  return {
    id: true,
    schoolId: true,
    name: true,
    startDate: true,
    endDate: true,
    createdAt: true,
    updatedAt: true,
    terms: {
      orderBy: { createdAt: 'asc' as const },
      select: {
        id: true,
        sessionId: true,
        name: true,
        startDate: true,
        endDate: true,
        isCurrent: true,
        createdAt: true,
        updatedAt: true,
      },
    },
  }
}

export async function listSessions(schoolId: string) {
  return prisma.academicSession.findMany({
    where: { schoolId },
    orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
    select: sessionSelect(),
  })
}

export async function createSession(schoolId: string, input: CreateSessionInput) {
  try {
    return await prisma.academicSession.create({
      data: {
        schoolId,
        name: input.name,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
      },
      select: sessionSelect(),
    })
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError(409, 'SESSION_EXISTS', 'A session with that name already exists')
    }
    throw error
  }
}

export async function updateSession(schoolId: string, sessionId: string, input: UpdateSessionInput) {
  const existing = await prisma.academicSession.findFirst({
    where: { id: sessionId, schoolId },
    select: { id: true, startDate: true, endDate: true },
  })
  if (!existing) {
    throw new AppError(404, 'SESSION_NOT_FOUND', 'Session not found')
  }
  const startDate = input.startDate !== undefined ? input.startDate : existing.startDate
  const endDate = input.endDate !== undefined ? input.endDate : existing.endDate
  if (startDate && endDate && startDate > endDate) {
    throw new AppError(400, 'VALIDATION_ERROR', 'End date must be on or after the start date')
  }

  try {
    return await prisma.academicSession.update({
      where: { id: sessionId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate ?? null } : {}),
        ...(input.endDate !== undefined ? { endDate: input.endDate ?? null } : {}),
      },
      select: sessionSelect(),
    })
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError(409, 'SESSION_EXISTS', 'A session with that name already exists')
    }
    throw error
  }
}

export async function deleteSession(schoolId: string, sessionId: string): Promise<void> {
  const existing = await prisma.academicSession.findFirst({
    where: { id: sessionId, schoolId },
    select: { id: true },
  })
  if (!existing) {
    throw new AppError(404, 'SESSION_NOT_FOUND', 'Session not found')
  }
  await prisma.academicSession.delete({ where: { id: sessionId } })
}

const termSelect = {
  id: true,
  schoolId: true,
  sessionId: true,
  name: true,
  startDate: true,
  endDate: true,
  isCurrent: true,
  createdAt: true,
  updatedAt: true,
  session: { select: { id: true, name: true } },
} as const

export async function listTerms(schoolId: string) {
  return prisma.term.findMany({
    where: { schoolId },
    orderBy: [{ isCurrent: 'desc' }, { createdAt: 'asc' }],
    select: termSelect,
  })
}

export async function createTerm(schoolId: string, input: CreateTermInput) {
  const session = await prisma.academicSession.findFirst({
    where: { id: input.sessionId, schoolId },
    select: { id: true },
  })
  if (!session) {
    throw new AppError(404, 'SESSION_NOT_FOUND', 'Session not found')
  }

  try {
    return await prisma.$transaction(async (tx) => {
      if (input.isCurrent) {
        await tx.term.updateMany({ where: { schoolId, isCurrent: true }, data: { isCurrent: false } })
      }
      return tx.term.create({
        data: {
          schoolId,
          sessionId: input.sessionId,
          name: input.name,
          startDate: input.startDate ?? null,
          endDate: input.endDate ?? null,
          isCurrent: input.isCurrent ?? false,
        },
        select: termSelect,
      })
    })
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError(409, 'TERM_EXISTS', 'That term already exists in this session')
    }
    throw error
  }
}

export async function updateTerm(schoolId: string, termId: string, input: UpdateTermInput) {
  const existing = await prisma.term.findFirst({
    where: { id: termId, schoolId },
    select: { id: true, sessionId: true, startDate: true, endDate: true },
  })
  if (!existing) {
    throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
  }

  if (input.sessionId !== undefined) {
    const session = await prisma.academicSession.findFirst({
      where: { id: input.sessionId, schoolId },
      select: { id: true },
    })
    if (!session) {
      throw new AppError(404, 'SESSION_NOT_FOUND', 'Session not found')
    }
  }

  const startDate = input.startDate !== undefined ? input.startDate : existing.startDate
  const endDate = input.endDate !== undefined ? input.endDate : existing.endDate
  if (startDate && endDate && startDate > endDate) {
    throw new AppError(400, 'VALIDATION_ERROR', 'End date must be on or after the start date')
  }

  try {
    return await prisma.$transaction(async (tx) => {
      if (input.isCurrent === true) {
        await tx.term.updateMany({ where: { schoolId, isCurrent: true }, data: { isCurrent: false } })
      }
      return tx.term.update({
        where: { id: termId },
        data: {
          ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.startDate !== undefined ? { startDate: input.startDate ?? null } : {}),
          ...(input.endDate !== undefined ? { endDate: input.endDate ?? null } : {}),
          ...(input.isCurrent !== undefined ? { isCurrent: input.isCurrent } : {}),
        },
        select: termSelect,
      })
    })
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError(409, 'TERM_EXISTS', 'That term already exists in this session')
    }
    throw error
  }
}

export async function deleteTerm(schoolId: string, termId: string): Promise<void> {
  const existing = await prisma.term.findFirst({
    where: { id: termId, schoolId },
    select: { id: true },
  })
  if (!existing) {
    throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
  }
  await prisma.term.delete({ where: { id: termId } })
}

export async function setCurrentTerm(schoolId: string, termId: string) {
  const existing = await prisma.term.findFirst({
    where: { id: termId, schoolId },
    select: { id: true },
  })
  if (!existing) {
    throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
  }
  return prisma.$transaction(async (tx) => {
    await tx.term.updateMany({ where: { schoolId, isCurrent: true }, data: { isCurrent: false } })
    return tx.term.update({
      where: { id: termId },
      data: { isCurrent: true },
      select: termSelect,
    })
  })
}

const classArmSelect = {
  id: true,
  schoolId: true,
  level: true,
  arm: true,
  createdAt: true,
  updatedAt: true,
  subjects: {
    orderBy: { createdAt: 'asc' as const },
    select: {
      id: true,
      subjectId: true,
      subject: { select: { id: true, name: true, code: true } },
    },
  },
} as const

export async function listClassArms(schoolId: string) {
  return prisma.classArm.findMany({
    where: { schoolId },
    orderBy: [{ level: 'asc' }, { arm: 'asc' }],
    select: classArmSelect,
  })
}

export async function createClassArm(schoolId: string, input: CreateClassArmInput) {
  try {
    return await prisma.classArm.create({
      data: { schoolId, level: input.level, arm: input.arm },
      select: classArmSelect,
    })
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError(409, 'CLASS_ARM_EXISTS', 'That class arm already exists')
    }
    throw error
  }
}

export async function updateClassArm(schoolId: string, classArmId: string, input: UpdateClassArmInput) {
  const existing = await prisma.classArm.findFirst({
    where: { id: classArmId, schoolId },
    select: { id: true },
  })
  if (!existing) {
    throw new AppError(404, 'CLASS_ARM_NOT_FOUND', 'Class arm not found')
  }
  try {
    return await prisma.classArm.update({
      where: { id: classArmId },
      data: {
        ...(input.level !== undefined ? { level: input.level } : {}),
        ...(input.arm !== undefined ? { arm: input.arm } : {}),
      },
      select: classArmSelect,
    })
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError(409, 'CLASS_ARM_EXISTS', 'That class arm already exists')
    }
    throw error
  }
}

export async function deleteClassArm(schoolId: string, classArmId: string): Promise<void> {
  const existing = await prisma.classArm.findFirst({
    where: { id: classArmId, schoolId },
    select: { id: true, _count: { select: { students: true } } },
  })
  if (!existing) {
    throw new AppError(404, 'CLASS_ARM_NOT_FOUND', 'Class arm not found')
  }
  if (existing._count.students > 0) {
    throw new AppError(
      409,
      'CLASS_ARM_IN_USE',
      'Move or remove students from this class arm before deleting it',
    )
  }
  await prisma.classArm.delete({ where: { id: classArmId } })
}

const subjectSelect = {
  id: true,
  schoolId: true,
  name: true,
  code: true,
  createdAt: true,
  updatedAt: true,
} as const

export async function listSubjects(schoolId: string) {
  return prisma.subject.findMany({
    where: { schoolId },
    orderBy: { name: 'asc' },
    select: subjectSelect,
  })
}

export async function createSubject(schoolId: string, input: CreateSubjectInput) {
  try {
    return await prisma.subject.create({
      data: { schoolId, name: input.name, code: input.code ?? null },
      select: subjectSelect,
    })
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError(409, 'SUBJECT_EXISTS', 'A subject with that name already exists')
    }
    throw error
  }
}

export async function updateSubject(schoolId: string, subjectId: string, input: UpdateSubjectInput) {
  const existing = await prisma.subject.findFirst({
    where: { id: subjectId, schoolId },
    select: { id: true },
  })
  if (!existing) {
    throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Subject not found')
  }
  try {
    return await prisma.subject.update({
      where: { id: subjectId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.code !== undefined ? { code: input.code ?? null } : {}),
      },
      select: subjectSelect,
    })
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError(409, 'SUBJECT_EXISTS', 'A subject with that name already exists')
    }
    throw error
  }
}

export async function deleteSubject(schoolId: string, subjectId: string): Promise<void> {
  const existing = await prisma.subject.findFirst({
    where: { id: subjectId, schoolId },
    select: { id: true },
  })
  if (!existing) {
    throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Subject not found')
  }
  await prisma.subject.delete({ where: { id: subjectId } })
}

export async function addClassSubject(schoolId: string, classArmId: string, subjectId: string) {
  const [classArm, subject] = await Promise.all([
    prisma.classArm.findFirst({ where: { id: classArmId, schoolId }, select: { id: true } }),
    prisma.subject.findFirst({ where: { id: subjectId, schoolId }, select: { id: true } }),
  ])
  if (!classArm) throw new AppError(404, 'CLASS_ARM_NOT_FOUND', 'Class arm not found')
  if (!subject) throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Subject not found')
  try {
    return await prisma.classSubject.create({
      data: { schoolId, classArmId, subjectId },
      select: {
        id: true,
        classArmId: true,
        subjectId: true,
        subject: { select: { id: true, name: true, code: true } },
      },
    })
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError(409, 'CLASS_SUBJECT_EXISTS', 'That subject is already attached to this class arm')
    }
    throw error
  }
}

export async function removeClassSubject(
  schoolId: string,
  classArmId: string,
  subjectId: string,
): Promise<void> {
  const existing = await prisma.classSubject.findFirst({
    where: { schoolId, classArmId, subjectId },
    select: { id: true },
  })
  if (!existing) {
    throw new AppError(404, 'CLASS_SUBJECT_NOT_FOUND', 'Class subject not found')
  }
  await prisma.classSubject.delete({ where: { id: existing.id } })
}
