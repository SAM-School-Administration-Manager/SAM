import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import { grantTestModules, testPrisma } from './db.js'

type AdminSession = {
  user: { id: string }
  activeSchool: { id: string; slug: string; name: string }
  accessToken: string
}

const PASSWORD = 'password123'
const STUDENT_PASSWORD = 'StudentPass123!'

const VALID_BANDS = [
  { min: 70, max: 100, letter: 'A', remark: 'Excellent' },
  { min: 50, max: 69, letter: 'B', remark: 'Good' },
  { min: 40, max: 49, letter: 'C', remark: 'Fair' },
  { min: 0, max: 39, letter: 'D', remark: 'Needs improvement' },
]

async function createAdmin(email = 'admin@example.com', schoolName = 'Oak Ridge School') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: PASSWORD,
    schoolName,
  })
  expect(res.status).toBe(201)
  const admin = res.body as AdminSession
  await grantTestModules(admin.activeSchool.id, ['results', 'sessionsFees'])
  return admin
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

function base(admin: AdminSession) {
  return `/api/schools/${admin.activeSchool.id}`
}

function binaryParser(
  res: NodeJS.ReadableStream,
  callback: (err: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = []
  res.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
  res.on('end', () => callback(null, Buffer.concat(chunks)))
}

async function createSession(admin: AdminSession, name = '2026/2027') {
  const res = await request(app)
    .post(`${base(admin)}/academic/sessions`)
    .set(auth(admin.accessToken))
    .send({ name })
  expect(res.status).toBe(201)
  return res.body as { id: string; name: string }
}

async function createClass(
  admin: AdminSession,
  sessionId: string,
  level = 'JSS 1',
  arm = 'A',
) {
  const res = await request(app)
    .post(`${base(admin)}/academic/classes`)
    .set(auth(admin.accessToken))
    .send({ sessionId, level, arm })
  expect(res.status).toBe(201)
  return res.body as { id: string; level: string; arm: string }
}

async function createSubject(admin: AdminSession, sessionId: string, name = 'Mathematics') {
  const res = await request(app)
    .post(`${base(admin)}/academic/subjects`)
    .set(auth(admin.accessToken))
    .send({ sessionId, name })
  expect(res.status).toBe(201)
  return res.body as { id: string; name: string }
}

async function createTerm(
  admin: AdminSession,
  sessionId: string,
  name = 'First Term',
  isCurrent = true,
) {
  const term = await request(app)
    .post(`${base(admin)}/academic/terms`)
    .set(auth(admin.accessToken))
    .send({ sessionId, name, isCurrent })
  expect(term.status).toBe(201)
  return term.body as { id: string; name: string; sessionId: string }
}

async function addStaff(admin: AdminSession, email = 'teacher@example.com') {
  const passwordHash = await hashPassword(PASSWORD)
  const user = await testPrisma.user.create({
    data: { email, name: 'Teacher One', passwordHash },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STAFF' },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: PASSWORD })
  expect(login.status).toBe(200)
  return { userId: user.id, token: login.body.accessToken as string }
}

async function assignTeacher(
  admin: AdminSession,
  staffUserId: string,
  classArmId: string,
  subjectId: string,
) {
  await testPrisma.teachingAssignment.create({
    data: {
      schoolId: admin.activeSchool.id,
      staffUserId,
      classArmId,
      subjectId,
    },
  })
}

let studentCounter = 0

async function addStudent(
  admin: AdminSession,
  options: { admissionNo: string; name: string; classArmId: string },
) {
  studentCounter += 1
  const passwordHash = await hashPassword(STUDENT_PASSWORD)
  const user = await testPrisma.user.create({
    data: {
      username: options.admissionNo.toLowerCase(),
      email: `${options.admissionNo.toLowerCase()}@students.example.com`,
      name: options.name,
      passwordHash,
    },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STUDENT' },
  })
  const classArm = await testPrisma.classArm.findUniqueOrThrow({
    where: { id: options.classArmId },
  })
  const profile = await testPrisma.studentProfile.create({
    data: {
      schoolId: admin.activeSchool.id,
      userId: user.id,
      admissionNo: options.admissionNo,
      phone: `+2348010${String(studentCounter).padStart(6, '0')}`,
      enrollments: {
        create: {
          schoolId: admin.activeSchool.id,
          sessionId: classArm.sessionId,
          classArmId: options.classArmId,
        },
      },
    },
  })
  const channel = await testPrisma.announcementChannel.create({
    data: {
      schoolId: admin.activeSchool.id,
      type: 'SMS',
      value: `+2348010${String(studentCounter).padStart(6, '0')}`,
      verifiedAt: new Date(),
    },
  })
  await testPrisma.channelLink.create({
    data: {
      channelId: channel.id,
      userId: user.id,
      relationship: 'SELF',
      verifiedAt: new Date(),
    },
  })
  const login = await request(app).post('/api/auth/student-login').send({
    schoolSlug: admin.activeSchool.slug,
    admissionNumber: options.admissionNo,
    password: STUDENT_PASSWORD,
  })
  expect(login.status).toBe(200)
  return {
    userId: user.id,
    profileId: profile.id,
    token: login.body.accessToken as string,
  }
}

async function putGrading(admin: AdminSession, bands = VALID_BANDS) {
  const res = await request(app)
    .put(`${base(admin)}/results/grading`)
    .set(auth(admin.accessToken))
    .send({ name: 'Standard', bands })
  return res
}

async function putComponents(
  admin: AdminSession,
  components = [
    { name: 'CA', maxScore: 40 },
    { name: 'Exam', maxScore: 60 },
  ],
) {
  const res = await request(app)
    .put(`${base(admin)}/results/components`)
    .set(auth(admin.accessToken))
    .send({ components })
  return res
}

async function setupCore(admin: AdminSession) {
  const session = await createSession(admin)
  const classArm = await createClass(admin, session.id)
  const subject = await createSubject(admin, session.id, 'Mathematics')
  const term = await createTerm(admin, session.id)
  expect((await putGrading(admin)).status).toBe(200)
  const componentsRes = await putComponents(admin)
  expect(componentsRes.status).toBe(200)
  const components = componentsRes.body.components as Array<{
    id: string
    name: string
    maxScore: number
  }>
  const ca = components.find((component) => component.name === 'CA')!
  const exam = components.find((component) => component.name === 'Exam')!
  return { session, classArm, subject, term, ca, exam }
}

function saveScores(
  admin: AdminSession,
  token: string,
  payload: {
    classArmId: string
    subjectId: string
    termId: string
    scores: Array<{ studentId: string; componentId: string; value: number | null }>
  },
) {
  return request(app)
    .put(`${base(admin)}/results/scores`)
    .set(auth(token))
    .send(payload)
}

describe('results processing and result checker (Phase 3)', () => {
  beforeEach(() => {
    studentCounter = 0
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('grading scheme & assessment components', () => {
    it('validates grading bands cover 0–100 without gaps or overlaps and persists active scheme', async () => {
      const admin = await createAdmin()
      const url = `${base(admin)}/results/grading`

      const initial = await request(app).get(url).set(auth(admin.accessToken))
      expect(initial.status).toBe(200)
      expect(initial.body.scheme).toBeNull()

      const gap = await request(app)
        .put(url)
        .set(auth(admin.accessToken))
        .send({
          bands: [
            { min: 0, max: 39, letter: 'F' },
            { min: 41, max: 100, letter: 'A' },
          ],
        })
      expect(gap.status).toBe(400)
      expect(gap.body.error.code).toBe('VALIDATION_ERROR')

      const overlap = await request(app)
        .put(url)
        .set(auth(admin.accessToken))
        .send({
          bands: [
            { min: 0, max: 40, letter: 'F' },
            { min: 40, max: 100, letter: 'A' },
          ],
        })
      expect(overlap.status).toBe(400)

      const range = await request(app)
        .put(url)
        .set(auth(admin.accessToken))
        .send({
          bands: [
            { min: 1, max: 50, letter: 'F' },
            { min: 51, max: 100, letter: 'A' },
          ],
        })
      expect(range.status).toBe(400)

      const valid = await putGrading(admin)
      expect(valid.status).toBe(200)
      expect(valid.body.scheme.bands).toHaveLength(4)
      expect(valid.body.scheme.bands.map((band: { letter: string }) => band.letter)).toEqual([
        'D',
        'C',
        'B',
        'A',
      ])

      const fetched = await request(app).get(url).set(auth(admin.accessToken))
      expect(fetched.status).toBe(200)
      expect(fetched.body.scheme.id).toBe(valid.body.scheme.id)

      // Saving again deactivates the old scheme so only one is active.
      const replaced = await putGrading(admin, [
        { min: 0, max: 49, letter: 'F' },
        { min: 50, max: 100, letter: 'P' },
      ])
      expect(replaced.status).toBe(200)
      const activeSchemes = await testPrisma.gradingScheme.findMany({
        where: { schoolId: admin.activeSchool.id, isActive: true },
      })
      expect(activeSchemes).toHaveLength(1)
      expect(activeSchemes[0]!.id).toBe(replaced.body.scheme.id)
    })

    it('validates assessment components total 100, unique names and positive integer max scores', async () => {
      const admin = await createAdmin()
      const url = `${base(admin)}/results/components`

      const initial = await request(app).get(url).set(auth(admin.accessToken))
      expect(initial.status).toBe(200)
      expect(initial.body).toEqual({ components: [], totalMaxScore: 0 })

      const badTotal = await putComponents(admin, [
        { name: 'CA', maxScore: 40 },
        { name: 'Exam', maxScore: 50 },
      ])
      expect(badTotal.status).toBe(400)
      expect(badTotal.body.error.code).toBe('VALIDATION_ERROR')

      const duplicate = await putComponents(admin, [
        { name: 'CA', maxScore: 40 },
        { name: 'ca', maxScore: 60 },
      ])
      expect(duplicate.status).toBe(400)

      const zero = await putComponents(admin, [
        { name: 'CA', maxScore: 0 },
        { name: 'Exam', maxScore: 100 },
      ])
      expect(zero.status).toBe(400)

      const decimal = await putComponents(admin, [
        { name: 'CA', maxScore: 33.5 },
        { name: 'Exam', maxScore: 66.5 },
      ])
      expect(decimal.status).toBe(400)

      const valid = await putComponents(admin)
      expect(valid.status).toBe(200)
      expect(valid.body.totalMaxScore).toBe(100)
      expect(valid.body.components.map((component: { name: string }) => component.name)).toEqual([
        'CA',
        'Exam',
      ])
    })
  })

  describe('score entry, validation, teacher scope and admin override audit', () => {
    it('validates score bounds 0..max, student class membership and component ownership', async () => {
      const admin = await createAdmin()
      const { session, classArm, subject, term, ca, exam } = await setupCore(admin)
      const student = await addStudent(admin, {
        admissionNo: 'ADM001',
        name: 'Ada Student',
        classArmId: classArm.id,
      })

      const over = await saveScores(admin, admin.accessToken, {
        classArmId: classArm.id,
        subjectId: subject.id,
        termId: term.id,
        scores: [{ studentId: student.profileId, componentId: ca.id, value: 41 }],
      })
      expect(over.status).toBe(400)

      const negative = await saveScores(admin, admin.accessToken, {
        classArmId: classArm.id,
        subjectId: subject.id,
        termId: term.id,
        scores: [{ studentId: student.profileId, componentId: ca.id, value: -1 }],
      })
      expect(negative.status).toBe(400)

      const zeroAndMax = await saveScores(admin, admin.accessToken, {
        classArmId: classArm.id,
        subjectId: subject.id,
        termId: term.id,
        scores: [
          { studentId: student.profileId, componentId: ca.id, value: 0 },
          { studentId: student.profileId, componentId: exam.id, value: 60 },
        ],
      })
      expect(zeroAndMax.status).toBe(200)

      const otherClass = await createClass(admin, session.id, 'JSS 2', 'A')
      const otherStudent = await addStudent(admin, {
        admissionNo: 'ADM002',
        name: 'Other Student',
        classArmId: otherClass.id,
      })
      const wrongClass = await saveScores(admin, admin.accessToken, {
        classArmId: classArm.id,
        subjectId: subject.id,
        termId: term.id,
        scores: [{ studentId: otherStudent.profileId, componentId: ca.id, value: 10 }],
      })
      expect(wrongClass.status).toBe(400)

      const otherSchool = await createAdmin('other@example.com', 'Other School')
      const otherSessionB = await createSession(otherSchool)
      const otherClassB = await createClass(otherSchool, otherSessionB.id, 'SSS 1', 'A')
      const otherSubjectB = await createSubject(otherSchool, otherSessionB.id, 'Biology')
      const otherTermB = await createTerm(otherSchool, otherSessionB.id)
      const otherSchoolComponent = await putComponents(otherSchool)
      const foreignComponentId = otherSchoolComponent.body.components[0].id
      const badComponent = await saveScores(admin, admin.accessToken, {
        classArmId: classArm.id,
        subjectId: subject.id,
        termId: term.id,
        scores: [{ studentId: student.profileId, componentId: foreignComponentId, value: 10 }],
      })
      expect(badComponent.status).toBe(400)
      // Referencing another school's class fails outright.
      const foreignClass = await saveScores(admin, admin.accessToken, {
        classArmId: otherClassB.id,
        subjectId: otherSubjectB.id,
        termId: otherTermB.id,
        scores: [{ studentId: student.profileId, componentId: ca.id, value: 10 }],
      })
      expect(foreignClass.status).toBe(404)
    })

    it('limits teachers to assigned class+subject and audits admin overrides', async () => {
      const admin = await createAdmin()
      const { session, classArm, subject, term, ca } = await setupCore(admin)
      const english = await createSubject(admin, session.id, 'English')
      const teacher = await addStaff(admin)
      await assignTeacher(admin, teacher.userId, classArm.id, subject.id)
      const student = await addStudent(admin, {
        admissionNo: 'ADM010',
        name: 'Grace Student',
        classArmId: classArm.id,
      })

      const assignedGrid = await request(app)
        .get(`${base(admin)}/results/grid`)
        .query({ classArmId: classArm.id, subjectId: subject.id, termId: term.id })
        .set(auth(teacher.token))
      expect(assignedGrid.status).toBe(200)
      expect(assignedGrid.body.students).toHaveLength(1)
      expect(assignedGrid.body.components).toHaveLength(2)

      const unassignedGrid = await request(app)
        .get(`${base(admin)}/results/grid`)
        .query({ classArmId: classArm.id, subjectId: english.id, termId: term.id })
        .set(auth(teacher.token))
      expect(unassignedGrid.status).toBe(403)

      const teacherSave = await saveScores(admin, teacher.token, {
        classArmId: classArm.id,
        subjectId: subject.id,
        termId: term.id,
        scores: [{ studentId: student.profileId, componentId: ca.id, value: 25 }],
      })
      expect(teacherSave.status).toBe(200)

      const teacherUnassignedSave = await saveScores(admin, teacher.token, {
        classArmId: classArm.id,
        subjectId: english.id,
        termId: term.id,
        scores: [{ studentId: student.profileId, componentId: ca.id, value: 25 }],
      })
      expect(teacherUnassignedSave.status).toBe(403)

      const adminOverride = await saveScores(admin, admin.accessToken, {
        classArmId: classArm.id,
        subjectId: subject.id,
        termId: term.id,
        scores: [{ studentId: student.profileId, componentId: ca.id, value: 35 }],
      })
      expect(adminOverride.status).toBe(200)

      const overrideAudit = await testPrisma.auditLog.findFirst({
        where: { schoolId: admin.activeSchool.id, action: 'score.override' },
      })
      expect(overrideAudit).not.toBeNull()
      expect(overrideAudit?.actorUserId).toBe(admin.user.id)
      expect(overrideAudit?.metadata).toMatchObject({
        overrides: [
          expect.objectContaining({
            studentId: student.profileId,
            componentId: ca.id,
            previousValue: 25,
            value: 35,
          }),
        ],
      })
      const updatedAudit = await testPrisma.auditLog.findFirst({
        where: { schoolId: admin.activeSchool.id, action: 'score.updated' },
      })
      expect(updatedAudit).not.toBeNull()

      // Teachers cannot use admin-only endpoints.
      const forbiddenProcess = await request(app)
        .post(`${base(admin)}/results/process`)
        .set(auth(teacher.token))
        .send({ classArmId: classArm.id, termId: term.id })
      expect(forbiddenProcess.status).toBe(403)
      const forbiddenGrading = await request(app)
        .get(`${base(admin)}/results/grading`)
        .set(auth(teacher.token))
      expect(forbiddenGrading.status).toBe(403)
    })
  })

  describe('processing math, ranking, publication and immutability', () => {
    async function setupFourStudents() {
      const admin = await createAdmin()
      const { session, classArm, subject, term, ca, exam } = await setupCore(admin)
      const english = await createSubject(admin, session.id, 'English')

      // Include class subject mappings so broadsheet shows both subjects.
      await testPrisma.classSubject.createMany({
        data: [
          { schoolId: admin.activeSchool.id, classArmId: classArm.id, subjectId: subject.id },
          { schoolId: admin.activeSchool.id, classArmId: classArm.id, subjectId: english.id },
        ],
      })

      const mk = (n: string, name: string) =>
        addStudent(admin, { admissionNo: n, name, classArmId: classArm.id })
      const s1 = await mk('ADM101', 'Ada One')
      const s2 = await mk('ADM102', 'Bola Two')
      const s3 = await mk('ADM103', 'Chi Three')
      const s4 = await mk('ADM104', 'Dayo Four')

      // Components per subject: CA 40, Exam 60.
      // S1: Math 80 (A), English 70 (A) => total 150, average 75, A, position 1
      // S2/S3: Math 40 (C), English 50 (B) => total 90, average 45, C, position 2 (tie)
      // S4: Math 30 (D), English 30 (D) => total 60, average 30, D, position 4
      const entries: Array<[typeof s1, string, number, number]> = [
        [s1, subject.id, 30, 50],
        [s1, english.id, 30, 40],
        [s2, subject.id, 20, 20],
        [s2, english.id, 20, 30],
        [s3, subject.id, 20, 20],
        [s3, english.id, 20, 30],
        [s4, subject.id, 10, 20],
        [s4, english.id, 10, 20],
      ]
      const scores = entries.flatMap(([student, subjectId, caValue, examValue]) => [
        { studentId: student.profileId, componentId: ca.id, value: caValue, subjectId },
        { studentId: student.profileId, componentId: exam.id, value: examValue, subjectId },
      ])
      for (const subjectId of [subject.id, english.id]) {
        const res = await saveScores(admin, admin.accessToken, {
          classArmId: classArm.id,
          subjectId,
          termId: term.id,
          scores: scores
            .filter((score) => score.subjectId === subjectId)
            .map(({ studentId, componentId, value }) => ({ studentId, componentId, value })),
        })
        expect(res.status).toBe(200)
      }

      return { admin, session, classArm, subject, english, term, ca, exam, s1, s2, s3, s4 }
    }

    it('computes grades at band boundaries, totals, averages and standard competition ranking', async () => {
      const { admin, classArm, subject, english, term, ca, s1, s2, s3, s4 } =
        await setupFourStudents()

      const processed = await request(app)
        .post(`${base(admin)}/results/process`)
        .set(auth(admin.accessToken))
        .send({ classArmId: classArm.id, termId: term.id })
      expect(processed.status).toBe(200)
      expect(processed.body.publication.status).toBe('REVIEW')

      const broadsheet = await request(app)
        .get(`${base(admin)}/results/broadsheet`)
        .query({ classArmId: classArm.id, termId: term.id })
        .set(auth(admin.accessToken))
      expect(broadsheet.status).toBe(200)
      const rows = broadsheet.body.students as Array<{
        studentId: string
        total: number
        average: number
        grade: string | null
        position: number
        subjectCount: number
        subjects: Array<{ subjectId: string; total: number; grade: string | null }>
      }>

      const row1 = rows.find((row) => row.studentId === s1.profileId)!
      expect(row1).toMatchObject({ total: 150, average: 75, grade: 'A', position: 1, subjectCount: 2 })
      const row1Math = row1.subjects.find((entry) => entry.subjectId === subject.id)!
      const row1English = row1.subjects.find((entry) => entry.subjectId === english.id)!
      expect(row1Math).toMatchObject({ total: 80, grade: 'A' })
      expect(row1English).toMatchObject({ total: 70, grade: 'A' })

      const row2 = rows.find((row) => row.studentId === s2.profileId)!
      expect(row2).toMatchObject({ total: 90, average: 45, grade: 'C', position: 2 })
      expect(row2.subjects.find((entry) => entry.subjectId === subject.id)).toMatchObject({
        total: 40,
        grade: 'C',
      })
      expect(row2.subjects.find((entry) => entry.subjectId === english.id)).toMatchObject({
        total: 50,
        grade: 'B',
      })

      const row3 = rows.find((row) => row.studentId === s3.profileId)!
      expect(row3).toMatchObject({ total: 90, average: 45, grade: 'C', position: 2 })

      const row4 = rows.find((row) => row.studentId === s4.profileId)!
      expect(row4).toMatchObject({ total: 60, average: 30, grade: 'D', position: 4 })

      // Persisted snapshot matches computed results.
      const summary = await testPrisma.resultSummary.findFirst({
        where: {
          studentId: s1.profileId,
          classArmId: classArm.id,
          termId: term.id,
        },
      })
      expect(summary).toMatchObject({
        total: 150,
        average: 75,
        grade: 'A',
        position: 1,
        subjectCount: 2,
      })
      expect(Array.isArray(summary?.subjects)).toBe(true)
      const subjectsJson = summary!.subjects as Array<{
        subjectName: string
        components: Array<{ name: string; maxScore: number; value: number | null }>
      }>
      expect(subjectsJson.map((entry) => entry.subjectName)).toEqual(['English', 'Mathematics'])
      expect(subjectsJson[1]!.components).toEqual([
        { componentId: expect.any(String), name: 'CA', maxScore: 40, value: 30 },
        { componentId: expect.any(String), name: 'Exam', maxScore: 60, value: 50 },
      ])

      const audit = await testPrisma.auditLog.findFirst({
        where: { action: 'result.processed', schoolId: admin.activeSchool.id },
      })
      expect(audit?.actorUserId).toBe(admin.user.id)
      expect(audit?.metadata).toMatchObject({ classArmId: classArm.id, termId: term.id, studentCount: 4 })
    })

    it('requires configuration before processing', async () => {
      const admin = await createAdmin()
      const session = await createSession(admin)
      const classArm = await createClass(admin, session.id)
      const term = await createTerm(admin, session.id)

      const noGrading = await request(app)
        .post(`${base(admin)}/results/process`)
        .set(auth(admin.accessToken))
        .send({ classArmId: classArm.id, termId: term.id })
      expect(noGrading.status).toBe(400)
      expect(noGrading.body.error.code).toBe('GRADING_NOT_CONFIGURED')

      expect((await putGrading(admin)).status).toBe(200)
      const noComponents = await request(app)
        .post(`${base(admin)}/results/process`)
        .set(auth(admin.accessToken))
        .send({ classArmId: classArm.id, termId: term.id })
      expect(noComponents.status).toBe(400)
      expect(noComponents.body.error.code).toBe('COMPONENTS_NOT_CONFIGURED')
    })

    it('publishes visibility to students only after publish, blocks edits while published, and unpublish/recompute works', async () => {
      const { admin, classArm, subject, term, ca, s1, s4 } = await setupFourStudents()
      const classTerm = { classArmId: classArm.id, termId: term.id }

      // Process (REVIEW) but do not publish yet.
      expect(
        (
          await request(app)
            .post(`${base(admin)}/results/process`)
            .set(auth(admin.accessToken))
            .send(classTerm)
        ).status,
      ).toBe(200)

      const beforePublish = await request(app)
        .get(`${base(admin)}/results/me/${term.id}`)
        .set(auth(s1.token))
      expect(beforePublish.status).toBe(404)

      const termsBefore = await request(app)
        .get(`${base(admin)}/results/me/terms`)
        .set(auth(s1.token))
      expect(termsBefore.status).toBe(200)
      expect(termsBefore.body.terms).toEqual([])

      const published = await request(app)
        .post(`${base(admin)}/results/publications/publish`)
        .set(auth(admin.accessToken))
        .send(classTerm)
      expect(published.status).toBe(200)
      expect(published.body.publication.status).toBe('PUBLISHED')
      expect(published.body.publication.publishedById).toBe(admin.user.id)
      expect(published.body.publication.publishedAt).toEqual(expect.any(String))

      const publishedAudit = await testPrisma.auditLog.findFirst({
        where: { action: 'results.published', schoolId: admin.activeSchool.id },
      })
      expect(publishedAudit?.actorUserId).toBe(admin.user.id)

      const studentResult = await request(app)
        .get(`${base(admin)}/results/me/${term.id}`)
        .set(auth(s1.token))
      expect(studentResult.status).toBe(200)
      expect(studentResult.body.student.id).toBe(s1.profileId)
      expect(studentResult.body.summary).toMatchObject({
        total: 150,
        average: 75,
        grade: 'A',
        position: 1,
      })
      expect(studentResult.body.publication.status).toBe('PUBLISHED')

      const termsAfter = await request(app)
        .get(`${base(admin)}/results/me/terms`)
        .set(auth(s1.token))
      expect(termsAfter.body.terms).toHaveLength(1)
      expect(termsAfter.body.terms[0]).toMatchObject({ termId: term.id, classArmId: classArm.id })

      // Published scores are immutable.
      const lockedEdit = await saveScores(admin, admin.accessToken, {
        classArmId: classArm.id,
        subjectId: subject.id,
        termId: term.id,
        scores: [{ studentId: s1.profileId, componentId: ca.id, value: 39 }],
      })
      expect(lockedEdit.status).toBe(409)
      expect(lockedEdit.body.error.code).toBe('RESULTS_PUBLISHED')

      const lockedProcess = await request(app)
        .post(`${base(admin)}/results/process`)
        .set(auth(admin.accessToken))
        .send(classTerm)
      expect(lockedProcess.status).toBe(409)

      // Meta edits are allowed even while published.
      const summary = await testPrisma.resultSummary.findFirst({
        where: { studentId: s1.profileId, classArmId: classArm.id, termId: term.id },
      })
      const metaEdit = await request(app)
        .patch(`${base(admin)}/results/summaries/${summary!.id}/meta`)
        .set(auth(admin.accessToken))
        .send({
          attendancePresent: 58,
          attendanceTotal: 60,
          classTeacherRemark: 'Hardworking student',
          principalRemark: 'Keep it up',
          nextTermStartsAt: '2027-01-10',
        })
      expect(metaEdit.status).toBe(200)
      expect(metaEdit.body.summary).toMatchObject({
        attendancePresent: 58,
        attendanceTotal: 60,
        classTeacherRemark: 'Hardworking student',
      })

      // Unpublish allows edits and recompute; report-card meta is preserved.
      const unpublished = await request(app)
        .post(`${base(admin)}/results/publications/unpublish`)
        .set(auth(admin.accessToken))
        .send(classTerm)
      expect(unpublished.status).toBe(200)
      expect(unpublished.body.publication.status).toBe('DRAFT')
      expect(unpublished.body.publication.publishedAt).toBeNull()

      const unpublishAudit = await testPrisma.auditLog.findFirst({
        where: { action: 'results.unpublished', schoolId: admin.activeSchool.id },
      })
      expect(unpublishAudit).not.toBeNull()

      const editAfterUnpublish = await saveScores(admin, admin.accessToken, {
        classArmId: classArm.id,
        subjectId: subject.id,
        termId: term.id,
        scores: [
          { studentId: s4.profileId, componentId: ca.id, value: 40 },
          { studentId: s4.profileId, componentId: (await testPrisma.assessmentComponent.findFirstOrThrow({ where: { schoolId: admin.activeSchool.id, name: 'Exam' } })).id, value: 60 },
        ],
      })
      expect(editAfterUnpublish.status).toBe(200)

      const reprocessed = await request(app)
        .post(`${base(admin)}/results/process`)
        .set(auth(admin.accessToken))
        .send(classTerm)
      expect(reprocessed.status).toBe(200)

      const republished = await request(app)
        .post(`${base(admin)}/results/publications/publish`)
        .set(auth(admin.accessToken))
        .send(classTerm)
      expect(republished.status).toBe(200)

      const updatedResult = await request(app)
        .get(`${base(admin)}/results/me/${term.id}`)
        .set(auth(s1.token))
      expect(updatedResult.status).toBe(200)
      expect(updatedResult.body.summary.classTeacherRemark).toBe('Hardworking student')
      expect(updatedResult.body.summary.attendancePresent).toBe(58)

      const updatedS4 = await request(app)
        .get(`${base(admin)}/results/me/${term.id}`)
        .set(auth(s4.token))
      expect(updatedS4.status).toBe(200)
      // s4 now has Math 100 + English 30 = 130, moving into position 2 behind s1 (150).
      expect(updatedS4.body.summary.total).toBe(130)
      expect(updatedS4.body.summary.position).toBe(2)
    })

    it('edits report-card meta with validation, audit and admin report card retrieval', async () => {
      const { admin, classArm, term, s1 } = await setupFourStudents()
      const classTerm = { classArmId: classArm.id, termId: term.id }
      expect(
        (
          await request(app)
            .post(`${base(admin)}/results/process`)
            .set(auth(admin.accessToken))
            .send(classTerm)
        ).status,
      ).toBe(200)
      const summary = await testPrisma.resultSummary.findFirstOrThrow({
        where: { studentId: s1.profileId, classArmId: classArm.id, termId: term.id },
      })
      const metaUrl = `${base(admin)}/results/summaries/${summary.id}/meta`

      const invalid = await request(app)
        .patch(metaUrl)
        .set(auth(admin.accessToken))
        .send({ attendancePresent: 45, attendanceTotal: 40 })
      expect(invalid.status).toBe(400)

      const negative = await request(app)
        .patch(metaUrl)
        .set(auth(admin.accessToken))
        .send({ attendancePresent: -1, attendanceTotal: 10 })
      expect(negative.status).toBe(400)

      const valid = await request(app)
        .patch(metaUrl)
        .set(auth(admin.accessToken))
        .send({
          attendancePresent: 55,
          attendanceTotal: 60,
          classTeacherRemark: 'Great work',
          principalRemark: 'Well done',
          nextTermStartsAt: '2027-01-12',
        })
      expect(valid.status).toBe(200)

      const audit = await testPrisma.auditLog.findFirst({
        where: { action: 'report_card.meta_updated', targetId: summary.id },
      })
      expect(audit).not.toBeNull()
      expect(audit?.actorUserId).toBe(admin.user.id)

      const adminCard = await request(app)
        .get(`${base(admin)}/results/report-card/${s1.profileId}`)
        .query({ termId: term.id })
        .set(auth(admin.accessToken))
      expect(adminCard.status).toBe(200)
      expect(adminCard.body.school.name).toBe(admin.activeSchool.name)
      expect(adminCard.body.student.id).toBe(s1.profileId)
      expect(adminCard.body.summary).toMatchObject({
        attendancePresent: 55,
        attendanceTotal: 60,
        classTeacherRemark: 'Great work',
        principalRemark: 'Well done',
      })
      expect(adminCard.body.summary.subjects).toHaveLength(2)

      // Student has not been published yet.
      const studentCard = await request(app)
        .get(`${base(admin)}/results/me/${term.id}`)
        .set(auth(s1.token))
      expect(studentCard.status).toBe(404)
    })

    it('enforces fee gating server-side per term using published term fees and toggle', async () => {
      const { admin, classArm, subject, term, ca, exam, s1 } = await setupFourStudents()
      const classTerm = { classArmId: classArm.id, termId: term.id }
      expect(
        (
          await request(app)
            .post(`${base(admin)}/results/publications/publish`)
            .set(auth(admin.accessToken))
            .send(classTerm)
        ).status,
      ).toBe(200)

      const schedule = await request(app)
        .post(`${base(admin)}/fees/schedules`)
        .set(auth(admin.accessToken))
        .send({ termId: term.id, classArmId: classArm.id, amount: 12500 })
      expect(schedule.status).toBe(201)
      const publishedFees = await request(app)
        .post(`${base(admin)}/fees/terms/${term.id}/publish`)
        .set(auth(admin.accessToken))
      expect(publishedFees.status).toBe(200)
      expect(publishedFees.body.publishedCount).toBe(1)

      // Materialize the student's term fee and RRR.
      const requested = await request(app)
        .post(`${base(admin)}/fees/student-fees/${s1.profileId}/terms/${term.id}/rrr`)
        .set(auth(admin.accessToken))
      expect(requested.status).toBe(200)
      expect(requested.body.termFee).toMatchObject({ amount: 12500, status: 'UNPAID' })
      const rrrId = requested.body.rrr.id as string

      // Default off: student can view even with an outstanding balance.
      const ungated = await request(app)
        .get(`${base(admin)}/results/me/${term.id}`)
        .set(auth(s1.token))
      expect(ungated.status).toBe(200)

      // Turn the setting on.
      const toggle = await request(app)
        .patch(`${base(admin)}`)
        .set(auth(admin.accessToken))
        .send({ settings: { resultsFeeGating: true } })
      expect(toggle.status).toBe(200)
      expect(toggle.body.settings.resultsFeeGating).toBe(true)

      const blocked = await request(app)
        .get(`${base(admin)}/results/me/${term.id}`)
        .set(auth(s1.token))
      expect(blocked.status).toBe(403)
      expect(blocked.body.error.code).toBe('FEE_GATING')
      expect(blocked.body.error.details).toEqual({ balance: 12500 })

      // Published list still shows the term is published even while gated.
      const termsWhileBlocked = await request(app)
        .get(`${base(admin)}/results/me/terms`)
        .set(auth(s1.token))
      expect(termsWhileBlocked.status).toBe(200)
      expect(termsWhileBlocked.body.terms).toHaveLength(1)

      // Gating checks the term of the result only: an unpaid term A does not
      // block a published result in term B (which has no term fee yet).
      const secondTerm = await request(app)
        .post(`${base(admin)}/academic/terms`)
        .set(auth(admin.accessToken))
        .send({ sessionId: term.sessionId, name: 'Second Term', isCurrent: false })
      expect(secondTerm.status).toBe(201)
      const termBId = secondTerm.body.id as string
      const saveTermB = await saveScores(admin, admin.accessToken, {
        classArmId: classArm.id,
        subjectId: subject.id,
        termId: termBId,
        scores: [
          { studentId: s1.profileId, componentId: ca.id, value: 35 },
          { studentId: s1.profileId, componentId: exam.id, value: 55 },
        ],
      })
      expect(saveTermB.status).toBe(200)
      const publishedTermB = await request(app)
        .post(`${base(admin)}/results/publications/publish`)
        .set(auth(admin.accessToken))
        .send({ classArmId: classArm.id, termId: termBId })
      expect(publishedTermB.status).toBe(200)
      const termBAllowed = await request(app)
        .get(`${base(admin)}/results/me/${termBId}`)
        .set(auth(s1.token))
      expect(termBAllowed.status).toBe(200)

      // Settle term A's RRR in full: access is allowed.
      const paid = await request(app)
        .post(`${base(admin)}/fees/rrrs/${rrrId}/mock-pay`)
        .set(auth(admin.accessToken))
      expect(paid.status).toBe(200)
      const allowed = await request(app)
        .get(`${base(admin)}/results/me/${term.id}`)
        .set(auth(s1.token))
      expect(allowed.status).toBe(200)
    })

    it('exports the broadsheet as an Excel workbook', async () => {
      const { admin, classArm, term } = await setupFourStudents()
      const res = await request(app)
        .get(`${base(admin)}/results/broadsheet/export`)
        .query({ classArmId: classArm.id, termId: term.id })
        .set(auth(admin.accessToken))
        .buffer(true)
        .parse(binaryParser)
      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toContain(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
      expect(res.headers['content-disposition']).toContain('attachment')
      expect(res.headers['content-disposition']).toContain('.xlsx')
      expect((res.body as Buffer).subarray(0, 2).toString()).toBe('PK')
      expect((res.body as Buffer).length).toBeGreaterThan(100)
    })

    it('enforces tenant isolation and role boundaries', async () => {
      const adminA = await createAdmin('admina@example.com', 'School A')
      const adminB = await createAdmin('adminb@example.com', 'School B')

      const sessionA = await createSession(adminA)
      const classA = await createClass(adminA, sessionA.id)
      const subjectA = await createSubject(adminA, sessionA.id, 'History')
      const termA = await createTerm(adminA, sessionA.id)
      expect((await putGrading(adminA)).status).toBe(200)
      const componentsA = await putComponents(adminA)
      expect(componentsA.status).toBe(200)
      const caA = componentsA.body.components.find(
        (component: { name: string }) => component.name === 'CA',
      )
      const studentA = await addStudent(adminA, {
        admissionNo: 'TA001',
        name: 'Tenant A Student',
        classArmId: classA.id,
      })
      expect(
        (
          await saveScores(adminA, adminA.accessToken, {
            classArmId: classA.id,
            subjectId: subjectA.id,
            termId: termA.id,
            scores: [{ studentId: studentA.profileId, componentId: caA.id, value: 30 }],
          })
        ).status,
      ).toBe(200)
      expect(
        (
          await request(app)
            .post(`${base(adminA)}/results/publications/publish`)
            .set(auth(adminA.accessToken))
            .send({ classArmId: classA.id, termId: termA.id })
        ).status,
      ).toBe(200)
      const summaryA = await testPrisma.resultSummary.findFirstOrThrow({
        where: { studentId: studentA.profileId, classArmId: classA.id, termId: termA.id },
      })

      // School B admin cannot hit School A endpoints or resources.
      expect(
        (await request(app).get(`${base(adminA)}/results/grading`).set(auth(adminB.accessToken)))
          .status,
      ).toBe(403)
      expect(
        (
          await request(app)
            .get(`${base(adminA)}/results/me/${termA.id}`)
            .set(auth(studentA.token))
            .set(auth(adminB.accessToken))
        ).status,
      ).toBe(403)

      // School B admin using School A's IDs inside their own school scope gets 404.
      const foreignBroadsheet = await request(app)
        .get(`${base(adminB)}/results/broadsheet`)
        .query({ classArmId: classA.id, termId: termA.id })
        .set(auth(adminB.accessToken))
      expect(foreignBroadsheet.status).toBe(404)

      const foreignMeta = await request(app)
        .patch(`${base(adminB)}/results/summaries/${summaryA.id}/meta`)
        .set(auth(adminB.accessToken))
        .send({ principalRemark: 'Cross tenant' })
      expect(foreignMeta.status).toBe(404)

      const foreignReportCard = await request(app)
        .get(`${base(adminB)}/results/report-card/${studentA.profileId}`)
        .query({ termId: termA.id })
        .set(auth(adminB.accessToken))
      expect(foreignReportCard.status).toBe(404)

      // Student cannot call admin endpoints or other schools; teachers cannot either.
      const studentAdminCall = await request(app)
        .get(`${base(adminA)}/results/report-card/${studentA.profileId}`)
        .query({ termId: termA.id })
        .set(auth(studentA.token))
      expect(studentAdminCall.status).toBe(403)

      const studentOtherSchool = await request(app)
        .get(`${base(adminB)}/results/me/terms`)
        .set(auth(studentA.token))
      expect(studentOtherSchool.status).toBe(403)

      const teacherA = await addStaff(adminA, 'teachera@example.com')
      const teacherOtherSchool = await request(app)
        .get(`${base(adminB)}/results/grading`)
        .set(auth(teacherA.token))
      expect(teacherOtherSchool.status).toBe(403)
    })
  })
})
