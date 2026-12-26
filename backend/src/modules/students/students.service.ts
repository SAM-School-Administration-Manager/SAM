import type { ClassArm, Prisma } from '@prisma/client'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import {
  buildInitialPassword,
  MAX_INITIAL_PASSWORD_LENGTH,
  MIN_INITIAL_PASSWORD_LENGTH,
  PASSWORD_RECIPE_FIELD_LABELS,
  PASSWORD_RECIPE_FIELDS,
  type PasswordRecipeField,
  type PasswordRecipeSource,
} from '../../lib/passwordRecipe.js'
import { hashPassword } from '../../lib/password.js'
import { normalizePhone } from '../../lib/phone.js'
import { prisma } from '../../lib/prisma.js'
import { buildImportTemplateWorkbook, parseStudentImportWorkbook } from '../../lib/studentExcel.js'
import { assertStudentLimit } from '../billing/limits.service.js'
import type {
  CommitImportInput,
  CreateStudentInput,
  ImportRowInput,
  PasswordFieldsInput,
  StudentListQuery,
  UpdateStudentInput,
  UpdateStudentStatusInput,
} from './students.schemas.js'

const studentInclude = {
  user: {
    select: { id: true, name: true, email: true, phone: true, username: true },
  },
  classArm: { select: { id: true, level: true, arm: true } },
  importJob: { select: { id: true, fileName: true } },
} as const

type StudentWithRelations = Prisma.StudentProfileGetPayload<{ include: typeof studentInclude }>

function parsePasswordFields(value: Prisma.JsonValue): PasswordRecipeField[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (item): item is PasswordRecipeField =>
      typeof item === 'string' && (PASSWORD_RECIPE_FIELDS as readonly string[]).includes(item),
  )
}

function classLabelOf(classArm: { level: string; arm: string } | null): string | null {
  if (!classArm) return null
  return classArm.arm ? `${classArm.level} ${classArm.arm}` : classArm.level
}

function toStudentRow(student: StudentWithRelations) {
  return {
    id: student.id,
    userId: student.userId,
    admissionNo: student.admissionNo,
    fullName: student.user.name,
    email: student.user.email,
    phone: student.phone,
    gender: student.gender,
    dateOfBirth: student.dateOfBirth ? student.dateOfBirth.toISOString().slice(0, 10) : null,
    guardianName: student.guardianName,
    guardianPhone: student.guardianPhone,
    status: student.status,
    classArmId: student.classArmId,
    classArm: student.classArm,
    classLabel: classLabelOf(student.classArm),
    importJobId: student.importJobId,
    createdAt: student.createdAt,
    updatedAt: student.updatedAt,
  }
}

function recipeSourceOf(student: {
  admissionNo: string
  fullName: string
  phone: string | null
  gender: string | null
  dateOfBirth: Date | string | null
  guardianName: string | null
  guardianPhone: string | null
}): PasswordRecipeSource {
  return {
    admissionNo: student.admissionNo,
    fullName: student.fullName,
    phone: student.phone,
    gender: student.gender,
    dateOfBirth: student.dateOfBirth,
    guardianName: student.guardianName,
    guardianPhone: student.guardianPhone,
  }
}

function initialPasswordForStudent(student: StudentWithRelations): string {
  const fields = parsePasswordFields(student.initialPasswordFields)
  return buildInitialPassword(
    recipeSourceOf({
      admissionNo: student.admissionNo,
      fullName: student.user.name,
      phone: student.phone,
      gender: student.gender,
      dateOfBirth: student.dateOfBirth,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
    }),
    fields,
  )
}

function validationError(details: Array<{ path: string; message: string }>): AppError {
  return new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details)
}

function parseDateOfBirth(raw: string | null | undefined): { value: Date | null; error?: string } {
  const text = (raw ?? '').trim()
  if (!text) return { value: null }

  let year: number
  let month: number
  let day: number
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  const localMatch = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(text)
  if (isoMatch) {
    year = Number(isoMatch[1])
    month = Number(isoMatch[2])
    day = Number(isoMatch[3])
  } else if (localMatch) {
    day = Number(localMatch[1])
    month = Number(localMatch[2])
    year = Number(localMatch[3])
  } else {
    return { value: null, error: 'Use YYYY-MM-DD or DD/MM/YYYY for date of birth' }
  }

  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return { value: null, error: 'Enter a valid date of birth' }
  }
  const today = new Date()
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  if (date.getTime() > todayUtc) {
    return { value: null, error: 'Date of birth cannot be in the future' }
  }
  return { value: date }
}

function normalizeClassKey(value: string): string {
  return value.trim().toLowerCase().replace(/[/\\-]+/g, ' ').replace(/\s+/g, ' ')
}

function matchClassArm(className: string, classArms: ClassArm[]): ClassArm | null {
  const input = normalizeClassKey(className)
  const inputCompact = input.replace(/\s+/g, '')
  if (!input) return null

  for (const arm of classArms) {
    const spaced = normalizeClassKey(arm.arm ? `${arm.level} ${arm.arm}` : arm.level)
    if (spaced === input || spaced.replace(/\s+/g, '') === inputCompact) {
      return arm
    }
  }

  const levelMatches = classArms.filter((arm) => normalizeClassKey(arm.level) === input)
  if (levelMatches.length === 1) {
    return levelMatches[0]!
  }
  return null
}

export type ImportRowIssue = { field: string; message: string }

export type ValidatedImportRow = {
  rowNumber: number
  admissionNo: string
  fullName: string
  className: string
  classArmId: string | null
  classLabel: string | null
  phone: string | null
  gender: string | null
  dateOfBirth: string | null
  guardianName: string | null
  guardianPhone: string | null
  valid: boolean
  errors: ImportRowIssue[]
}

async function validateImportRows(
  schoolId: string,
  rawRows: ImportRowInput[],
  passwordFields: PasswordFieldsInput,
) {
  const [classArms, existing] = await Promise.all([
    prisma.classArm.findMany({ where: { schoolId }, orderBy: [{ level: 'asc' }, { arm: 'asc' }] }),
    prisma.studentProfile.findMany({ where: { schoolId }, select: { admissionNo: true } }),
  ])
  const existingAdmissions = new Set(existing.map((item) => item.admissionNo.trim().toLowerCase()))
  const seenAdmissions = new Map<string, number>()

  const rows: ValidatedImportRow[] = rawRows.map((raw, index) => {
    const rowNumber = raw.rowNumber ?? index + 2
    const errors: ImportRowIssue[] = []

    const admissionNo = raw.admissionNo.trim()
    const fullName = raw.fullName.trim()
    const className = raw.className.trim()

    if (!admissionNo) errors.push({ field: 'admissionNo', message: 'Admission number is required' })
    else if (admissionNo.length > 60) {
      errors.push({ field: 'admissionNo', message: 'Admission number is too long' })
    }
    if (!fullName) errors.push({ field: 'fullName', message: 'Full name is required' })
    else if (fullName.length < 2) {
      errors.push({ field: 'fullName', message: 'Full name must be at least 2 characters' })
    }
    if (!className) errors.push({ field: 'className', message: 'Class is required' })

    let classArm: ClassArm | null = null
    if (className) {
      classArm = matchClassArm(className, classArms)
      if (!classArm) {
        errors.push({
          field: 'className',
          message: `Unknown class "${className}". Create it in Academic setup first.`,
        })
      }
    }

    let phone: string | null = null
    if (raw.phone.trim()) {
      phone = normalizePhone(raw.phone)
      if (!phone) {
        errors.push({
          field: 'phone',
          message: 'Enter a valid phone number (e.g. 08012345678 or +2348012345678)',
        })
      }
    }

    let guardianPhone: string | null = null
    if (raw.guardianPhone.trim()) {
      guardianPhone = normalizePhone(raw.guardianPhone)
      if (!guardianPhone) {
        errors.push({
          field: 'guardianPhone',
          message: 'Enter a valid guardian phone number',
        })
      }
    }

    const gender = raw.gender.trim() || null
    if (gender && gender.length > 20) {
      errors.push({ field: 'gender', message: 'Gender must be at most 20 characters' })
    }
    const guardianName = raw.guardianName.trim() || null
    if (guardianName && guardianName.length > 120) {
      errors.push({ field: 'guardianName', message: 'Guardian name is too long' })
    }

    const dobResult = parseDateOfBirth(raw.dateOfBirth)
    if (dobResult.error) {
      errors.push({ field: 'dateOfBirth', message: dobResult.error })
    }
    const dateOfBirth = dobResult.value

    if (admissionNo) {
      const key = admissionNo.toLowerCase()
      if (existingAdmissions.has(key)) {
        errors.push({
          field: 'admissionNo',
          message: 'Admission number already exists in this school',
        })
      } else if (seenAdmissions.has(key)) {
        errors.push({
          field: 'admissionNo',
          message: `Duplicate Admission No (also in row ${seenAdmissions.get(key)})`,
        })
      } else {
        seenAdmissions.set(key, rowNumber)
      }
    }

    const source: PasswordRecipeSource = {
      admissionNo,
      fullName,
      phone,
      gender,
      dateOfBirth,
      guardianName,
      guardianPhone,
    }
    const missingSelected = new Set<PasswordRecipeField>()
    for (const field of passwordFields) {
      const value = buildInitialPassword(source, [field])
      if (!value && !missingSelected.has(field)) {
        missingSelected.add(field)
        errors.push({
          field: 'passwordFields',
          message: `${PASSWORD_RECIPE_FIELD_LABELS[field]} is required for the selected initial password fields`,
        })
      }
    }
    if (missingSelected.size === 0) {
      const password = buildInitialPassword(source, passwordFields)
      if (password.length < MIN_INITIAL_PASSWORD_LENGTH) {
        errors.push({
          field: 'passwordFields',
          message: `Selected fields produce a password of ${password.length} characters; use at least ${MIN_INITIAL_PASSWORD_LENGTH} characters`,
        })
      } else if (password.length > MAX_INITIAL_PASSWORD_LENGTH) {
        errors.push({
          field: 'passwordFields',
          message: `Selected fields produce a password longer than ${MAX_INITIAL_PASSWORD_LENGTH} characters`,
        })
      }
    }

    return {
      rowNumber,
      admissionNo,
      fullName,
      className,
      classArmId: classArm?.id ?? null,
      classLabel: classLabelOf(classArm),
      phone,
      gender,
      dateOfBirth: dateOfBirth ? dateOfBirth.toISOString().slice(0, 10) : null,
      guardianName,
      guardianPhone,
      valid: errors.length === 0,
      errors,
    }
  })

  const validCount = rows.filter((row) => row.valid).length
  return {
    rows,
    summary: { total: rows.length, valid: validCount, invalid: rows.length - validCount },
  }
}

async function linkPhoneChannel(
  db: Prisma.TransactionClient,
  schoolId: string,
  userId: string,
  phone: string,
) {
  const channel = await db.announcementChannel.upsert({
    where: { schoolId_type_value: { schoolId, type: 'SMS', value: phone } },
    create: { schoolId, type: 'SMS', value: phone },
    update: {},
  })
  await db.channelLink.upsert({
    where: { channelId_userId: { channelId: channel.id, userId } },
    create: { channelId: channel.id, userId, relationship: 'SELF' },
    update: {},
  })
}

export async function getImportTemplate(): Promise<Buffer> {
  return buildImportTemplateWorkbook()
}

export async function validateImportUpload(
  schoolId: string,
  buffer: Buffer,
  passwordFields: PasswordFieldsInput,
) {
  const parsed = await parseStudentImportWorkbook(buffer)
  return validateImportRows(schoolId, parsed, passwordFields)
}

export async function commitImport(
  schoolId: string,
  actorUserId: string,
  input: CommitImportInput,
) {
  const validated = await validateImportRows(schoolId, input.rows, input.passwordFields)
  const invalidRows = validated.rows.filter((row) => !row.valid)
  if (invalidRows.length > 0) {
    throw new AppError(
      400,
      'IMPORT_VALIDATION_FAILED',
      'Fix row errors before importing students',
      invalidRows.flatMap((row) =>
        row.errors.map((issue) => ({
          path: `rows.${row.rowNumber - 1}.${issue.field}`,
          message: `Row ${row.rowNumber}: ${issue.message}`,
        })),
      ),
    )
  }

  await assertStudentLimit(schoolId, validated.rows.length)

  const prepared: Array<{
    row: ValidatedImportRow
    passwordHash: string
  }> = []
  for (const row of validated.rows) {
    const initialPassword = buildInitialPassword(
      recipeSourceOf({
        admissionNo: row.admissionNo,
        fullName: row.fullName,
        phone: row.phone,
        gender: row.gender,
        dateOfBirth: row.dateOfBirth,
        guardianName: row.guardianName,
        guardianPhone: row.guardianPhone,
      }),
      input.passwordFields,
    )
    prepared.push({ row, passwordHash: await hashPassword(initialPassword) })
  }

  return prisma.$transaction(async (tx) => {
    const job = await tx.importJob.create({
      data: {
        schoolId,
        createdById: actorUserId,
        type: 'STUDENTS',
        fileName: input.fileName ?? null,
        status: 'PENDING',
      },
    })

    for (const { row, passwordHash } of prepared) {
      const user = await tx.user.create({
        data: {
          name: row.fullName,
          username: row.admissionNo,
          phone: row.phone,
          passwordHash,
          mustChangePassword: true,
        },
        select: { id: true },
      })
      await tx.studentProfile.create({
        data: {
          schoolId,
          userId: user.id,
          importJobId: job.id,
          admissionNo: row.admissionNo,
          classArmId: row.classArmId,
          phone: row.phone,
          gender: row.gender,
          dateOfBirth: row.dateOfBirth ? new Date(`${row.dateOfBirth}T00:00:00.000Z`) : null,
          guardianName: row.guardianName,
          guardianPhone: row.guardianPhone,
          initialPasswordFields: input.passwordFields,
        },
      })
      await tx.membership.create({
        data: { userId: user.id, schoolId, role: 'STUDENT', status: 'ACTIVE' },
      })
      if (row.phone) {
        await linkPhoneChannel(tx, schoolId, user.id, row.phone)
      }
    }

    const report: Prisma.InputJsonValue = {
      fileName: input.fileName ?? null,
      passwordFields: input.passwordFields,
      totalRows: validated.rows.length,
      importedCount: validated.rows.length,
    }
    const completedJob = await tx.importJob.update({
      where: { id: job.id },
      data: { status: 'COMPLETED', completedAt: new Date(), report },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'students.imported',
      targetType: 'ImportJob',
      targetId: job.id,
      metadata: { importedCount: validated.rows.length, fileName: input.fileName ?? null },
    })
    return { jobId: completedJob.id, importedCount: validated.rows.length }
  })
}

export async function listStudents(schoolId: string, filters: StudentListQuery) {
  const where: Prisma.StudentProfileWhereInput = {
    schoolId,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.classArmId ? { classArmId: filters.classArmId } : {}),
    ...(filters.search
      ? {
          OR: [
            { admissionNo: { contains: filters.search, mode: 'insensitive' } },
            { user: { name: { contains: filters.search, mode: 'insensitive' } } },
            { phone: { contains: filters.search } },
          ],
        }
      : {}),
  }
  const students = await prisma.studentProfile.findMany({
    where,
    include: studentInclude,
    orderBy: { admissionNo: 'asc' },
  })
  return students.map(toStudentRow)
}

async function ensureClassArm(schoolId: string, classArmId: string | null | undefined) {
  if (classArmId === undefined || classArmId === null) return
  const classArm = await prisma.classArm.findFirst({
    where: { id: classArmId, schoolId },
    select: { id: true },
  })
  if (!classArm) {
    throw validationError([{ path: 'classArmId', message: 'Class not found in this school' }])
  }
}

async function assertAdmissionAvailable(
  schoolId: string,
  admissionNo: string,
  excludeStudentId?: string,
) {
  const existing = await prisma.studentProfile.findFirst({
    where: {
      schoolId,
      admissionNo: { equals: admissionNo, mode: 'insensitive' },
      ...(excludeStudentId ? { id: { not: excludeStudentId } } : {}),
    },
    select: { id: true },
  })
  if (existing) {
    throw validationError([
      { path: 'admissionNo', message: 'Admission number already exists in this school' },
    ])
  }
}

function normalizeOptionalPhone(raw: string | undefined, path: string) {
  if (raw === undefined) return undefined
  const trimmed = raw.trim()
  if (!trimmed) return null
  const phone = normalizePhone(trimmed)
  if (!phone) {
    throw validationError([
      { path, message: 'Enter a valid phone number (e.g. 08012345678 or +2348012345678)' },
    ])
  }
  return phone
}

function validateRecipePassword(
  source: PasswordRecipeSource,
  fields: PasswordRecipeField[],
): string {
  const details: Array<{ path: string; message: string }> = []
  for (const field of fields) {
    if (!buildInitialPassword(source, [field])) {
      details.push({
        path: 'passwordFields',
        message: `${PASSWORD_RECIPE_FIELD_LABELS[field]} is required for the selected initial password fields`,
      })
    }
  }
  const password = buildInitialPassword(source, fields)
  if (details.length === 0) {
    if (password.length < MIN_INITIAL_PASSWORD_LENGTH) {
      details.push({
        path: 'passwordFields',
        message: `Selected fields produce a password of ${password.length} characters; use at least ${MIN_INITIAL_PASSWORD_LENGTH} characters`,
      })
    } else if (password.length > MAX_INITIAL_PASSWORD_LENGTH) {
      details.push({
        path: 'passwordFields',
        message: `Selected fields produce a password longer than ${MAX_INITIAL_PASSWORD_LENGTH} characters`,
      })
    }
  }
  if (details.length > 0) throw validationError(details)
  return password
}

export async function createStudent(
  schoolId: string,
  actorUserId: string,
  input: CreateStudentInput,
) {
  const admissionNo = input.admissionNo.trim()
  const fullName = input.fullName.trim()
  await ensureClassArm(schoolId, input.classArmId)
  await assertAdmissionAvailable(schoolId, admissionNo)

  const phone = normalizeOptionalPhone(input.phone, 'phone') ?? null
  const guardianPhone = normalizeOptionalPhone(input.guardianPhone, 'guardianPhone') ?? null
  const dobResult = parseDateOfBirth(input.dateOfBirth)
  if (dobResult.error) {
    throw validationError([{ path: 'dateOfBirth', message: dobResult.error }])
  }
  const dateOfBirth = dobResult.value
  const gender = input.gender?.trim() || null
  const guardianName = input.guardianName?.trim() || null

  const source = recipeSourceOf({
    admissionNo,
    fullName,
    phone,
    gender,
    dateOfBirth,
    guardianName,
    guardianPhone,
  })
  const initialPassword = validateRecipePassword(source, input.passwordFields)
  await assertStudentLimit(schoolId, 1)
  const passwordHash = await hashPassword(initialPassword)

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: fullName,
        username: admissionNo,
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
        classArmId: input.classArmId ?? null,
        phone,
        gender,
        dateOfBirth,
        guardianName,
        guardianPhone,
        initialPasswordFields: input.passwordFields,
      },
      include: studentInclude,
    })
    await tx.membership.create({
      data: { userId: user.id, schoolId, role: 'STUDENT', status: 'ACTIVE' },
    })
    if (phone) {
      await linkPhoneChannel(tx, schoolId, user.id, phone)
    }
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

  return { student: toStudentRow(created), initialPassword }
}

export async function updateStudent(
  schoolId: string,
  actorUserId: string,
  studentId: string,
  input: UpdateStudentInput,
) {
  const existing = await prisma.studentProfile.findFirst({
    where: { id: studentId, schoolId },
    include: studentInclude,
  })
  if (!existing) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found')
  }

  const admissionNo = input.admissionNo !== undefined ? input.admissionNo.trim() : existing.admissionNo
  const fullName = input.fullName !== undefined ? input.fullName.trim() : existing.user.name
  if (input.admissionNo !== undefined && admissionNo.toLowerCase() !== existing.admissionNo.toLowerCase()) {
    await assertAdmissionAvailable(schoolId, admissionNo, existing.id)
  }
  if (input.classArmId !== undefined) {
    await ensureClassArm(schoolId, input.classArmId)
  }

  const phone = input.phone !== undefined ? normalizeOptionalPhone(input.phone, 'phone') ?? null : existing.phone
  const guardianPhone =
    input.guardianPhone !== undefined
      ? normalizeOptionalPhone(input.guardianPhone, 'guardianPhone') ?? null
      : existing.guardianPhone
  let dateOfBirth = existing.dateOfBirth
  if (input.dateOfBirth !== undefined) {
    const dobResult = parseDateOfBirth(input.dateOfBirth)
    if (dobResult.error) {
      throw validationError([{ path: 'dateOfBirth', message: dobResult.error }])
    }
    dateOfBirth = dobResult.value
  }
  const gender = input.gender !== undefined ? input.gender.trim() || null : existing.gender
  const guardianName =
    input.guardianName !== undefined ? input.guardianName.trim() || null : existing.guardianName

  const fields = parsePasswordFields(existing.initialPasswordFields)
  if (fields.length > 0) {
    validateRecipePassword(
      recipeSourceOf({
        admissionNo,
        fullName,
        phone,
        gender,
        dateOfBirth,
        guardianName,
        guardianPhone,
      }),
      fields,
    )
  }

  const changedFields: string[] = []
  for (const key of Object.keys(input) as Array<keyof UpdateStudentInput>) {
    changedFields.push(key)
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: existing.userId },
      data: {
        ...(input.fullName !== undefined ? { name: fullName } : {}),
        ...(input.admissionNo !== undefined ? { username: admissionNo } : {}),
        ...(input.phone !== undefined ? { phone } : {}),
      },
    })
    const profile = await tx.studentProfile.update({
      where: { id: existing.id },
      data: {
        ...(input.admissionNo !== undefined ? { admissionNo } : {}),
        ...(input.classArmId !== undefined ? { classArmId: input.classArmId } : {}),
        ...(input.phone !== undefined ? { phone } : {}),
        ...(input.gender !== undefined ? { gender } : {}),
        ...(input.dateOfBirth !== undefined ? { dateOfBirth } : {}),
        ...(input.guardianName !== undefined ? { guardianName } : {}),
        ...(input.guardianPhone !== undefined ? { guardianPhone } : {}),
      },
      include: studentInclude,
    })
    if (input.status && input.status !== existing.status) {
      await applyStatusChange(tx, schoolId, actorUserId, existing, input.status)
    }
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'student.updated',
      targetType: 'StudentProfile',
      targetId: existing.id,
      metadata: { fields: changedFields },
    })
    return profile
  })

  return toStudentRow(updated)
}

async function applyStatusChange(
  tx: Prisma.TransactionClient,
  schoolId: string,
  actorUserId: string,
  student: StudentWithRelations,
  status: 'ACTIVE' | 'INACTIVE',
) {
  await tx.studentProfile.update({ where: { id: student.id }, data: { status } })
  await tx.membership.updateMany({
    where: { userId: student.userId, schoolId },
    data: { status: status === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED' },
  })
  if (status === 'INACTIVE') {
    await tx.refreshToken.updateMany({
      where: { userId: student.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
  }
  await recordAudit(tx, {
    schoolId,
    actorUserId,
    action: status === 'ACTIVE' ? 'student.reactivated' : 'student.deactivated',
    targetType: 'StudentProfile',
    targetId: student.id,
  })
}

export async function setStudentStatus(
  schoolId: string,
  actorUserId: string,
  studentId: string,
  input: UpdateStudentStatusInput,
) {
  const existing = await prisma.studentProfile.findFirst({
    where: { id: studentId, schoolId },
    include: studentInclude,
  })
  if (!existing) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found')
  }
  if (existing.status === input.status) {
    return toStudentRow(existing)
  }
  const updated = await prisma.$transaction(async (tx) => {
    await applyStatusChange(tx, schoolId, actorUserId, existing, input.status)
    return tx.studentProfile.findUniqueOrThrow({
      where: { id: existing.id },
      include: studentInclude,
    })
  })
  return toStudentRow(updated)
}

async function buildCredentialRows(schoolId: string, jobId?: string) {
  if (jobId) {
    const job = await prisma.importJob.findFirst({
      where: { id: jobId, schoolId },
      select: { id: true },
    })
    if (!job) {
      throw new AppError(404, 'IMPORT_JOB_NOT_FOUND', 'Import job not found')
    }
  }
  const students = await prisma.studentProfile.findMany({
    where: { schoolId, ...(jobId ? { importJobId: jobId } : {}) },
    include: studentInclude,
    orderBy: { admissionNo: 'asc' },
  })
  return students.map((student) => ({
    studentId: student.id,
    admissionNo: student.admissionNo,
    fullName: student.user.name,
    classLabel: classLabelOf(student.classArm),
    phone: student.phone,
    initialPassword: initialPasswordForStudent(student),
    status: student.status,
  }))
}

export async function listCredentials(
  schoolId: string,
  actorUserId: string,
  jobId?: string,
) {
  const credentials = await buildCredentialRows(schoolId, jobId)
  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'students.credentials_viewed',
    targetType: jobId ? 'ImportJob' : 'School',
    targetId: jobId ?? schoolId,
    metadata: { count: credentials.length, ...(jobId ? { jobId } : {}) },
  })
  return { credentials }
}

export async function getStudentCredentials(
  schoolId: string,
  actorUserId: string,
  studentId: string,
) {
  const student = await prisma.studentProfile.findFirst({
    where: { id: studentId, schoolId },
    include: studentInclude,
  })
  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found')
  }
  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'student.credentials_viewed',
    targetType: 'StudentProfile',
    targetId: student.id,
  })
  return {
    studentId: student.id,
    admissionNo: student.admissionNo,
    fullName: student.user.name,
    classLabel: classLabelOf(student.classArm),
    phone: student.phone,
    initialPassword: initialPasswordForStudent(student),
  }
}

export async function exportCredentialsExcel(
  schoolId: string,
  actorUserId: string,
  jobId?: string,
): Promise<{ buffer: Buffer; fileName: string }> {
  const credentials = await buildCredentialRows(schoolId, jobId)
  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'students.credentials_exported',
    targetType: jobId ? 'ImportJob' : 'School',
    targetId: jobId ?? schoolId,
    metadata: { count: credentials.length, ...(jobId ? { jobId } : {}) },
  })

  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'SAM'
  workbook.title = 'Student credential slips'
  const sheet = workbook.addWorksheet('Credentials')
  sheet.columns = [
    { header: 'Admission No', key: 'admissionNo', width: 20 },
    { header: 'Full Name', key: 'fullName', width: 30 },
    { header: 'Class', key: 'classLabel', width: 18 },
    { header: 'Phone', key: 'phone', width: 18 },
    { header: 'Initial Password', key: 'initialPassword', width: 24 },
    { header: 'Note', key: 'note', width: 50 },
  ]
  sheet.getRow(1).font = { bold: true }
  for (const row of credentials) {
    sheet.addRow({
      admissionNo: row.admissionNo,
      fullName: row.fullName,
      classLabel: row.classLabel ?? '',
      phone: row.phone ?? '',
      initialPassword: row.initialPassword,
      note: 'Student must change this password and verify an announcement channel on first login.',
    })
  }
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
  return {
    buffer,
    fileName: `student-credentials-${new Date().toISOString().slice(0, 10)}.xlsx`,
  }
}

export async function exportStudentsExcel(schoolId: string, actorUserId: string) {
  const students = await prisma.studentProfile.findMany({
    where: { schoolId },
    include: {
      user: { select: { name: true } },
      classArm: { select: { level: true, arm: true } },
    },
    orderBy: [{ admissionNo: 'asc' }],
  })

  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'SAM'
  workbook.title = 'Students'
  const sheet = workbook.addWorksheet('Students')
  sheet.columns = [
    { header: 'Admission No', key: 'admissionNo', width: 18 },
    { header: 'Full Name', key: 'fullName', width: 30 },
    { header: 'Class', key: 'className', width: 18 },
    { header: 'Gender', key: 'gender', width: 12 },
    { header: 'Date of Birth', key: 'dateOfBirth', width: 16 },
    { header: 'Phone', key: 'phone', width: 18 },
    { header: 'Guardian Name', key: 'guardianName', width: 24 },
    { header: 'Guardian Phone', key: 'guardianPhone', width: 18 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Created At', key: 'createdAt', width: 22 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  for (const student of students) {
    sheet.addRow({
      admissionNo: student.admissionNo,
      fullName: student.user.name,
      className: classLabelOf(student.classArm) ?? '',
      gender: student.gender ?? '',
      dateOfBirth: student.dateOfBirth ? student.dateOfBirth.toISOString().slice(0, 10) : '',
      phone: student.phone ?? '',
      guardianName: student.guardianName ?? '',
      guardianPhone: student.guardianPhone ?? '',
      status: student.status,
      createdAt: student.createdAt.toISOString(),
    })
  }

  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'students.exported',
    targetType: 'School',
    targetId: schoolId,
    metadata: { count: students.length },
  })

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
  return { buffer, fileName: 'students.xlsx' }
}

export async function resetStudentPassword(
  schoolId: string,
  actorUserId: string,
  studentId: string,
) {
  const student = await prisma.studentProfile.findFirst({
    where: { id: studentId, schoolId },
    include: studentInclude,
  })
  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found')
  }
  const temporaryPassword = initialPasswordForStudent(student)
  if (temporaryPassword.length < MIN_INITIAL_PASSWORD_LENGTH) {
    throw new AppError(
      400,
      'RESET_NOT_AVAILABLE',
      'This student does not have a valid initial password recipe',
    )
  }
  const passwordHash = await hashPassword(temporaryPassword)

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
      targetType: 'StudentProfile',
      targetId: student.id,
      metadata: { admissionNo: student.admissionNo },
    })
  })

  return { message: 'Password reset to the initial password recipe', temporaryPassword }
}
