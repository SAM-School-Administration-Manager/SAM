import crypto from 'node:crypto'
import { Prisma, type PrismaClient } from '@prisma/client'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import {
  buildInitialPassword,
  MAX_INITIAL_PASSWORD_LENGTH,
  MIN_INITIAL_PASSWORD_LENGTH,
  PASSWORD_RECIPE_FIELD_LABELS,
  type PasswordRecipeField,
  type PasswordRecipeSource,
} from '../../lib/passwordRecipe.js'
import { hashPassword } from '../../lib/password.js'
import { normalizePhone } from '../../lib/phone.js'
import { prisma } from '../../lib/prisma.js'
import { getEffectiveModules } from '../../lib/schoolModules.js'
import { resolveSchoolByHost } from '../site/site.service.js'
import { assertStudentLimit } from '../billing/limits.service.js'
import type {
  AcceptAdmissionInput,
  AdmissionListQuery,
  AdmissionStatusInput,
  PublicAdmissionInput,
  UpdateAdmissionInput,
} from './admissions.schemas.js'

type Db = Prisma.TransactionClient | PrismaClient

const applicationInclude = {
  session: { select: { id: true, name: true, type: true } },
  classApplied: { select: { id: true, sessionId: true, level: true, arm: true } },
  reviewedBy: { select: { id: true, name: true } },
  convertedStudent: {
    select: { id: true, userId: true, admissionNo: true, user: { select: { name: true } } },
  },
} as const

type ApplicationWithRelations = Prisma.AdmissionApplicationGetPayload<{
  include: typeof applicationInclude
}>

const ALLOWED_TRANSITIONS: Record<AdmissionStatusInput, readonly AdmissionStatusInput[]> = {
  NEW: ['UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'WAITLISTED'],
  UNDER_REVIEW: ['ACCEPTED', 'REJECTED', 'WAITLISTED'],
  WAITLISTED: ['UNDER_REVIEW', 'ACCEPTED', 'REJECTED'],
  ACCEPTED: [],
  REJECTED: [],
}

const ACCEPTABLE_STATUSES = ['NEW', 'UNDER_REVIEW', 'WAITLISTED'] as const

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : []
}

function normalizeEmails(values: string[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => value.trim().toLowerCase())
        .filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)),
    ),
  )
}

function validationError(details: Array<{ path: string; message: string }>): AppError {
  return new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details)
}

function formatClassLabel(level: string, arm: string): string {
  return arm ? `${level} ${arm}` : level
}

function parseDateOfBirth(raw: string | null | undefined): { value: Date | null; error?: string } {
  const text = (raw ?? '').trim()
  if (!text) return { value: null }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return { value: null, error: 'Use YYYY-MM-DD for date of birth' }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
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

function collectOptionalPhone(
  raw: string | undefined,
  path: string,
  issues: Array<{ path: string; message: string }>,
): string | null {
  if (raw === undefined || !raw.trim()) return null
  const phone = normalizePhone(raw.trim())
  if (!phone) {
    issues.push({
      path,
      message: 'Enter a valid phone number (e.g. 08012345678 or +2348012345678)',
    })
    return null
  }
  return phone
}

function serializeApplication(application: ApplicationWithRelations) {
  return {
    id: application.id,
    schoolId: application.schoolId,
    applicantName: application.applicantName,
    applicantEmail: application.applicantEmail,
    applicantPhone: application.applicantPhone,
    guardianName: application.guardianName,
    guardianPhone: application.guardianPhone,
    dateOfBirth: application.dateOfBirth ? application.dateOfBirth.toISOString().slice(0, 10) : null,
    gender: application.gender,
    address: application.address,
    sessionId: application.sessionId,
    session: application.session,
    classAppliedId: application.classAppliedId,
    classApplied: application.classApplied
      ? {
          ...application.classApplied,
          label: formatClassLabel(application.classApplied.level, application.classApplied.arm),
        }
      : null,
    answers: asRecord(application.answers),
    status: application.status,
    notes: application.notes,
    reviewedById: application.reviewedById,
    reviewedBy: application.reviewedBy,
    reviewedAt: application.reviewedAt,
    convertedStudentId: application.convertedStudentId,
    convertedStudent: application.convertedStudent
      ? {
          id: application.convertedStudent.id,
          userId: application.convertedStudent.userId,
          admissionNo: application.convertedStudent.admissionNo,
          name: application.convertedStudent.user.name,
        }
      : null,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
  }
}

async function getApplicationForSchool(schoolId: string, applicationId: string) {
  const application = await prisma.admissionApplication.findFirst({
    where: { id: applicationId, schoolId },
    include: applicationInclude,
  })
  if (!application) {
    throw new AppError(404, 'APPLICATION_NOT_FOUND', 'Application not found')
  }
  return application
}

async function assertClassArm(
  schoolId: string,
  classArmId: string | null | undefined,
  sessionId?: string | null,
  path = 'classAppliedId',
) {
  if (classArmId === undefined || classArmId === null) return null
  const classArm = await prisma.classArm.findFirst({
    where: { id: classArmId, schoolId },
    select: { id: true, sessionId: true, level: true, arm: true },
  })
  if (!classArm) {
    throw validationError([{ path, message: 'Class not found in this school' }])
  }
  if (sessionId && classArm.sessionId !== sessionId) {
    throw validationError([{ path, message: 'Class does not belong to the selected session' }])
  }
  return classArm
}

async function assertSession(schoolId: string, sessionId: string) {
  const session = await prisma.academicSession.findFirst({
    where: { id: sessionId, schoolId },
    select: { id: true, name: true, type: true },
  })
  if (!session) {
    throw validationError([{ path: 'sessionId', message: 'Session not found in this school' }])
  }
  return session
}

async function linkPhoneChannel(
  db: Db,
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

type PublicAdmissionSchool = {
  id: string
  name: string
  slug: string
  status: string
  settings: Prisma.JsonValue
}

export async function resolvePublicAdmissionSchool(
  input: Partial<Pick<PublicAdmissionInput, 'host' | 'schoolSlug'>>,
  fallbackHost?: string | null,
): Promise<PublicAdmissionSchool> {
  const school = input.host
    ? await resolveSchoolByHost(input.host)
    : input.schoolSlug
      ? await prisma.school.findUnique({
          where: { slug: input.schoolSlug },
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            settings: true,
          },
        })
      : await resolveSchoolByHost(fallbackHost)

  if (
    !school ||
    school.status !== 'ACTIVE' ||
    !(await getEffectiveModules(school.id)).admissions
  ) {
    throw new AppError(404, 'ADMISSIONS_UNAVAILABLE', 'Admissions are not open at this school')
  }
  return school
}

export async function validatePublicAdmissionInput(
  input: Partial<PublicAdmissionInput>,
  schoolId: string,
): Promise<{
  issues: Array<{ path: string; message: string }>
  applicantPhone: string | null
  guardianPhone: string | null
  dateOfBirth: Date | null
  classArm: { id: string; level: string; arm: string } | null
  session: { id: string; name: string; type: string } | null
}> {
  const issues: Array<{ path: string; message: string }> = []
  const applicantPhone =
    typeof input.applicantPhone === 'string'
      ? collectOptionalPhone(input.applicantPhone, 'applicantPhone', issues)
      : null
  const guardianPhone =
    typeof input.guardianPhone === 'string'
      ? collectOptionalPhone(input.guardianPhone, 'guardianPhone', issues)
      : null
  const dobResult =
    typeof input.dateOfBirth === 'string' ? parseDateOfBirth(input.dateOfBirth) : { value: null }
  if (dobResult.error) {
    issues.push({ path: 'dateOfBirth', message: dobResult.error })
  }
  const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
  let session: { id: string; name: string; type: string } | null = null
  if (!sessionId) {
    issues.push({ path: 'sessionId', message: 'Session is required' })
  } else {
    session = await prisma.academicSession.findFirst({
      where: { id: sessionId, schoolId },
      select: { id: true, name: true, type: true },
    })
    if (!session) {
      issues.push({ path: 'sessionId', message: 'Session not found in this school' })
    }
  }
  const classAppliedId = typeof input.classAppliedId === 'string' ? input.classAppliedId : null
  const classArm = classAppliedId
    ? await prisma.classArm.findFirst({
        where: { id: classAppliedId, schoolId },
        select: { id: true, sessionId: true, level: true, arm: true },
      })
    : null
  if (classAppliedId && !classArm) {
    issues.push({ path: 'classAppliedId', message: 'Class not found in this school' })
  } else if (classArm && session && classArm.sessionId !== session.id) {
    issues.push({ path: 'classAppliedId', message: 'Class does not belong to the selected session' })
  }
  const applicantEmail =
    typeof input.applicantEmail === 'string' ? input.applicantEmail.trim().toLowerCase() : ''
  if (applicantEmail) {
    const existingEmail = await prisma.user.findFirst({
      where: { email: { equals: applicantEmail, mode: 'insensitive' } },
      select: { id: true },
    })
    if (existingEmail) {
      issues.push({ path: 'applicantEmail', message: 'Email is already in use by another user' })
    }
  }
  return {
    issues,
    applicantPhone,
    guardianPhone,
    dateOfBirth: dobResult.value,
    classArm,
    session,
  }
}

export async function submitPublicAdmission(
  input: PublicAdmissionInput,
  fallbackHost?: string | null,
) {
  const school = await resolvePublicAdmissionSchool(input, fallbackHost)
  const validation = await validatePublicAdmissionInput(input, school.id)
  if (validation.issues.length > 0) {
    throw validationError(validation.issues)
  }
  const { applicantPhone, guardianPhone, dateOfBirth, classArm, session } = validation

  const answers = (input.answers ?? {}) as Prisma.InputJsonValue
  const application = await prisma.$transaction(async (tx) => {
    const created = await tx.admissionApplication.create({
      data: {
        schoolId: school.id,
        applicantName: input.applicantName,
        applicantEmail: input.applicantEmail ?? null,
        applicantPhone,
        guardianName: input.guardianName ?? null,
        guardianPhone,
        dateOfBirth,
        gender: input.gender ?? null,
        address: input.address ?? null,
        sessionId: session?.id ?? input.sessionId,
        classAppliedId: input.classAppliedId ?? null,
        answers,
        status: 'NEW',
      },
      select: { id: true, status: true, createdAt: true },
    })

    await recordAudit(tx, {
      schoolId: school.id,
      actorUserId: null,
      action: 'admissions.submitted',
      targetType: 'AdmissionApplication',
      targetId: created.id,
      metadata: { status: created.status },
    })

    const setting = await tx.schoolNotificationSetting.findUnique({
      where: { schoolId: school.id },
    })
    const settingEmails = normalizeEmails(asStringArray(setting?.mgtEmails))
    const fallbackEmails = normalizeEmails(asStringArray(asRecord(school.settings).mgtEmails))
    const mgtEmails = settingEmails.length > 0 ? settingEmails : fallbackEmails

    const classLabel = classArm ? formatClassLabel(classArm.level, classArm.arm) : null

    if (mgtEmails.length > 0) {
      const baseUrl = env.APP_URL.replace(/\/+$/, '')
      await tx.outboxMessage.createMany({
        data: mgtEmails.map((email) => ({
          schoolId: school.id,
          kind: 'ADMISSIONS_NOTIFICATION',
          provider: 'EMAIL' as const,
          recipient: email,
          subject: `[Admissions] ${school.name}: New application from ${input.applicantName}`,
          body: [
            'New admissions application received.',
            `Applicant: ${input.applicantName}`,
            `Email: ${input.applicantEmail ?? '—'}`,
            `Phone: ${applicantPhone ?? '—'}`,
            `Session: ${session?.name ?? '—'}`,
            `Class applied: ${classLabel ?? '—'}`,
            `Review in the portal: ${baseUrl}/admin/admissions`,
          ].join('\n'),
          payload: {
            applicationId: created.id,
            applicantName: input.applicantName,
            applicantEmail: input.applicantEmail ?? null,
            applicantPhone,
            sessionId: session?.id ?? input.sessionId,
            classAppliedId: input.classAppliedId ?? null,
          },
          dedupeKey: `admissions:${created.id}:mgt:${email}`,
        })),
        skipDuplicates: true,
      })
    }

    return created
  })

  return {
    application: {
      id: application.id,
      status: application.status,
      createdAt: application.createdAt,
    },
    message: 'Your application has been received.',
  }
}

export async function getPublicAdmissionsConfig(schoolSlug: string) {
  const school = await prisma.school.findUnique({
    where: { slug: schoolSlug.trim().toLowerCase() },
    select: { id: true, name: true, status: true },
  })
  if (!school || school.status !== 'ACTIVE') {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  const admissionsEnabled = (await getEffectiveModules(school.id)).admissions
  const sessions = admissionsEnabled
    ? await prisma.academicSession.findMany({
        where: { schoolId: school.id },
        select: {
          id: true,
          name: true,
          type: true,
          classArms: {
            select: { id: true, level: true, arm: true },
            orderBy: [{ level: 'asc' }, { arm: 'asc' }],
          },
        },
        orderBy: [{ startsAt: 'desc' }, { name: 'asc' }],
      })
    : []
  const classArms = sessions.flatMap((session) =>
    session.classArms.map((arm) => ({
      ...arm,
      sessionId: session.id,
      sessionName: session.name,
      label: formatClassLabel(arm.level, arm.arm),
    })),
  )
  return {
    schoolName: school.name,
    admissionsEnabled,
    sessions: sessions.map((session) => ({
      id: session.id,
      name: session.name,
      type: session.type,
      classArms: session.classArms.map((arm) => ({
        ...arm,
        label: formatClassLabel(arm.level, arm.arm),
      })),
    })),
    classArms,
  }
}

export async function listAdmissions(schoolId: string, query: AdmissionListQuery) {
  const searchFilter = query.search
    ? {
        OR: [
          { applicantName: { contains: query.search, mode: 'insensitive' as const } },
          { applicantEmail: { contains: query.search, mode: 'insensitive' as const } },
          { applicantPhone: { contains: query.search } },
          { guardianName: { contains: query.search, mode: 'insensitive' as const } },
          { guardianPhone: { contains: query.search } },
        ],
      }
    : {}

  const where: Prisma.AdmissionApplicationWhereInput = {
    schoolId,
    ...searchFilter,
    ...(query.status ? { status: query.status } : {}),
    ...(query.sessionId ? { sessionId: query.sessionId } : {}),
  }

  const [total, grouped, applications] = await Promise.all([
    prisma.admissionApplication.count({ where }),
    prisma.admissionApplication.groupBy({
      by: ['status'],
      where: { schoolId, ...searchFilter },
      _count: { _all: true },
    }),
    prisma.admissionApplication.findMany({
      where,
      include: applicationInclude,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ])

  const totals = {
    all: 0,
    NEW: 0,
    UNDER_REVIEW: 0,
    ACCEPTED: 0,
    REJECTED: 0,
    WAITLISTED: 0,
  }
  for (const row of grouped) {
    totals[row.status] = row._count._all
    totals.all += row._count._all
  }

  return {
    applications: applications.map(serializeApplication),
    totals,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
  }
}

export async function getAdmission(schoolId: string, applicationId: string) {
  return serializeApplication(await getApplicationForSchool(schoolId, applicationId))
}

export async function updateAdmission(
  schoolId: string,
  actorUserId: string,
  applicationId: string,
  input: UpdateAdmissionInput,
) {
  const existing = await getApplicationForSchool(schoolId, applicationId)
  const isTerminal = existing.status === 'ACCEPTED' || existing.status === 'REJECTED'

  if (
    input.status !== undefined &&
    input.status !== existing.status &&
    !ALLOWED_TRANSITIONS[existing.status].includes(input.status)
  ) {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Cannot move an application from ${existing.status} to ${input.status}`,
    )
  }
  if (isTerminal && input.classAppliedId !== undefined) {
    throw new AppError(409, 'APPLICATION_TERMINAL', 'Only notes can be updated on a terminal application')
  }
  const nextSessionId =
    input.sessionId !== undefined ? input.sessionId : existing.sessionId
  if (input.sessionId !== undefined) {
    await assertSession(schoolId, input.sessionId)
  }
  if (input.classAppliedId !== undefined) {
    await assertClassArm(schoolId, input.classAppliedId, nextSessionId)
  }
  if (
    input.sessionId !== undefined &&
    existing.classAppliedId &&
    input.classAppliedId === undefined
  ) {
    const classArm = await assertClassArm(schoolId, existing.classAppliedId, input.sessionId)
    if (!classArm) {
      throw validationError([
        { path: 'classAppliedId', message: 'Class does not belong to the selected session' },
      ])
    }
  }

  const statusChanged = input.status !== undefined && input.status !== existing.status
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.admissionApplication.update({
      where: { id: existing.id },
      data: {
        ...(statusChanged
          ? {
              status: input.status,
              reviewedById: actorUserId,
              reviewedAt: new Date(),
            }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {}),
        ...(input.classAppliedId !== undefined ? { classAppliedId: input.classAppliedId } : {}),
      },
      include: applicationInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'admissions.status_updated',
      targetType: 'AdmissionApplication',
      targetId: existing.id,
      metadata: {
        fromStatus: existing.status,
        toStatus: result.status,
        fields: Object.keys(input),
      },
    })
    return result
  })

  return serializeApplication(updated)
}

export async function deleteAdmission(
  schoolId: string,
  actorUserId: string,
  applicationId: string,
) {
  const existing = await getApplicationForSchool(schoolId, applicationId)
  if (existing.status === 'ACCEPTED' || existing.convertedStudentId) {
    throw new AppError(
      409,
      'APPLICATION_ACCEPTED',
      'Accepted applications cannot be deleted',
    )
  }
  await prisma.$transaction(async (tx) => {
    await tx.admissionApplication.delete({ where: { id: existing.id } })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'admissions.deleted',
      targetType: 'AdmissionApplication',
      targetId: existing.id,
      metadata: { status: existing.status, applicantName: existing.applicantName },
    })
  })
}

async function resolveAdmissionNo(schoolId: string, requested?: string): Promise<string> {
  if (requested) {
    const existing = await prisma.studentProfile.findFirst({
      where: { schoolId, admissionNo: { equals: requested, mode: 'insensitive' } },
      select: { id: true },
    })
    if (existing) {
      throw new AppError(409, 'ADMISSION_NO_TAKEN', 'Admission number already exists in this school')
    }
    return requested
  }
  const year = new Date().getUTCFullYear()
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = `ADM-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
    const existing = await prisma.studentProfile.findFirst({
      where: { schoolId, admissionNo: { equals: candidate, mode: 'insensitive' } },
      select: { id: true },
    })
    if (!existing) return candidate
  }
  throw new AppError(500, 'ADMISSION_NO_GENERATION_FAILED', 'Could not generate an admission number')
}

function resolveInitialPassword(
  application: ApplicationWithRelations,
  admissionNo: string,
  input: AcceptAdmissionInput,
): { initialPassword: string; passwordFields: PasswordRecipeField[] } {
  const source: PasswordRecipeSource = {
    admissionNo,
    fullName: application.applicantName,
    phone: application.applicantPhone,
    gender: application.gender,
    dateOfBirth: application.dateOfBirth,
    guardianName: application.guardianName,
    guardianPhone: application.guardianPhone,
  }

  if (input.initialPassword) {
    return { initialPassword: input.initialPassword, passwordFields: [] }
  }

  const fields: PasswordRecipeField[] = input.passwordFields ?? (application.applicantPhone ? ['phone'] : [])
  if (fields.length === 0) {
    throw validationError([
      {
        path: 'initialPassword',
        message:
          'Applicant phone is required to generate the initial password. Collect a phone number on the application or supply initialPassword / passwordFields.',
      },
    ])
  }
  for (const field of fields) {
    if (!buildInitialPassword(source, [field])) {
      throw validationError([
        {
          path: 'passwordFields',
          message: `${PASSWORD_RECIPE_FIELD_LABELS[field]} is missing on the application`,
        },
      ])
    }
  }
  const initialPassword = buildInitialPassword(source, fields)
  if (initialPassword.length < MIN_INITIAL_PASSWORD_LENGTH) {
    throw validationError([
      {
        path: 'passwordFields',
        message: `Initial password must be at least ${MIN_INITIAL_PASSWORD_LENGTH} characters`,
      },
    ])
  }
  if (initialPassword.length > MAX_INITIAL_PASSWORD_LENGTH) {
    throw validationError([
      {
        path: 'passwordFields',
        message: `Initial password must be at most ${MAX_INITIAL_PASSWORD_LENGTH} characters`,
      },
    ])
  }
  return { initialPassword, passwordFields: fields }
}

export async function acceptAdmission(
  schoolId: string,
  actorUserId: string,
  applicationId: string,
  input: AcceptAdmissionInput,
) {
  const existing = await getApplicationForSchool(schoolId, applicationId)
  if (
    existing.convertedStudentId ||
    !(ACCEPTABLE_STATUSES as readonly string[]).includes(existing.status)
  ) {
    throw new AppError(
      409,
      'ADMISSION_NOT_ACCEPTABLE',
      'This application has already been accepted or rejected',
    )
  }

  const classArmId =
    input.classArmId !== undefined ? input.classArmId : existing.classAppliedId
  if (!classArmId) {
    throw validationError([
      { path: 'classArmId', message: 'Select the class arm the student is enrolling into' },
    ])
  }
  const classArm = await assertClassArm(schoolId, classArmId, existing.sessionId, 'classArmId')
  if (!classArm) {
    throw validationError([{ path: 'classArmId', message: 'Class not found in this school' }])
  }
  const sessionId = existing.sessionId ?? classArm.sessionId
  if (existing.sessionId && classArm.sessionId !== existing.sessionId) {
    throw validationError([
      { path: 'classArmId', message: 'Class does not belong to the application session' },
    ])
  }
  const applicantEmail = existing.applicantEmail?.trim().toLowerCase() ?? ''
  const applicantPhone = existing.applicantPhone ?? ''
  if (!applicantEmail) {
    throw validationError([
      { path: 'applicantEmail', message: 'Applicant email is required to create the student account' },
    ])
  }
  if (!applicantPhone) {
    throw validationError([
      { path: 'applicantPhone', message: 'Applicant phone is required to create the student account' },
    ])
  }
  const emailOwner = await prisma.user.findFirst({
    where: { email: { equals: applicantEmail, mode: 'insensitive' } },
    select: { id: true },
  })
  if (emailOwner) {
    throw new AppError(409, 'EMAIL_TAKEN', 'Applicant email is already in use by another user')
  }

  const admissionNo = await resolveAdmissionNo(schoolId, input.admissionNo)
  const { initialPassword, passwordFields } = resolveInitialPassword(
    existing,
    admissionNo,
    input,
  )
  const passwordHash = await hashPassword(initialPassword)
  await assertStudentLimit(schoolId, 1)

  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.admissionApplication.findFirst({
      where: {
        id: existing.id,
        schoolId,
        convertedStudentId: null,
        status: { in: [...ACCEPTABLE_STATUSES] },
      },
      select: { id: true },
    })
    if (!current) {
      throw new AppError(
        409,
        'ADMISSION_NOT_ACCEPTABLE',
        'This application has already been accepted or rejected',
      )
    }

    const user = await tx.user.create({
      data: {
        name: existing.applicantName,
        username: admissionNo,
        email: applicantEmail,
        phone: applicantPhone,
        passwordHash,
        mustChangePassword: true,
      },
      select: { id: true, name: true },
    })
    const student = await tx.studentProfile.create({
      data: {
        schoolId,
        userId: user.id,
        admissionNo,
        phone: applicantPhone,
        gender: existing.gender,
        dateOfBirth: existing.dateOfBirth,
        guardianName: existing.guardianName,
        guardianPhone: existing.guardianPhone,
        initialPasswordFields: passwordFields,
      },
    })
    await tx.studentEnrollment.create({
      data: {
        schoolId,
        studentId: student.id,
        sessionId,
        classArmId,
      },
    })
    await tx.membership.create({
      data: { userId: user.id, schoolId, role: 'STUDENT', status: 'ACTIVE' },
    })
    // Channel stays unverified: student must verify a recovery channel during onboarding.
    await linkPhoneChannel(tx, schoolId, user.id, applicantPhone)
    const application = await tx.admissionApplication.update({
      where: { id: existing.id },
      data: {
        status: 'ACCEPTED',
        sessionId,
        classAppliedId: input.classArmId !== undefined ? input.classArmId : existing.classAppliedId,
        convertedStudentId: student.id,
        reviewedById: actorUserId,
        reviewedAt: new Date(),
      },
      include: applicationInclude,
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'admissions.accepted',
      targetType: 'AdmissionApplication',
      targetId: existing.id,
      metadata: { studentId: student.id, admissionNo, classArmId, sessionId },
    })
    return { application, student, user }
  })

  return {
    application: serializeApplication(result.application),
    student: {
      id: result.student.id,
      userId: result.user.id,
      admissionNo: result.student.admissionNo,
      fullName: result.user.name,
      email: applicantEmail,
      sessionId,
      classArmId,
      phone: result.student.phone,
      mustChangePassword: true,
    },
    initialPassword,
  }
}
