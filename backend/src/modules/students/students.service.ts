import { Prisma } from '@prisma/client'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { normalizeAdmissionNo } from '../../lib/identifiers.js'
import { hashPassword } from '../../lib/password.js'
import { normalizePhone } from '../../lib/phone.js'
import { prisma } from '../../lib/prisma.js'
import type {
  CreateStudentInput,
  CredentialQuery,
  StudentListQuery,
  UpdateStudentInput,
} from './students.schemas.js'

const studentInclude = {
  user: { select: { name: true, email: true, username: true, mustChangePassword: true } },
  classArm: { select: { id: true, level: true, arm: true } },
} as const

type StudentWithRelations = Prisma.StudentProfileGetPayload<{ include: typeof studentInclude }>

export function serializeStudent(student: StudentWithRelations) {
  return {
    id: student.id,
    userId: student.userId,
    admissionNo: student.admissionNo,
    name: student.user.name,
    email: student.user.email,
    username: student.user.username,
    phone: student.phone,
    gender: student.gender,
    dob: student.dob ? student.dob.toISOString().slice(0, 10) : null,
    guardianName: student.guardianName,
    guardianPhone: student.guardianPhone,
    guardianEmail: student.guardianEmail,
    status: student.status,
    mustChangePassword: student.user.mustChangePassword,
    classArm: {
      id: student.classArm.id,
      level: student.classArm.level,
      arm: student.classArm.arm,
      label: `${student.classArm.level} ${student.classArm.arm}`,
    },
    createdAt: student.createdAt,
  }
}

async function getStudentOrThrow(schoolId: string, studentId: string) {
  const student = await prisma.studentProfile.findFirst({
    where: { id: studentId, schoolId },
    include: studentInclude,
  })
  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found')
  }
  return student
}

async function assertClassArm(schoolId: string, classArmId: string): Promise<void> {
  const classArm = await prisma.classArm.findFirst({
    where: { id: classArmId, schoolId },
    select: { id: true },
  })
  if (!classArm) {
    throw new AppError(404, 'CLASS_ARM_NOT_FOUND', 'Class arm not found')
  }
}

async function assertUniqueAdmissionNo(
  schoolId: string,
  admissionNo: string,
  excludeStudentId?: string,
): Promise<void> {
  const existing = await prisma.studentProfile.findUnique({
    where: { schoolId_admissionNo: { schoolId, admissionNo } },
    select: { id: true },
  })
  if (existing && existing.id !== excludeStudentId) {
    throw new AppError(409, 'ADMISSION_NO_TAKEN', 'A student with that admission number already exists')
  }
}

async function assertUniquePhone(
  schoolId: string,
  phone: string,
  excludeStudentId?: string,
): Promise<void> {
  const existing = await prisma.studentProfile.findUnique({
    where: { schoolId_phone: { schoolId, phone } },
    select: { id: true },
  })
  if (existing && existing.id !== excludeStudentId) {
    throw new AppError(
      409,
      'STUDENT_PHONE_TAKEN',
      'A student with that phone number already exists in this school',
    )
  }
}

export async function listStudents(schoolId: string, query: StudentListQuery) {
  const search = query.search?.trim()
  const where: Prisma.StudentProfileWhereInput = {
    schoolId,
    ...(query.classArmId ? { classArmId: query.classArmId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(search
      ? {
          OR: [
            { admissionNo: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
            { user: { name: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  }

  const students = await prisma.studentProfile.findMany({
    where,
    include: studentInclude,
    orderBy: [{ classArm: { level: 'asc' } }, { classArm: { arm: 'asc' } }, { admissionNo: 'asc' }],
  })
  return students.map(serializeStudent)
}

export async function createStudent(
  schoolId: string,
  actorUserId: string,
  input: CreateStudentInput,
) {
  const admissionNo = normalizeAdmissionNo(input.admissionNo)
  const phone = normalizePhone(input.phone)!
  const guardianPhone = input.guardianPhone ? normalizePhone(input.guardianPhone) : null

  await assertClassArm(schoolId, input.classArmId)
  await assertUniqueAdmissionNo(schoolId, admissionNo)
  await assertUniquePhone(schoolId, phone)

  if (input.email) {
    const existingEmail = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    })
    if (existingEmail) {
      throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists')
    }
  }

  const passwordHash = await hashPassword(phone)

  try {
    const student = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username: admissionNo,
          name: input.name,
          email: input.email ?? null,
          phone,
          passwordHash,
          mustChangePassword: true,
        },
        select: { id: true },
      })

      const profile = await tx.studentProfile.create({
        data: {
          schoolId,
          userId: user.id,
          admissionNo,
          classArmId: input.classArmId,
          phone,
          gender: input.gender ?? null,
          dob: input.dob ?? null,
          guardianName: input.guardianName ?? null,
          guardianPhone,
          guardianEmail: input.guardianEmail ?? null,
        },
        include: studentInclude,
      })

      await tx.membership.create({
        data: { userId: user.id, schoolId, role: 'STUDENT' },
      })

      await recordAudit(tx, {
        schoolId,
        actorUserId,
        action: 'student.created',
        targetType: 'StudentProfile',
        targetId: profile.id,
        metadata: { admissionNo },
      })

      return profile
    })

    return serializeStudent(student)
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const target = Array.isArray(error.meta?.target)
        ? error.meta.target.join(',')
        : String(error.meta?.target ?? '')
      if (target.includes('admissionNo')) {
        throw new AppError(409, 'ADMISSION_NO_TAKEN', 'A student with that admission number already exists')
      }
      if (target.includes('phone')) {
        throw new AppError(
          409,
          'STUDENT_PHONE_TAKEN',
          'A student with that phone number already exists in this school',
        )
      }
      if (target.includes('email')) {
        throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists')
      }
      throw new AppError(409, 'CONFLICT', 'Student could not be created')
    }
    throw error
  }
}

export async function updateStudent(
  schoolId: string,
  actorUserId: string,
  studentId: string,
  input: UpdateStudentInput,
) {
  const existing = await getStudentOrThrow(schoolId, studentId)

  if (input.classArmId !== undefined) {
    await assertClassArm(schoolId, input.classArmId)
  }

  const admissionNo =
    input.admissionNo !== undefined ? normalizeAdmissionNo(input.admissionNo) : undefined
  if (admissionNo !== undefined) {
    await assertUniqueAdmissionNo(schoolId, admissionNo, studentId)
  }

  const phone = input.phone !== undefined ? normalizePhone(input.phone)! : undefined
  if (phone !== undefined) {
    await assertUniquePhone(schoolId, phone, studentId)
  }

  if (input.email) {
    const emailUser = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    })
    if (emailUser && emailUser.id !== existing.userId) {
      throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists')
    }
  }

  const guardianPhone =
    input.guardianPhone !== undefined
      ? input.guardianPhone
        ? normalizePhone(input.guardianPhone)
        : null
      : undefined
  const guardianEmail =
    input.guardianEmail !== undefined ? input.guardianEmail?.toLowerCase() ?? null : undefined

  const changedFields: string[] = []
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) changedFields.push(key)
  }

  const student = await prisma.$transaction(async (tx) => {
    const userData: Prisma.UserUpdateInput = {}
    if (input.name !== undefined) userData.name = input.name
    if (admissionNo !== undefined) userData.username = admissionNo
    if (phone !== undefined) userData.phone = phone
    if (input.email !== undefined) userData.email = input.email
    if (Object.keys(userData).length > 0) {
      await tx.user.update({ where: { id: existing.userId }, data: userData })
    }

    const profile = await tx.studentProfile.update({
      where: { id: studentId },
      data: {
        ...(admissionNo !== undefined ? { admissionNo } : {}),
        ...(input.classArmId !== undefined ? { classArmId: input.classArmId } : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(input.gender !== undefined ? { gender: input.gender ?? null } : {}),
        ...(input.dob !== undefined ? { dob: input.dob ?? null } : {}),
        ...(input.guardianName !== undefined ? { guardianName: input.guardianName ?? null } : {}),
        ...(guardianPhone !== undefined ? { guardianPhone: guardianPhone ?? null } : {}),
        ...(guardianEmail !== undefined ? { guardianEmail: guardianEmail ?? null } : {}),
      },
      include: studentInclude,
    })

    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'student.updated',
      targetType: 'StudentProfile',
      targetId: studentId,
      metadata: { fields: changedFields },
    })

    return profile
  })

  return serializeStudent(student)
}

export async function setStudentStatus(
  schoolId: string,
  actorUserId: string,
  studentId: string,
  status: 'ACTIVE' | 'INACTIVE',
) {
  const existing = await getStudentOrThrow(schoolId, studentId)

  const student = await prisma.$transaction(async (tx) => {
    const profile = await tx.studentProfile.update({
      where: { id: studentId },
      data: { status },
      include: studentInclude,
    })
    await tx.membership.updateMany({
      where: { userId: existing.userId, schoolId, role: 'STUDENT' },
      data: { status: status === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED' },
    })
    if (status === 'INACTIVE') {
      await tx.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
    }
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'student.status_changed',
      targetType: 'StudentProfile',
      targetId: studentId,
      metadata: { status },
    })
    return profile
  })

  return serializeStudent(student)
}

export async function resetStudentPassword(
  schoolId: string,
  actorUserId: string,
  studentId: string,
) {
  const student = await getStudentOrThrow(schoolId, studentId)
  const passwordHash = await hashPassword(student.phone)

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: student.userId },
      data: { passwordHash, mustChangePassword: true },
    })
    await tx.refreshToken.updateMany({
      where: { userId: student.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'student.password_reset',
      targetType: 'User',
      targetId: student.userId,
      metadata: { studentId, admissionNo: student.admissionNo },
    })
  })

  return {
    message: 'Password reset to the student phone number',
    mustChangePassword: true,
  }
}

export async function getStudentCredentials(
  schoolId: string,
  actorUserId: string,
  query: CredentialQuery,
) {
  const students = await prisma.studentProfile.findMany({
    where: {
      schoolId,
      status: 'ACTIVE',
      ...(query.classArmId ? { classArmId: query.classArmId } : {}),
    },
    include: studentInclude,
    orderBy: [{ classArm: { level: 'asc' } }, { classArm: { arm: 'asc' } }, { admissionNo: 'asc' }],
  })

  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'student.credentials_viewed',
    targetType: 'School',
    targetId: schoolId,
    metadata: { count: students.length, classArmId: query.classArmId ?? null },
  })

  return students.map(serializeStudent)
}
