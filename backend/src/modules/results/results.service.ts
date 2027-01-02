import type { MembershipRole, Prisma } from '@prisma/client'
import ExcelJS from 'exceljs'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { getEffectiveModules } from '../../lib/schoolModules.js'
import { feeStatusService } from '../fees/feeStatus.service.js'
import type {
  BroadsheetQuery,
  ClassTermInput,
  GridQuery,
  PutComponentsInput,
  PutGradingInput,
  SaveScoresInput,
  UpdateSummaryMetaInput,
} from './results.schemas.js'

export type ResultsActor = {
  userId: string
  role: MembershipRole
}

type GradeBandLike = {
  min: number
  max: number
  letter: string
  remark: string | null
}

type ComponentLike = {
  id: string
  name: string
  maxScore: number
  order: number
}

type SubjectSnapshotComponent = {
  componentId: string
  name: string
  maxScore: number
  value: number | null
}

type SubjectSnapshot = {
  subjectId: string
  subjectName: string
  components: SubjectSnapshotComponent[]
  total: number
  grade: string | null
  remark: string | null
}

const MAX_SCORE_TOTAL = 100

function validationError(path: string, message: string): AppError {
  return new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [{ path, message }])
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function formatClassLabel(level: string, arm: string): string {
  return arm ? `${level} ${arm}` : level
}

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function serializePublication(
  publication: {
    id: string
    schoolId: string
    classArmId: string
    termId: string
    status: 'DRAFT' | 'REVIEW' | 'PUBLISHED'
    publishedById: string | null
    publishedAt: Date | null
    createdAt: Date
    updatedAt: Date
  } | null,
) {
  if (!publication) return null
  return {
    id: publication.id,
    classArmId: publication.classArmId,
    termId: publication.termId,
    status: publication.status,
    publishedById: publication.publishedById,
    publishedAt: publication.publishedAt,
    createdAt: publication.createdAt,
    updatedAt: publication.updatedAt,
  }
}

async function ensureClassAndTerm(schoolId: string, classArmId: string, termId: string) {
  const [classArm, term] = await Promise.all([
    prisma.classArm.findFirst({ where: { id: classArmId, schoolId } }),
    prisma.term.findFirst({
      where: { id: termId, schoolId },
      include: { session: { select: { id: true, name: true } } },
    }),
  ])
  if (!classArm) {
    throw new AppError(404, 'CLASS_NOT_FOUND', 'Class not found')
  }
  if (!term) {
    throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')
  }
  if (classArm.sessionId !== term.session.id) {
    throw validationError('termId', 'Class does not belong to the session of the selected term')
  }
  return { classArm, term }
}

async function ensureSubjectBelongsToSchool(
  schoolId: string,
  subjectId: string,
  sessionId?: string,
) {
  const subject = await prisma.subject.findFirst({ where: { id: subjectId, schoolId } })
  if (!subject) {
    throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Subject not found')
  }
  if (sessionId && subject.sessionId !== sessionId) {
    throw validationError('subjectId', 'Subject does not belong to the session of this class')
  }
  return subject
}

async function assertTeacherAssigned(
  schoolId: string,
  staffUserId: string,
  classArmId: string,
  subjectId: string,
) {
  const assignment = await prisma.teachingAssignment.findFirst({
    where: { schoolId, staffUserId, classArmId, subjectId },
    select: { id: true },
  })
  if (!assignment) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You can only access scores for classes and subjects assigned to you',
    )
  }
}

async function getActiveScheme(schoolId: string) {
  return prisma.gradingScheme.findFirst({
    where: { schoolId, isActive: true },
    include: { bands: { orderBy: [{ order: 'asc' }, { min: 'asc' }] } },
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
  })
}

async function getComponents(schoolId: string): Promise<ComponentLike[]> {
  const components = await prisma.assessmentComponent.findMany({
    where: { schoolId },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, name: true, maxScore: true, order: true },
  })
  return components
}

function gradeFor(bands: GradeBandLike[], score: number): GradeBandLike | null {
  return bands.find((band) => score >= band.min && score <= band.max) ?? null
}

function validateGradeBands(bands: PutGradingInput['bands']): PutGradingInput['bands'] {
  for (const [index, band] of bands.entries()) {
    if (band.min > band.max) {
      throw validationError(`bands.${index}.min`, 'Minimum score cannot be greater than maximum score')
    }
  }

  const sorted = [...bands].sort((a, b) => a.min - b.min || a.max - b.max)
  if (sorted[0]!.min !== 0) {
    throw validationError('bands', 'Grade bands must start at 0 to cover the full 0–100 range')
  }
  if (sorted[sorted.length - 1]!.max !== 100) {
    throw validationError('bands', 'Grade bands must end at 100 to cover the full 0–100 range')
  }

  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1]!
    const current = sorted[index]!
    if (current.min <= previous.max) {
      throw validationError(
        'bands',
        `Grade bands overlap between ${previous.min}–${previous.max} and ${current.min}–${current.max}`,
      )
    }
    if (current.min !== previous.max + 1) {
      throw validationError(
        'bands',
        `There is a gap between ${previous.max} and ${current.min}; bands must be contiguous`,
      )
    }
  }

  return sorted.map((band) => ({ ...band, remark: band.remark?.trim() || undefined }))
}

export async function getGradingScheme(schoolId: string) {
  const scheme = await getActiveScheme(schoolId)
  return {
    scheme: scheme
      ? {
          id: scheme.id,
          name: scheme.name,
          isActive: scheme.isActive,
          bands: scheme.bands.map((band) => ({
            id: band.id,
            min: band.min,
            max: band.max,
            letter: band.letter,
            remark: band.remark,
            order: band.order,
          })),
          updatedAt: scheme.updatedAt,
        }
      : null,
  }
}

export async function putGradingScheme(
  schoolId: string,
  actorUserId: string,
  input: PutGradingInput,
) {
  const sortedBands = validateGradeBands(input.bands)

  const scheme = await prisma.$transaction(async (tx) => {
    await tx.gradingScheme.updateMany({
      where: { schoolId, isActive: true },
      data: { isActive: false },
    })
    const created = await tx.gradingScheme.create({
      data: {
        schoolId,
        name: input.name?.trim() || 'Default grading scheme',
        isActive: true,
        bands: {
          create: sortedBands.map((band, index) => ({
            min: band.min,
            max: band.max,
            letter: band.letter.trim(),
            remark: band.remark?.trim() || null,
            order: index + 1,
          })),
        },
      },
      include: { bands: { orderBy: [{ order: 'asc' }, { min: 'asc' }] } },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'grading_scheme.updated',
      targetType: 'GradingScheme',
      targetId: created.id,
      metadata: { bandCount: created.bands.length },
    })
    return created
  })

  return {
    scheme: {
      id: scheme.id,
      name: scheme.name,
      isActive: scheme.isActive,
      bands: scheme.bands.map((band) => ({
        id: band.id,
        min: band.min,
        max: band.max,
        letter: band.letter,
        remark: band.remark,
        order: band.order,
      })),
      updatedAt: scheme.updatedAt,
    },
  }
}

export async function getAssessmentComponents(schoolId: string) {
  const components = await getComponents(schoolId)
  return {
    components,
    totalMaxScore: components.reduce((sum, component) => sum + component.maxScore, 0),
  }
}

export async function putAssessmentComponents(
  schoolId: string,
  actorUserId: string,
  input: PutComponentsInput,
) {
  const seenNames = new Set<string>()
  const normalized = input.components.map((component, index) => {
    const name = component.name.trim()
    const key = name.toLowerCase()
    if (seenNames.has(key)) {
      throw validationError(`components.${index}.name`, 'Component names must be unique')
    }
    seenNames.add(key)
    return {
      name,
      maxScore: component.maxScore,
      order: component.order ?? index + 1,
    }
  })

  const totalMaxScore = normalized.reduce((sum, component) => sum + component.maxScore, 0)
  if (totalMaxScore !== MAX_SCORE_TOTAL) {
    throw validationError(
      'components',
      `Assessment component max scores must sum to ${MAX_SCORE_TOTAL} (currently ${totalMaxScore})`,
    )
  }

  const components = await prisma.$transaction(async (tx) => {
    const existing = await tx.assessmentComponent.findMany({ where: { schoolId } })
    const existingByKey = new Map(existing.map((component) => [component.name.toLowerCase(), component]))
    const incomingKeys = new Set(normalized.map((component) => component.name.toLowerCase()))

    for (const component of existing) {
      if (!incomingKeys.has(component.name.toLowerCase())) {
        const scoreCount = await tx.score.count({ where: { componentId: component.id } })
        if (scoreCount > 0) {
          throw new AppError(
            409,
            'COMPONENT_IN_USE',
            `Cannot remove "${component.name}" while scores have been entered for it`,
          )
        }
        await tx.assessmentComponent.delete({ where: { id: component.id } })
      }
    }

    for (const component of normalized) {
      const match = existingByKey.get(component.name.toLowerCase())
      if (match) {
        await tx.assessmentComponent.update({
          where: { id: match.id },
          data: { name: component.name, maxScore: component.maxScore, order: component.order },
        })
      } else {
        await tx.assessmentComponent.create({
          data: {
            schoolId,
            name: component.name,
            maxScore: component.maxScore,
            order: component.order,
          },
        })
      }
    }

    const updated = await tx.assessmentComponent.findMany({
      where: { schoolId },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, name: true, maxScore: true, order: true },
    })

    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'assessment_components.updated',
      targetType: 'AssessmentComponent',
      targetId: schoolId,
      metadata: {
        components: updated.map((component) => ({ name: component.name, maxScore: component.maxScore })),
        totalMaxScore,
      },
    })

    return updated
  })

  return { components, totalMaxScore }
}

export async function listStaffAssignments(schoolId: string, staffUserId: string) {
  const assignments = await prisma.teachingAssignment.findMany({
    where: { schoolId, staffUserId },
    include: {
      classArm: { select: { id: true, level: true, arm: true } },
      subject: { select: { id: true, name: true, code: true } },
    },
    orderBy: { createdAt: 'asc' },
  })

  return assignments.map((assignment) => ({
    id: assignment.id,
    classArmId: assignment.classArmId,
    classLabel: formatClassLabel(assignment.classArm.level, assignment.classArm.arm),
    subjectId: assignment.subjectId,
    subjectName: assignment.subject.name,
    subjectCode: assignment.subject.code,
  }))
}

export async function getScoreGrid(
  schoolId: string,
  actor: ResultsActor,
  query: GridQuery,
) {
  const { classArm, term } = await ensureClassAndTerm(schoolId, query.classArmId, query.termId)
  const subject = await ensureSubjectBelongsToSchool(schoolId, query.subjectId, classArm.sessionId)

  if (actor.role === 'STAFF') {
    await assertTeacherAssigned(schoolId, actor.userId, query.classArmId, query.subjectId)
  }

  const [enrollments, components, scores, publication] = await Promise.all([
    prisma.studentEnrollment.findMany({
      where: {
        schoolId,
        sessionId: term.session.id,
        classArmId: query.classArmId,
        student: { status: 'ACTIVE' },
      },
      include: { student: { include: { user: { select: { name: true } } } } },
    }),
    getComponents(schoolId),
    prisma.score.findMany({
      where: {
        schoolId,
        classArmId: query.classArmId,
        subjectId: query.subjectId,
        termId: query.termId,
      },
      select: {
        studentId: true,
        componentId: true,
        value: true,
        enteredBy: true,
        updatedAt: true,
      },
    }),
    prisma.resultPublication.findUnique({
      where: { classArmId_termId: { classArmId: query.classArmId, termId: query.termId } },
    }),
  ])

  const students = enrollments
    .map((enrollment) => enrollment.student)
    .sort((a, b) => a.admissionNo.localeCompare(b.admissionNo))

  return {
    classArm: {
      id: classArm.id,
      level: classArm.level,
      arm: classArm.arm,
      label: formatClassLabel(classArm.level, classArm.arm),
    },
    subject: { id: subject.id, name: subject.name, code: subject.code },
    term: {
      id: term.id,
      name: term.name,
      sessionId: term.session.id,
      sessionName: term.session.name,
    },
    students: students.map((student) => ({
      id: student.id,
      admissionNo: student.admissionNo,
      fullName: student.user.name,
    })),
    components,
    scores,
    publication: serializePublication(publication),
    locked: publication?.status === 'PUBLISHED',
  }
}

export async function saveScores(
  schoolId: string,
  actor: ResultsActor,
  input: SaveScoresInput,
) {
  const { classArm } = await ensureClassAndTerm(schoolId, input.classArmId, input.termId)
  await ensureSubjectBelongsToSchool(schoolId, input.subjectId, classArm.sessionId)

  if (actor.role === 'STAFF') {
    await assertTeacherAssigned(schoolId, actor.userId, input.classArmId, input.subjectId)
  }

  const publication = await prisma.resultPublication.findUnique({
    where: { classArmId_termId: { classArmId: input.classArmId, termId: input.termId } },
  })
  if (publication?.status === 'PUBLISHED') {
    throw new AppError(
      409,
      'RESULTS_PUBLISHED',
      'Results for this class and term are published and locked. Unpublish before editing scores.',
    )
  }

  const components = await getComponents(schoolId)
  const componentMap = new Map(components.map((component) => [component.id, component]))
  if (componentMap.size === 0) {
    throw new AppError(400, 'COMPONENTS_NOT_CONFIGURED', 'Configure assessment components before entering scores')
  }

  const studentIds = Array.from(new Set(input.scores.map((entry) => entry.studentId)))
  const enrollments = await prisma.studentEnrollment.findMany({
    where: {
      schoolId,
      sessionId: classArm.sessionId,
      classArmId: input.classArmId,
      studentId: { in: studentIds },
      student: { status: 'ACTIVE' },
    },
    select: { studentId: true },
  })
  const validStudentIds = new Set(enrollments.map((enrollment) => enrollment.studentId))

  const seenKeys = new Set<string>()
  const details: Array<{ path: string; message: string }> = []
  for (const [index, entry] of input.scores.entries()) {
    const key = `${entry.studentId}:${entry.componentId}`
    if (seenKeys.has(key)) {
      details.push({ path: `scores.${index}`, message: 'Duplicate score entry for this student and component' })
      continue
    }
    seenKeys.add(key)

    if (!validStudentIds.has(entry.studentId)) {
      details.push({ path: `scores.${index}.studentId`, message: 'Student is not an active member of this class' })
    }
    const component = componentMap.get(entry.componentId)
    if (!component) {
      details.push({ path: `scores.${index}.componentId`, message: 'Assessment component not found in this school' })
      continue
    }
    if (entry.value !== null) {
      if (entry.value < 0 || entry.value > component.maxScore) {
        details.push({
          path: `scores.${index}.value`,
          message: `${component.name} score must be between 0 and ${component.maxScore}`,
        })
      }
    }
  }
  if (details.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details)
  }

  const result = await prisma.$transaction(async (tx) => {
    const latestPublication = await tx.resultPublication.findUnique({
      where: { classArmId_termId: { classArmId: input.classArmId, termId: input.termId } },
    })
    if (latestPublication?.status === 'PUBLISHED') {
      throw new AppError(
        409,
        'RESULTS_PUBLISHED',
        'Results for this class and term are published and locked. Unpublish before editing scores.',
      )
    }

    const existingScores = await tx.score.findMany({
      where: {
        schoolId,
        classArmId: input.classArmId,
        subjectId: input.subjectId,
        termId: input.termId,
        studentId: { in: studentIds },
        componentId: { in: Array.from(componentMap.keys()) },
      },
    })
    const existingMap = new Map(
      existingScores.map((score) => [`${score.studentId}:${score.componentId}`, score]),
    )

    let changed = 0
    const overrides: Array<{
      studentId: string
      componentId: string
      previousValue: number | null
      value: number | null
    }> = []

    for (const entry of input.scores) {
      const key = `${entry.studentId}:${entry.componentId}`
      const existing = existingMap.get(key)

      if (entry.value === null) {
        if (existing) {
          await tx.score.delete({ where: { id: existing.id } })
          changed += 1
          if (actor.role === 'SCHOOL_ADMIN') {
            overrides.push({
              studentId: entry.studentId,
              componentId: entry.componentId,
              previousValue: existing.value,
              value: null,
            })
          }
        }
        continue
      }

      if (!existing) {
        await tx.score.create({
          data: {
            schoolId,
            studentId: entry.studentId,
            subjectId: input.subjectId,
            classArmId: input.classArmId,
            termId: input.termId,
            componentId: entry.componentId,
            value: entry.value,
            enteredBy: actor.userId,
          },
        })
        changed += 1
        continue
      }

      if (existing.value !== entry.value) {
        await tx.score.update({
          where: { id: existing.id },
          data: { value: entry.value, enteredBy: actor.userId },
        })
        changed += 1
        if (actor.role === 'SCHOOL_ADMIN') {
          overrides.push({
            studentId: entry.studentId,
            componentId: entry.componentId,
            previousValue: existing.value,
            value: entry.value,
          })
        }
      }
    }

    if (changed > 0) {
      await recordAudit(tx, {
        schoolId,
        actorUserId: actor.userId,
        action: 'score.updated',
        targetType: 'Score',
        targetId: `${input.classArmId}:${input.subjectId}:${input.termId}`,
        metadata: {
          classArmId: input.classArmId,
          subjectId: input.subjectId,
          termId: input.termId,
          actorRole: actor.role,
          changedCount: changed,
        },
      })
    }
    if (overrides.length > 0) {
      await recordAudit(tx, {
        schoolId,
        actorUserId: actor.userId,
        action: 'score.override',
        targetType: 'Score',
        targetId: `${input.classArmId}:${input.subjectId}:${input.termId}`,
        metadata: {
          classArmId: input.classArmId,
          subjectId: input.subjectId,
          termId: input.termId,
          overrides,
        },
      })
    }

    return { saved: changed }
  })

  return result
}

type ComputedStudentRow = {
  studentId: string
  admissionNo: string
  fullName: string
  subjects: SubjectSnapshot[]
  total: number
  average: number
  grade: string | null
  position: number
  subjectCount: number
}

async function getClassSubjectIds(schoolId: string, classArmId: string, termId: string) {
  const [classSubjects, assignments, scored] = await Promise.all([
    prisma.classSubject.findMany({
      where: { schoolId, classArmId },
      select: { subjectId: true },
    }),
    prisma.teachingAssignment.findMany({
      where: { schoolId, classArmId },
      select: { subjectId: true },
    }),
    prisma.score.findMany({
      where: { schoolId, classArmId, termId },
      select: { subjectId: true },
      distinct: ['subjectId'],
    }),
  ])
  const ids = new Set<string>()
  for (const row of classSubjects) ids.add(row.subjectId)
  for (const row of assignments) ids.add(row.subjectId)
  for (const row of scored) ids.add(row.subjectId)
  return Array.from(ids)
}

/**
 * Ranking policy: standard competition ranking ("1224"). Students are ordered by
 * overall total descending (rounded to 2 decimal places); tied totals share the
 * same position and the next distinct total takes the next ordinal position.
 * Ties are ordered by admission number only for deterministic display.
 */
async function computeClassResults(schoolId: string, classArmId: string, termId: string) {
  const [classArm, term, components, scheme, subjectIds] = await Promise.all([
    prisma.classArm.findFirst({ where: { id: classArmId, schoolId } }),
    prisma.term.findFirst({
      where: { id: termId, schoolId },
      include: { session: { select: { id: true, name: true } } },
    }),
    getComponents(schoolId),
    getActiveScheme(schoolId),
    getClassSubjectIds(schoolId, classArmId, termId),
  ])

  if (!classArm) throw new AppError(404, 'CLASS_NOT_FOUND', 'Class not found')
  if (!term) throw new AppError(404, 'TERM_NOT_FOUND', 'Term not found')

  if (classArm.sessionId !== term.session.id) {
    throw validationError('termId', 'Class does not belong to the session of the selected term')
  }

  const [enrollments, subjects, scores] = await Promise.all([
    prisma.studentEnrollment.findMany({
      where: {
        schoolId,
        sessionId: term.session.id,
        classArmId,
        student: { status: 'ACTIVE' },
      },
      include: { student: { include: { user: { select: { name: true } } } } },
    }),
    subjectIds.length > 0
      ? prisma.subject.findMany({
          where: { schoolId, id: { in: subjectIds } },
          orderBy: [{ name: 'asc' }],
        })
      : Promise.resolve([]),
    prisma.score.findMany({
      where: { schoolId, classArmId, termId },
      select: { studentId: true, subjectId: true, componentId: true, value: true },
    }),
  ])

  const students = enrollments
    .map((enrollment) => enrollment.student)
    .sort((a, b) => a.admissionNo.localeCompare(b.admissionNo))

  const bands: GradeBandLike[] = scheme
    ? scheme.bands.map((band) => ({
        min: band.min,
        max: band.max,
        letter: band.letter,
        remark: band.remark,
      }))
    : []

  const scoreMap = new Map<string, number>()
  for (const score of scores) {
    scoreMap.set(`${score.studentId}:${score.subjectId}:${score.componentId}`, score.value)
  }

  const rows: ComputedStudentRow[] = students.map((student) => {
    const subjectSnapshots: SubjectSnapshot[] = subjects.map((subject) => {
      const snapshotComponents: SubjectSnapshotComponent[] = components.map((component) => {
        const value = scoreMap.get(`${student.id}:${subject.id}:${component.id}`)
        return {
          componentId: component.id,
          name: component.name,
          maxScore: component.maxScore,
          value: value === undefined ? null : round2(value),
        }
      })
      const hasAny = snapshotComponents.some((component) => component.value !== null)
      const subjectTotal = round2(
        snapshotComponents.reduce((sum, component) => sum + (component.value ?? 0), 0),
      )
      const band = hasAny ? gradeFor(bands, subjectTotal) : null
      return {
        subjectId: subject.id,
        subjectName: subject.name,
        components: snapshotComponents,
        total: subjectTotal,
        grade: band?.letter ?? null,
        remark: band?.remark ?? null,
      }
    })

    const scoredSubjects = subjectSnapshots.filter((subject) =>
      subject.components.some((component) => component.value !== null),
    )
    const subjectCount = scoredSubjects.length
    const total = round2(subjectSnapshots.reduce((sum, subject) => sum + subject.total, 0))
    const average = subjectCount > 0 ? round2(total / subjectCount) : 0
    const overallBand = subjectCount > 0 ? gradeFor(bands, average) : null

    return {
      studentId: student.id,
      admissionNo: student.admissionNo,
      fullName: student.user.name,
      subjects: subjectSnapshots,
      total,
      average,
      grade: overallBand?.letter ?? null,
      position: 0,
      subjectCount,
    }
  })

  const ranked = [...rows].sort(
    (a, b) => b.total - a.total || a.admissionNo.localeCompare(b.admissionNo),
  )
  let lastTotal: number | null = null
  let lastPosition = 0
  ranked.forEach((row, index) => {
    if (lastTotal === null || row.total !== lastTotal) {
      lastPosition = index + 1
      lastTotal = row.total
    }
    row.position = lastPosition
  })

  return {
    classArm,
    term,
    components,
    subjects: subjects.map((subject) => ({ id: subject.id, name: subject.name, code: subject.code })),
    students: ranked,
    bands,
    scheme,
  }
}

export async function getBroadsheet(schoolId: string, query: BroadsheetQuery) {
  await ensureClassAndTerm(schoolId, query.classArmId, query.termId)
  const computed = await computeClassResults(schoolId, query.classArmId, query.termId)

  const [publication, summaries] = await Promise.all([
    prisma.resultPublication.findUnique({
      where: { classArmId_termId: { classArmId: query.classArmId, termId: query.termId } },
    }),
    prisma.resultSummary.findMany({
      where: { schoolId, classArmId: query.classArmId, termId: query.termId },
      select: {
        id: true,
        studentId: true,
        attendancePresent: true,
        attendanceTotal: true,
        classTeacherRemark: true,
        principalRemark: true,
        nextTermStartsAt: true,
        updatedAt: true,
      },
    }),
  ])
  const summaryByStudent = new Map(summaries.map((summary) => [summary.studentId, summary]))

  return {
    classArm: {
      id: computed.classArm.id,
      level: computed.classArm.level,
      arm: computed.classArm.arm,
      label: formatClassLabel(computed.classArm.level, computed.classArm.arm),
    },
    term: {
      id: computed.term.id,
      name: computed.term.name,
      sessionId: computed.term.session.id,
      sessionName: computed.term.session.name,
    },
    components: computed.components,
    subjects: computed.subjects,
    publication: serializePublication(publication),
    students: computed.students.map((student) => {
      const summary = summaryByStudent.get(student.studentId)
      return {
        ...student,
        summary: summary
          ? {
              id: summary.id,
              attendancePresent: summary.attendancePresent,
              attendanceTotal: summary.attendanceTotal,
              classTeacherRemark: summary.classTeacherRemark,
              principalRemark: summary.principalRemark,
              nextTermStartsAt: summary.nextTermStartsAt,
              updatedAt: summary.updatedAt,
            }
          : null,
      }
    }),
  }
}

async function assertReadyForProcessing(schoolId: string) {
  const [scheme, components] = await Promise.all([
    getActiveScheme(schoolId),
    getComponents(schoolId),
  ])
  if (!scheme || scheme.bands.length === 0) {
    throw new AppError(
      400,
      'GRADING_NOT_CONFIGURED',
      'Set up an active grading scheme with grade bands before processing results',
    )
  }
  if (components.length === 0) {
    throw new AppError(
      400,
      'COMPONENTS_NOT_CONFIGURED',
      'Configure assessment components before processing results',
    )
  }
  const totalMax = components.reduce((sum, component) => sum + component.maxScore, 0)
  if (totalMax !== MAX_SCORE_TOTAL) {
    throw new AppError(
      400,
      'COMPONENTS_NOT_CONFIGURED',
      `Assessment component max scores must sum to ${MAX_SCORE_TOTAL} before processing results`,
    )
  }
  return { scheme, components }
}

function subjectJson(subjects: SubjectSnapshot[]): Prisma.InputJsonValue {
  return subjects as unknown as Prisma.InputJsonValue
}

async function recomputeAndPersist(
  schoolId: string,
  actorUserId: string,
  input: ClassTermInput,
  mode: 'REVIEW' | 'PUBLISHED',
) {
  await ensureClassAndTerm(schoolId, input.classArmId, input.termId)
  await assertReadyForProcessing(schoolId)

  const currentPublication = await prisma.resultPublication.findUnique({
    where: { classArmId_termId: { classArmId: input.classArmId, termId: input.termId } },
  })
  if (currentPublication?.status === 'PUBLISHED') {
    if (mode === 'PUBLISHED') {
      throw new AppError(409, 'ALREADY_PUBLISHED', 'Results for this class and term are already published')
    }
    throw new AppError(
      409,
      'RESULTS_PUBLISHED',
      'Results for this class and term are published. Unpublish before reprocessing.',
    )
  }
  if (mode === 'PUBLISHED' && !currentPublication) {
    // Publishing also processes missing summaries, so an explicit prior process call is not required.
  }

  const computed = await computeClassResults(schoolId, input.classArmId, input.termId)

  return prisma.$transaction(async (tx) => {
    for (const student of computed.students) {
      await tx.resultSummary.upsert({
        where: {
          studentId_classArmId_termId: {
            studentId: student.studentId,
            classArmId: input.classArmId,
            termId: input.termId,
          },
        },
        create: {
          schoolId,
          studentId: student.studentId,
          classArmId: input.classArmId,
          termId: input.termId,
          total: student.total,
          average: student.average,
          grade: student.grade,
          position: student.position,
          subjectCount: student.subjectCount,
          subjects: subjectJson(student.subjects),
        },
        // Preserve report-card editable fields (attendance, remarks, next term dates) on recompute.
        update: {
          total: student.total,
          average: student.average,
          grade: student.grade,
          position: student.position,
          subjectCount: student.subjectCount,
          subjects: subjectJson(student.subjects),
        },
      })
    }

    const now = new Date()
    const publication = await tx.resultPublication.upsert({
      where: {
        classArmId_termId: { classArmId: input.classArmId, termId: input.termId },
      },
      create: {
        schoolId,
        classArmId: input.classArmId,
        termId: input.termId,
        status: mode,
        ...(mode === 'PUBLISHED'
          ? { publishedById: actorUserId, publishedAt: now }
          : {}),
      },
      update:
        mode === 'PUBLISHED'
          ? { status: 'PUBLISHED', publishedById: actorUserId, publishedAt: now }
          : currentPublication?.status === 'DRAFT'
            ? { status: 'REVIEW' }
            : {},
    })

    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: mode === 'PUBLISHED' ? 'results.published' : 'result.processed',
      targetType: 'ResultPublication',
      targetId: publication.id,
      metadata: {
        classArmId: input.classArmId,
        termId: input.termId,
        studentCount: computed.students.length,
        subjectCount: computed.subjects.length,
      },
    })

    return { publication: serializePublication(publication), studentCount: computed.students.length }
  })
}

export async function processResults(
  schoolId: string,
  actorUserId: string,
  input: ClassTermInput,
) {
  return recomputeAndPersist(schoolId, actorUserId, input, 'REVIEW')
}

export async function publishResults(
  schoolId: string,
  actorUserId: string,
  input: ClassTermInput,
) {
  return recomputeAndPersist(schoolId, actorUserId, input, 'PUBLISHED')
}

export async function unpublishResults(
  schoolId: string,
  actorUserId: string,
  input: ClassTermInput,
) {
  await ensureClassAndTerm(schoolId, input.classArmId, input.termId)
  const existing = await prisma.resultPublication.findUnique({
    where: { classArmId_termId: { classArmId: input.classArmId, termId: input.termId } },
  })
  if (!existing) {
    throw new AppError(404, 'PUBLICATION_NOT_FOUND', 'Results have not been processed for this class and term')
  }

  return prisma.$transaction(async (tx) => {
    const publication = await tx.resultPublication.update({
      where: { id: existing.id },
      data: { status: 'DRAFT', publishedById: null, publishedAt: null },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'results.unpublished',
      targetType: 'ResultPublication',
      targetId: publication.id,
      metadata: { classArmId: input.classArmId, termId: input.termId },
    })
    return serializePublication(publication)
  })
}

export async function updateSummaryMeta(
  schoolId: string,
  actorUserId: string,
  summaryId: string,
  input: UpdateSummaryMetaInput,
) {
  const existing = await prisma.resultSummary.findFirst({
    where: { id: summaryId, schoolId },
  })
  if (!existing) {
    throw new AppError(404, 'SUMMARY_NOT_FOUND', 'Result summary not found')
  }

  const nextPresent =
    input.attendancePresent === undefined ? existing.attendancePresent : input.attendancePresent
  const nextTotal =
    input.attendanceTotal === undefined ? existing.attendanceTotal : input.attendanceTotal
  if (nextPresent !== null && nextTotal !== null && nextPresent > nextTotal) {
    throw validationError('attendancePresent', 'Present days cannot exceed total attendance days')
  }

  const changedFields = Object.entries(input)
    .filter(([, value]) => value !== undefined)
    .map(([key]) => key)

  return prisma.$transaction(async (tx) => {
    const updated = await tx.resultSummary.update({
      where: { id: existing.id },
      data: {
        ...(input.attendancePresent !== undefined ? { attendancePresent: input.attendancePresent } : {}),
        ...(input.attendanceTotal !== undefined ? { attendanceTotal: input.attendanceTotal } : {}),
        ...(input.classTeacherRemark !== undefined
          ? { classTeacherRemark: input.classTeacherRemark?.trim() || null }
          : {}),
        ...(input.principalRemark !== undefined
          ? { principalRemark: input.principalRemark?.trim() || null }
          : {}),
        ...(input.nextTermStartsAt !== undefined ? { nextTermStartsAt: input.nextTermStartsAt } : {}),
      },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'report_card.meta_updated',
      targetType: 'ResultSummary',
      targetId: updated.id,
      metadata: {
        fields: changedFields,
        studentId: updated.studentId,
        classArmId: updated.classArmId,
        termId: updated.termId,
      },
    })
    return updated
  })
}

async function buildReportCard(schoolId: string, summaryId: string) {
  const summary = await prisma.resultSummary.findFirst({
    where: { id: summaryId, schoolId },
    include: {
      student: {
        include: { user: { select: { name: true } } },
      },
      classArm: true,
      term: { include: { session: { select: { id: true, name: true } } } },
    },
  })
  if (!summary) {
    throw new AppError(404, 'RESULT_NOT_AVAILABLE', 'Result summary not found')
  }
  const [school, publication] = await Promise.all([
    prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, slug: true, settings: true },
    }),
    prisma.resultPublication.findUnique({
      where: {
        classArmId_termId: { classArmId: summary.classArmId, termId: summary.termId },
      },
    }),
  ])
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }
  const settings = asRecord(school.settings)

  return {
    school: {
      id: school.id,
      name: school.name,
      slug: school.slug,
      logoUrl: typeof settings.logoUrl === 'string' && settings.logoUrl ? settings.logoUrl : null,
      motto: typeof settings.motto === 'string' && settings.motto ? settings.motto : null,
      address: typeof settings.address === 'string' && settings.address ? settings.address : null,
      primaryColor:
        typeof settings.primaryColor === 'string' && settings.primaryColor
          ? settings.primaryColor
          : null,
      secondaryColor:
        typeof settings.secondaryColor === 'string' && settings.secondaryColor
          ? settings.secondaryColor
          : null,
    },
    student: {
      id: summary.student.id,
      admissionNo: summary.student.admissionNo,
      fullName: summary.student.user.name,
      classArmId: summary.classArmId,
      classLabel: formatClassLabel(summary.classArm.level, summary.classArm.arm),
    },
    classArm: {
      id: summary.classArm.id,
      level: summary.classArm.level,
      arm: summary.classArm.arm,
      label: formatClassLabel(summary.classArm.level, summary.classArm.arm),
    },
    term: {
      id: summary.term.id,
      name: summary.term.name,
      sessionId: summary.term.session.id,
      sessionName: summary.term.session.name,
      startsAt: summary.term.startsAt,
      endsAt: summary.term.endsAt,
    },
    summary: {
      id: summary.id,
      total: summary.total,
      average: summary.average,
      grade: summary.grade,
      position: summary.position,
      subjectCount: summary.subjectCount,
      subjects: summary.subjects,
      attendancePresent: summary.attendancePresent,
      attendanceTotal: summary.attendanceTotal,
      classTeacherRemark: summary.classTeacherRemark,
      principalRemark: summary.principalRemark,
      nextTermStartsAt: summary.nextTermStartsAt,
      createdAt: summary.createdAt,
      updatedAt: summary.updatedAt,
    },
    publication: publication
      ? {
          status: publication.status,
          publishedAt: publication.publishedAt,
          publishedById: publication.publishedById,
        }
      : null,
  }
}

export async function getReportCardForAdmin(
  schoolId: string,
  studentId: string,
  termId: string,
) {
  const student = await prisma.studentProfile.findFirst({
    where: { id: studentId, schoolId },
    select: { id: true },
  })
  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found')
  }
  const summary = await prisma.resultSummary.findFirst({
    where: { schoolId, studentId, termId },
    orderBy: { updatedAt: 'desc' },
    select: { id: true },
  })
  if (!summary) {
    throw new AppError(404, 'RESULT_NOT_AVAILABLE', 'Results have not been processed for this student and term')
  }
  return buildReportCard(schoolId, summary.id)
}

async function getStudentProfileForUser(schoolId: string, userId: string) {
  const profile = await prisma.studentProfile.findFirst({
    where: { schoolId, userId },
    select: { id: true, admissionNo: true },
  })
  if (!profile) {
    throw new AppError(404, 'STUDENT_PROFILE_NOT_FOUND', 'Student profile not found for this school')
  }
  return profile
}

export async function listStudentTerms(schoolId: string, userId: string) {
  const profile = await getStudentProfileForUser(schoolId, userId)
  const [summaries, currentTerm] = await Promise.all([
    prisma.resultSummary.findMany({
      where: { schoolId, studentId: profile.id },
      include: {
        term: { include: { session: { select: { id: true, name: true } } } },
        classArm: { select: { id: true, level: true, arm: true } },
      },
      orderBy: [{ term: { startsAt: 'desc' } }, { updatedAt: 'desc' }],
    }),
    prisma.term.findFirst({
      where: { schoolId, isCurrent: true },
      include: { session: { select: { id: true, name: true } } },
      orderBy: { updatedAt: 'desc' },
    }),
  ])

  const publications = await prisma.resultPublication.findMany({
    where: {
      schoolId,
      status: 'PUBLISHED',
      OR: summaries.map((summary) => ({
        classArmId: summary.classArmId,
        termId: summary.termId,
      })),
    },
  })
  const publicationMap = new Map(
    publications.map((publication) => [`${publication.classArmId}:${publication.termId}`, publication]),
  )

  const terms = summaries
    .map((summary) => {
      const publication = publicationMap.get(`${summary.classArmId}:${summary.termId}`)
      if (!publication) return null
      return {
        termId: summary.termId,
        termName: summary.term.name,
        sessionId: summary.term.session.id,
        sessionName: summary.term.session.name,
        isCurrent: summary.term.isCurrent,
        classArmId: summary.classArmId,
        classLabel: formatClassLabel(summary.classArm.level, summary.classArm.arm),
        summaryId: summary.id,
        publishedAt: publication.publishedAt,
        startsAt: summary.term.startsAt,
        endsAt: summary.term.endsAt,
      }
    })
    .filter((term): term is NonNullable<typeof term> => term !== null)

  return {
    terms,
    currentTerm: currentTerm
      ? {
          id: currentTerm.id,
          name: currentTerm.name,
          sessionId: currentTerm.session.id,
          sessionName: currentTerm.session.name,
          startsAt: currentTerm.startsAt,
          endsAt: currentTerm.endsAt,
        }
      : null,
  }
}

export async function getStudentResult(schoolId: string, userId: string, termId: string) {
  const profile = await getStudentProfileForUser(schoolId, userId)
  const summary = await prisma.resultSummary.findFirst({
    where: { schoolId, studentId: profile.id, termId },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, classArmId: true },
  })
  if (!summary) {
    throw new AppError(404, 'RESULT_NOT_PUBLISHED', 'Results have not been published for this term')
  }
  const publication = await prisma.resultPublication.findUnique({
    where: { classArmId_termId: { classArmId: summary.classArmId, termId } },
  })
  if (!publication || publication.status !== 'PUBLISHED') {
    throw new AppError(404, 'RESULT_NOT_PUBLISHED', 'Results have not been published for this term')
  }

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { settings: true },
  })
  const settings = asRecord(school?.settings)
  if (settings.resultsFeeGating === true && (await getEffectiveModules(schoolId)).sessionsFees) {
    const balance = await feeStatusService.getOutstandingBalance(schoolId, profile.id, termId)
    if (balance > 0) {
      throw new AppError(
        403,
        'FEE_GATING',
        'Results are blocked until outstanding fees for this term are cleared',
        { balance },
      )
    }
  }

  return buildReportCard(schoolId, summary.id)
}

export async function exportBroadsheetExcel(schoolId: string, query: BroadsheetQuery) {
  const data = await getBroadsheet(schoolId, query)
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'SAM'
  workbook.title = `Broadsheet ${data.classArm.label} ${data.term.name}`

  const sheet = workbook.addWorksheet('Broadsheet')
  const subjectColumns = data.subjects.map((subject) => ({
    header: subject.name,
    key: `subject_${subject.id}`,
    width: 18,
  }))

  sheet.columns = [
    { header: 'Admission No', key: 'admissionNo', width: 16 },
    { header: 'Student', key: 'student', width: 28 },
    ...subjectColumns,
    { header: 'Total', key: 'total', width: 12 },
    { header: 'Average', key: 'average', width: 12 },
    { header: 'Grade', key: 'grade', width: 10 },
    { header: 'Position', key: 'position', width: 10 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]

  for (const student of data.students) {
    const subjectValues: Record<string, number> = {}
    for (const subject of student.subjects) {
      subjectValues[`subject_${subject.subjectId}`] = subject.total
    }
    sheet.addRow({
      admissionNo: student.admissionNo,
      student: student.fullName,
      ...subjectValues,
      total: student.total,
      average: student.average,
      grade: student.grade ?? '',
      position: student.position,
    })
  }

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
  const safeClass = data.classArm.label.replace(/[^a-zA-Z0-9]+/g, '-')
  const safeTerm = data.term.name.replace(/[^a-zA-Z0-9]+/g, '-')
  return {
    buffer,
    fileName: `broadsheet-${safeClass}-${safeTerm}.xlsx`,
  }
}

export async function exportReportCardsExcel(
  schoolId: string,
  actorUserId: string,
  query: BroadsheetQuery,
) {
  const { classArm, term } = await ensureClassAndTerm(schoolId, query.classArmId, query.termId)
  const summaries = await prisma.resultSummary.findMany({
    where: { schoolId, classArmId: query.classArmId, termId: query.termId },
    include: {
      student: { include: { user: { select: { name: true } } } },
    },
    orderBy: [{ position: 'asc' }, { total: 'desc' }],
  })
  if (summaries.length === 0) {
    throw new AppError(
      404,
      'RESULT_NOT_AVAILABLE',
      'Results have not been processed for this class and term',
    )
  }

  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'SAM'
  const classLabel = formatClassLabel(classArm.level, classArm.arm)
  workbook.title = `Report cards ${classLabel} ${term.name}`

  const sheet = workbook.addWorksheet('Report Cards')
  sheet.columns = [
    { header: 'Student', key: 'student', width: 28 },
    { header: 'Admission No', key: 'admissionNo', width: 16 },
    { header: 'Class', key: 'className', width: 16 },
    { header: 'Term', key: 'term', width: 16 },
    { header: 'Session', key: 'session', width: 14 },
    { header: 'Subjects (totals/grades)', key: 'subjects', width: 60 },
    { header: 'Total', key: 'total', width: 10 },
    { header: 'Average', key: 'average', width: 10 },
    { header: 'Grade', key: 'grade', width: 10 },
    { header: 'Position', key: 'position', width: 10 },
    { header: 'Attendance', key: 'attendance', width: 14 },
    { header: 'Class Teacher Remark', key: 'classTeacherRemark', width: 30 },
    { header: 'Principal Remark', key: 'principalRemark', width: 30 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]

  for (const summary of summaries) {
    const subjects = Array.isArray(summary.subjects)
      ? (summary.subjects as unknown as SubjectSnapshot[])
      : []
    const subjectText = subjects
      .map((subject) => `${subject.subjectName}: ${subject.total} (${subject.grade ?? '—'})`)
      .join('; ')
    const attendance =
      summary.attendancePresent != null || summary.attendanceTotal != null
        ? `${summary.attendancePresent ?? '-'}/${summary.attendanceTotal ?? '-'}`
        : ''
    sheet.addRow({
      student: summary.student.user.name,
      admissionNo: summary.student.admissionNo,
      className: classLabel,
      term: term.name,
      session: term.session.name,
      subjects: subjectText,
      total: summary.total,
      average: summary.average,
      grade: summary.grade ?? '',
      position: summary.position,
      attendance,
      classTeacherRemark: summary.classTeacherRemark ?? '',
      principalRemark: summary.principalRemark ?? '',
    })
  }

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'results.report_cards_exported',
    targetType: 'ResultPublication',
    targetId: null,
    metadata: {
      classArmId: query.classArmId,
      termId: query.termId,
      count: summaries.length,
    },
  })
  const safeClass = classLabel.replace(/[^a-zA-Z0-9]+/g, '-')
  const safeTerm = term.name.replace(/[^a-zA-Z0-9]+/g, '-')
  return { buffer, fileName: `report-cards-${safeClass}-${safeTerm}.xlsx` }
}
