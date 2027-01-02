import ExcelJS from 'exceljs'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import { testPrisma } from './db.js'

type AdminSession = {
  user: { id: string }
  activeSchool: { id: string; slug: string }
  accessToken: string
}

async function createAdmin(email = 'admin@example.com', schoolName = 'Oak Ridge School') {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: 'password123',
    schoolName,
  })
  expect(res.status).toBe(201)
  return res.body as AdminSession
}

const sessionIds = new Map<string, string>()

async function getSessionId(admin: AdminSession) {
  const cached = sessionIds.get(admin.activeSchool.id)
  if (cached) return cached
  const existing = await request(app)
    .get(`/api/schools/${admin.activeSchool.id}/academic/sessions`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
  expect(existing.status).toBe(200)
  if (existing.body.sessions.length > 0) {
    sessionIds.set(admin.activeSchool.id, existing.body.sessions[0].id)
    return existing.body.sessions[0].id as string
  }
  const res = await request(app)
    .post(`/api/schools/${admin.activeSchool.id}/academic/sessions`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ name: '2026/2027' })
  expect(res.status).toBe(201)
  sessionIds.set(admin.activeSchool.id, res.body.id)
  return res.body.id as string
}

async function createClass(admin: AdminSession, level = 'JSS 1', arm = 'A') {
  const sessionId = await getSessionId(admin)
  const res = await request(app)
    .post(`/api/schools/${admin.activeSchool.id}/academic/classes`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ sessionId, level, arm })
  expect(res.status).toBe(201)
  return res.body as { id: string; level: string; arm: string; sessionId: string }
}

async function addStaff(admin: AdminSession, email = 'teacher@example.com') {
  const passwordHash = await hashPassword('password123')
  const user = await testPrisma.user.create({
    data: { email, name: 'Teacher One', passwordHash },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STAFF' },
  })
  const login = await request(app).post('/api/auth/login').send({ email, password: 'password123' })
  expect(login.status).toBe(200)
  return { userId: user.id, token: login.body.accessToken as string }
}

function binaryParser(
  res: NodeJS.ReadableStream,
  callback: (err: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = []
  res.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
  res.on('end', () => callback(null, Buffer.concat(chunks)))
}

const TEMPLATE_HEADERS = [
  'Admission No',
  'Full Name',
  'Class',
  'Email',
  'Phone',
  'Gender',
  'Date of Birth',
  'Guardian Name',
  'Guardian Phone',
]

type TestRow = {
  admissionNo?: string
  fullName?: string
  className?: string
  email?: string
  phone?: string
  gender?: string
  dateOfBirth?: string
  guardianName?: string
  guardianPhone?: string
}

async function buildWorkbook(rows: TestRow[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Students')
  sheet.addRow(TEMPLATE_HEADERS)
  for (const row of rows) {
    sheet.addRow([
      row.admissionNo ?? '',
      row.fullName ?? '',
      row.className ?? '',
      row.email ?? '',
      row.phone ?? '',
      row.gender ?? '',
      row.dateOfBirth ?? '',
      row.guardianName ?? '',
      row.guardianPhone ?? '',
    ])
  }
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

function studentsBase(admin: AdminSession) {
  return `/api/schools/${admin.activeSchool.id}/students`
}

const VALID_ROWS = [
  {
    admissionNo: 'ADM001',
    fullName: 'Ada Obi',
    className: 'JSS 1 A',
    email: 'ada.obi@example.com',
    phone: '08012345678',
    gender: 'Female',
    dateOfBirth: '2012-09-14',
    guardianName: 'Mr Obi',
    guardianPhone: '08087654321',
  },
  {
    admissionNo: 'ADM002',
    fullName: 'Tunde Ade',
    className: 'JSS 1 A',
    email: 'tunde.ade@example.com',
    phone: '+2348023456789',
    gender: 'Male',
    dateOfBirth: '2012-03-02',
    guardianName: 'Mrs Ade',
    guardianPhone: '',
  },
]

async function uploadValidate(
  admin: AdminSession,
  buffer: Buffer,
  passwordFields: string[] = ['admissionNo', 'fullName'],
) {
  return request(app)
    .post(`${studentsBase(admin)}/import/validate`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .field('sessionId', await getSessionId(admin))
    .field('passwordFields', JSON.stringify(passwordFields))
    .attach('file', buffer, 'students.xlsx')
}

async function commitImport(
  admin: AdminSession,
  rows: TestRow[],
  passwordFields: string[] = ['admissionNo', 'fullName'],
) {
  return request(app)
    .post(`${studentsBase(admin)}/import/commit`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({
      sessionId: await getSessionId(admin),
      fileName: 'students.xlsx',
      passwordFields,
      rows,
    })
}

describe('student Excel import and credentials', () => {
  it('downloads the import template as an Excel workbook', async () => {
    const admin = await createAdmin()

    const res = await request(app)
      .get(`${studentsBase(admin)}/import/template`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .buffer(true)
      .parse(binaryParser)

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    expect(res.headers['content-disposition']).toContain('student-import-template.xlsx')
    expect(Buffer.isBuffer(res.body)).toBe(true)
    expect((res.body as Buffer).subarray(0, 2).toString()).toBe('PK')
  })

  it('validates uploaded rows and reports per-row errors without persisting', async () => {
    const admin = await createAdmin()
    await createClass(admin)

    const workbook = await buildWorkbook([
      VALID_ROWS[0]!,
      { ...VALID_ROWS[1]!, phone: 'not-a-phone' },
      { ...VALID_ROWS[1]!, admissionNo: 'ADM003', className: 'JSS 9 Z' },
      { ...VALID_ROWS[1]!, admissionNo: 'ADM001' },
      { ...VALID_ROWS[1]!, admissionNo: 'ADM004', fullName: '' },
      { ...VALID_ROWS[1]!, admissionNo: 'ADM005', dateOfBirth: '31/02/2012' },
    ])

    const res = await uploadValidate(admin, workbook)
    expect(res.status).toBe(200)
    expect(res.body.summary).toEqual({ total: 6, valid: 1, invalid: 5 })

    const [valid, badPhone, badClass, duplicate, missingName, badDob] = res.body.rows
    expect(valid).toMatchObject({ rowNumber: 2, admissionNo: 'ADM001', valid: true, errors: [] })
    expect(valid.classArmId).toBeTruthy()
    expect(badPhone.valid).toBe(false)
    expect(badPhone.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'phone' })]),
    )
    expect(badClass.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'className' })]),
    )
    expect(duplicate.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'admissionNo' })]),
    )
    expect(missingName.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'fullName' })]),
    )
    expect(badDob.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'dateOfBirth' })]),
    )

    expect(await testPrisma.studentProfile.count()).toBe(0)
    expect(await testPrisma.user.count()).toBe(1)

    const missingPhone = await uploadValidate(
      admin,
      await buildWorkbook([{ ...VALID_ROWS[0]!, phone: '' }]),
      ['phone', 'fullName'],
    )
    expect(missingPhone.status).toBe(200)
    expect(missingPhone.body.summary.invalid).toBe(1)
    expect(missingPhone.body.rows[0].errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'passwordFields' })]),
    )
  })

  it('flags recipes that are missing selected fields or too short', async () => {
    const admin = await createAdmin()
    await createClass(admin)

    const missingGuardian = await uploadValidate(
      admin,
      await buildWorkbook([{ ...VALID_ROWS[0]!, guardianPhone: '' }]),
      ['fullName', 'guardianPhone'],
    )
    expect(missingGuardian.status).toBe(200)
    expect(missingGuardian.body.summary.invalid).toBe(1)
    expect(missingGuardian.body.rows[0].errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'passwordFields' })]),
    )

    const shortRecipe = await uploadValidate(
      admin,
      await buildWorkbook([{ ...VALID_ROWS[0]!, admissionNo: 'A1', fullName: 'Bo' }]),
      ['admissionNo', 'fullName'],
    )
    expect(shortRecipe.status).toBe(200)
    expect(shortRecipe.body.summary.invalid).toBe(1)
    expect(shortRecipe.body.rows[0].errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'passwordFields' })]),
    )
  })

  it('rejects missing or non-Excel uploads and malformed password field payloads', async () => {
    const admin = await createAdmin()

    const missingFile = await request(app)
      .post(`${studentsBase(admin)}/import/validate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .field('sessionId', await getSessionId(admin))
      .field('passwordFields', JSON.stringify(['admissionNo', 'fullName']))
    expect(missingFile.status).toBe(400)
    expect(missingFile.body.error.code).toBe('VALIDATION_ERROR')

    const badFile = await request(app)
      .post(`${studentsBase(admin)}/import/validate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .field('sessionId', await getSessionId(admin))
      .field('passwordFields', JSON.stringify(['admissionNo', 'fullName']))
      .attach('file', Buffer.from('not an excel file'), 'students.xlsx')
    expect(badFile.status).toBe(400)
    expect(badFile.body.error.code).toBe('INVALID_FILE')

    const badFields = await request(app)
      .post(`${studentsBase(admin)}/import/validate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .field('sessionId', await getSessionId(admin))
      .field('passwordFields', '{not-json')
      .attach('file', await buildWorkbook([VALID_ROWS[0]!]), 'students.xlsx')
    expect(badFields.status).toBe(400)
    expect(badFields.body.error.code).toBe('VALIDATION_ERROR')

    const noFields = await request(app)
      .post(`${studentsBase(admin)}/import/validate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .field('sessionId', await getSessionId(admin))
      .field('passwordFields', JSON.stringify([]))
      .attach('file', await buildWorkbook([VALID_ROWS[0]!]), 'students.xlsx')
    expect(noFields.status).toBe(400)
    expect(noFields.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('refuses to commit invalid rows and commits valid rows atomically', async () => {
    const admin = await createAdmin()
    const classArm = await createClass(admin)

    const invalid = await commitImport(admin, [
      VALID_ROWS[0]!,
      { ...VALID_ROWS[1]!, className: 'Unknown Class' },
    ])
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('IMPORT_VALIDATION_FAILED')
    expect(await testPrisma.studentProfile.count()).toBe(0)

    const res = await commitImport(admin, VALID_ROWS)
    expect(res.status).toBe(201)
    expect(res.body.importedCount).toBe(2)
    expect(res.body.jobId).toEqual(expect.any(String))

    const users = await testPrisma.user.findMany({
      where: { memberships: { some: { schoolId: admin.activeSchool.id, role: 'STUDENT' } } },
      include: { studentProfile: { include: { enrollments: true } }, memberships: true },
      orderBy: { username: 'asc' },
    })
    expect(users).toHaveLength(2)

    const ada = users.find((user) => user.username === 'ADM001')!
    expect(ada).toMatchObject({
      name: 'Ada Obi',
      email: 'ada.obi@example.com',
      phone: '+2348012345678',
      mustChangePassword: true,
    })
    expect(ada.studentProfile).toMatchObject({
      schoolId: admin.activeSchool.id,
      admissionNo: 'ADM001',
      phone: '+2348012345678',
      guardianPhone: '+2348087654321',
      status: 'ACTIVE',
      initialPasswordFields: ['admissionNo', 'fullName'],
    })
    expect(ada.studentProfile?.enrollments).toEqual([
      expect.objectContaining({ sessionId: classArm.sessionId, classArmId: classArm.id }),
    ])
    expect(ada.memberships).toEqual([
      expect.objectContaining({ schoolId: admin.activeSchool.id, role: 'STUDENT', status: 'ACTIVE' }),
    ])

    const channel = await testPrisma.announcementChannel.findFirst({
      where: { schoolId: admin.activeSchool.id, type: 'SMS', value: '+2348012345678' },
      include: { links: true },
    })
    expect(channel).toMatchObject({ verifiedAt: null })
    expect(channel?.links).toEqual([
      expect.objectContaining({ userId: ada.id, relationship: 'SELF', verifiedAt: null }),
    ])

    const job = await testPrisma.importJob.findUnique({ where: { id: res.body.jobId } })
    expect(job).toMatchObject({
      schoolId: admin.activeSchool.id,
      sessionId: classArm.sessionId,
      type: 'STUDENTS',
      fileName: 'students.xlsx',
      status: 'COMPLETED',
    })
    expect(job?.completedAt).toBeInstanceOf(Date)

    const audit = await testPrisma.auditLog.findFirst({ where: { action: 'students.imported' } })
    expect(audit).toMatchObject({
      schoolId: admin.activeSchool.id,
      actorUserId: admin.user.id,
      targetId: res.body.jobId,
    })
  })

  it('lists and exports initial credentials and audits access', async () => {
    const admin = await createAdmin()
    await createClass(admin)
    const committed = await commitImport(admin, VALID_ROWS)
    expect(committed.status).toBe(201)
    const jobId = committed.body.jobId as string

    const credentials = await request(app)
      .get(`${studentsBase(admin)}/credentials?jobId=${jobId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(credentials.status).toBe(200)
    expect(credentials.body.credentials).toEqual([
      expect.objectContaining({
        admissionNo: 'ADM001',
        fullName: 'Ada Obi',
        classLabel: 'JSS 1 A',
        initialPassword: 'ADM001AdaObi',
      }),
      expect.objectContaining({ admissionNo: 'ADM002', initialPassword: 'ADM002TundeAde' }),
    ])
    expect(
      await testPrisma.auditLog.findFirst({ where: { action: 'students.credentials_viewed' } }),
    ).toMatchObject({ schoolId: admin.activeSchool.id, targetId: jobId })

    const first = credentials.body.credentials[0] as { studentId: string }
    const single = await request(app)
      .get(`${studentsBase(admin)}/${first.studentId}/credentials`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(single.status).toBe(200)
    expect(single.body.initialPassword).toBe('ADM001AdaObi')
    expect(
      await testPrisma.auditLog.findFirst({ where: { action: 'student.credentials_viewed' } }),
    ).toMatchObject({ targetId: first.studentId })

    const exported = await request(app)
      .get(`${studentsBase(admin)}/credentials/export?jobId=${jobId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .buffer(true)
      .parse(binaryParser)
    expect(exported.status).toBe(200)
    expect(exported.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    expect((exported.body as Buffer).subarray(0, 2).toString()).toBe('PK')
    expect(
      await testPrisma.auditLog.findFirst({ where: { action: 'students.credentials_exported' } }),
    ).toMatchObject({ targetId: jobId })

    const exportWithoutJob = await request(app)
      .get(`${studentsBase(admin)}/credentials/export`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .buffer(true)
      .parse(binaryParser)
    expect(exportWithoutJob.status).toBe(200)
  })
})

describe('student roster management', () => {
  it('lists, filters, creates, edits and toggles students', async () => {
    const admin = await createAdmin()
    const classArm = await createClass(admin)
    const otherClass = await createClass(admin, 'JSS 2', 'B')
    await commitImport(admin, VALID_ROWS)

    const auth = { Authorization: `Bearer ${admin.accessToken}` }
    const base = studentsBase(admin)

    const all = await request(app).get(base).set(auth)
    expect(all.status).toBe(200)
    expect(all.body.students).toHaveLength(2)

    const searched = await request(app).get(`${base}?search=ada`).set(auth)
    expect(searched.body.students).toHaveLength(1)
    expect(searched.body.students[0].admissionNo).toBe('ADM001')

    const byClass = await request(app).get(`${base}?classArmId=${classArm.id}`).set(auth)
    expect(byClass.body.students).toHaveLength(2)

    const created = await request(app).post(base).set(auth).send({
      admissionNo: 'ADM003',
      fullName: 'Ngozi Eze',
      classArmId: otherClass.id,
      email: 'ngozi.eze@example.com',
      phone: '08033334444',
      passwordFields: ['admissionNo', 'fullName'],
    })
    expect(created.status).toBe(201)
    expect(created.body.initialPassword).toBe('ADM003NgoziEze')
    const studentId = created.body.student.id as string

    const duplicate = await request(app)
      .post(base)
      .set(auth)
      .send({
        admissionNo: 'adm003',
        fullName: 'Another Name',
        classArmId: classArm.id,
        email: 'another@example.com',
        phone: '08099990000',
        passwordFields: ['admissionNo', 'fullName'],
      })
    expect(duplicate.status).toBe(400)
    expect(duplicate.body.error.code).toBe('VALIDATION_ERROR')

    const badRecipe = await request(app)
      .post(base)
      .set(auth)
      .send({
        admissionNo: 'A1',
        fullName: 'Bo',
        classArmId: classArm.id,
        email: 'bo@example.com',
        phone: '08099990001',
        passwordFields: ['admissionNo', 'fullName'],
      })
    expect(badRecipe.status).toBe(400)

    const updated = await request(app)
      .patch(`${base}/${studentId}`)
      .set(auth)
      .send({ fullName: 'Ngozi Ada Eze', gender: 'Female' })
    expect(updated.status).toBe(200)
    expect(updated.body).toMatchObject({
      fullName: 'Ngozi Ada Eze',
      gender: 'Female',
    })
    const moved = await request(app)
      .post(`${base}/${studentId}/enrollments`)
      .set(auth)
      .send({ sessionId: classArm.sessionId, classArmId: classArm.id })
    expect(moved.status).toBe(200)
    expect(moved.body).toMatchObject({ classArmId: classArm.id, classLabel: 'JSS 1 A' })

    const studentUser = await testPrisma.studentProfile.findUniqueOrThrow({
      where: { id: studentId },
    })
    const loginBefore = await request(app).post('/api/auth/student-login').send({
      schoolSlug: admin.activeSchool.slug,
      admissionNumber: 'ADM003',
      password: 'ADM003NgoziEze',
    })
    expect(loginBefore.status).toBe(200)

    const deactivated = await request(app)
      .patch(`${base}/${studentId}/status`)
      .set(auth)
      .send({ status: 'INACTIVE' })
    expect(deactivated.status).toBe(200)
    expect(deactivated.body.status).toBe('INACTIVE')

    const membership = await testPrisma.membership.findUnique({
      where: { userId_schoolId: { userId: studentUser.userId, schoolId: admin.activeSchool.id } },
    })
    expect(membership?.status).toBe('SUSPENDED')

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: loginBefore.body.refreshToken })
    expect(refresh.status).toBe(401)

    const inactiveLogin = await request(app).post('/api/auth/student-login').send({
      schoolSlug: admin.activeSchool.slug,
      admissionNumber: 'ADM003',
      password: 'ADM003NgoziEze',
    })
    expect(inactiveLogin.status).toBe(401)

    const inactiveList = await request(app).get(`${base}?status=INACTIVE`).set(auth)
    expect(inactiveList.body.students).toHaveLength(1)

    const reactivated = await request(app)
      .patch(`${base}/${studentId}/status`)
      .set(auth)
      .send({ status: 'ACTIVE' })
    expect(reactivated.status).toBe(200)
    expect(reactivated.body.status).toBe('ACTIVE')

    const loginAfter = await request(app).post('/api/auth/student-login').send({
      schoolSlug: admin.activeSchool.slug,
      admissionNumber: 'ADM003',
      password: 'ADM003NgoziEze',
    })
    expect(loginAfter.status).toBe(200)
  })

  it('scopes student endpoints to school admins and the owning tenant', async () => {
    const first = await createAdmin('first@example.com', 'First School')
    const second = await createAdmin('second@example.com', 'Second School')
    await createClass(first)
    await commitImport(first, VALID_ROWS.slice(0, 1))
    const staff = await addStaff(first)

    const firstStudent = await testPrisma.studentProfile.findFirstOrThrow({
      where: { schoolId: first.activeSchool.id },
    })

    expect((await request(app).get(studentsBase(first))).status).toBe(401)

    const staffList = await request(app)
      .get(studentsBase(first))
      .set('Authorization', `Bearer ${staff.token}`)
    expect(staffList.status).toBe(403)

    const staffImport = await request(app)
      .post(`${studentsBase(first)}/import/commit`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ sessionId: await getSessionId(first), passwordFields: ['admissionNo', 'fullName'], rows: VALID_ROWS })
    expect(staffImport.status).toBe(403)

    const crossList = await request(app)
      .get(studentsBase(first))
      .set('Authorization', `Bearer ${second.accessToken}`)
    expect(crossList.status).toBe(403)

    const crossPatch = await request(app)
      .patch(`${studentsBase(second)}/${firstStudent.id}`)
      .set('Authorization', `Bearer ${second.accessToken}`)
      .send({ fullName: 'Hacked Name' })
    expect(crossPatch.status).toBe(404)

    const crossReset = await request(app)
      .post(`${studentsBase(second)}/${firstStudent.id}/reset-password`)
      .set('Authorization', `Bearer ${second.accessToken}`)
    expect(crossReset.status).toBe(404)

    const unchanged = await testPrisma.user.findUnique({ where: { id: firstStudent.userId } })
    expect(unchanged?.name).toBe('Ada Obi')
  })
})

describe('student first login, onboarding gate and admin reset', () => {
  it('gates API access until password change and channel verification, then unblocks', async () => {
    const admin = await createAdmin()
    await createClass(admin)
    const committed = await commitImport(admin, VALID_ROWS.slice(0, 1))
    expect(committed.status).toBe(201)
    const student = await testPrisma.studentProfile.findFirstOrThrow({
      where: { schoolId: admin.activeSchool.id },
    })
    const base = `/api/schools/${admin.activeSchool.id}`

    const wrongPassword = await request(app).post('/api/auth/student-login').send({
      schoolSlug: admin.activeSchool.slug,
      admissionNumber: 'ADM001',
      password: 'wrong-password',
    })
    expect(wrongPassword.status).toBe(401)
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS')

    const wrongSchool = await request(app).post('/api/auth/student-login').send({
      schoolSlug: 'not-this-school',
      admissionNumber: 'ADM001',
      password: 'ADM001AdaObi',
    })
    expect(wrongSchool.status).toBe(401)

    const login = await request(app).post('/api/auth/student-login').send({
      schoolSlug: admin.activeSchool.slug,
      admissionNumber: 'adm001',
      password: 'ADM001AdaObi',
    })
    expect(login.status).toBe(200)
    expect(login.body.user).toMatchObject({ name: 'Ada Obi', mustChangePassword: true })
    expect(login.body.activeSchool).toMatchObject({
      id: admin.activeSchool.id,
      role: 'STUDENT',
    })
    expect(login.body.onboarding).toEqual({
      required: true,
      mustChangePassword: true,
      requiresChannel: true,
      hasVerifiedChannel: false,
    })
    const token = login.body.accessToken as string
    const refreshToken = login.body.refreshToken as string
    const auth = { Authorization: `Bearer ${token}` }

    const blocked = await request(app).get(`${base}/academic/classes`).set(auth)
    expect(blocked.status).toBe(403)
    expect(blocked.body.error.code).toBe('ONBOARDING_REQUIRED')

    const blockedSchool = await request(app).get(`/api/schools/${admin.activeSchool.id}`).set(auth)
    expect(blockedSchool.status).toBe(403)
    expect(blockedSchool.body.error.code).toBe('ONBOARDING_REQUIRED')

    const weak = await request(app)
      .post('/api/auth/change-password')
      .set(auth)
      .send({ currentPassword: 'ADM001AdaObi', newPassword: 'short', refreshToken })
    expect(weak.status).toBe(400)
    expect(weak.body.error.code).toBe('VALIDATION_ERROR')

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set(auth)
      .send({
        currentPassword: 'ADM001AdaObi',
        newPassword: 'Str0ngPass!',
        refreshToken,
      })
    expect(changed.status).toBe(200)

    // The current session survives the forced password change.
    const refreshed = await request(app).post('/api/auth/refresh').send({ refreshToken })
    expect(refreshed.status).toBe(200)
    const nextToken = refreshed.body.accessToken as string
    const nextRefresh = refreshed.body.refreshToken as string
    const nextAuth = { Authorization: `Bearer ${nextToken}` }

    const stillBlocked = await request(app).get(`${base}/academic/classes`).set(nextAuth)
    expect(stillBlocked.status).toBe(403)
    expect(stillBlocked.body.error.code).toBe('ONBOARDING_REQUIRED')

    const me = await request(app).get('/api/auth/me').set(nextAuth)
    expect(me.status).toBe(200)
    expect(me.body.user.mustChangePassword).toBe(false)
    expect(me.body.onboarding).toEqual({
      required: true,
      mustChangePassword: false,
      requiresChannel: true,
      hasVerifiedChannel: false,
    })

    const channels = await request(app).get('/api/channels').set(nextAuth)
    expect(channels.status).toBe(200)
    expect(channels.body.channels).toHaveLength(1)
    expect(channels.body.channels[0]).toMatchObject({
      type: 'SMS',
      value: '+2348012345678',
      relationship: 'SELF',
      verified: false,
    })
    const channelId = channels.body.channels[0].id as string

    const noOtp = await request(app)
      .post(`/api/channels/${channelId}/verify`)
      .set(nextAuth)
      .send({ otp: '123456' })
    expect(noOtp.status).toBe(400)
    expect(noOtp.body.error.code).toBe('OTP_EXPIRED')

    const sent = await request(app).post(`/api/channels/${channelId}/send-otp`).set(nextAuth)
    expect(sent.status).toBe(200)
    expect(sent.body.otpSent).toBe(true)
    expect(sent.body.devOtp).toMatch(/^\d{6}$/)
    const otp = sent.body.devOtp as string
    const wrongOtp = otp === '000000' ? '111111' : '000000'

    const invalid = await request(app)
      .post(`/api/channels/${channelId}/verify`)
      .set(nextAuth)
      .send({ otp: wrongOtp })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('INVALID_OTP')

    const verified = await request(app)
      .post(`/api/channels/${channelId}/verify`)
      .set(nextAuth)
      .send({ otp })
    expect(verified.status).toBe(200)
    expect(verified.body).toMatchObject({ id: channelId, verified: true })
    expect(verified.body.verifiedAt).toBeTruthy()

    const audit = await testPrisma.auditLog.findFirst({ where: { action: 'channel.verified' } })
    expect(audit).toMatchObject({
      schoolId: admin.activeSchool.id,
      actorUserId: student.userId,
      targetId: channelId,
    })

    const unblocked = await request(app).get(`${base}/academic/classes`).set(nextAuth)
    expect(unblocked.status).toBe(200)

    const meAfter = await request(app).get('/api/auth/me').set(nextAuth)
    expect(meAfter.body.onboarding).toEqual({
      required: false,
      mustChangePassword: false,
      requiresChannel: true,
      hasVerifiedChannel: true,
    })

    const emailChannel = await request(app).post('/api/channels').set(nextAuth).send({
      type: 'EMAIL',
      value: 'ADA@Example.com',
    })
    expect(emailChannel.status).toBe(201)
    expect(emailChannel.body.channel).toMatchObject({
      type: 'EMAIL',
      value: 'ada@example.com',
      verified: false,
    })
    const verifiedEmail = await request(app)
      .post(`/api/channels/${emailChannel.body.channel.id}/verify`)
      .set(nextAuth)
      .send({ otp: emailChannel.body.devOtp })
    expect(verifiedEmail.status).toBe(200)

    const badChannel = await request(app)
      .post('/api/channels')
      .set(nextAuth)
      .send({ type: 'SMS', value: 'abc' })
    expect(badChannel.status).toBe(400)

    // Clean up: the session we used above is still valid for logout.
    const logout = await request(app)
      .post('/api/auth/logout')
      .set(nextAuth)
      .send({ refreshToken: nextRefresh })
    expect(logout.status).toBe(204)
  })

  it('admin fallback reset restores the recipe password, forces change and revokes sessions', async () => {
    const admin = await createAdmin()
    await createClass(admin)
    await commitImport(admin, VALID_ROWS.slice(0, 1))
    const student = await testPrisma.studentProfile.findFirstOrThrow({
      where: { schoolId: admin.activeSchool.id },
    })

    const login = await request(app).post('/api/auth/student-login').send({
      schoolSlug: admin.activeSchool.slug,
      admissionNumber: 'ADM001',
      password: 'ADM001AdaObi',
    })
    expect(login.status).toBe(200)
    const auth = { Authorization: `Bearer ${login.body.accessToken}` }

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set(auth)
      .send({
        currentPassword: 'ADM001AdaObi',
        newPassword: 'Str0ngPass!',
        refreshToken: login.body.refreshToken,
      })
    expect(changed.status).toBe(200)

    const reset = await request(app)
      .post(`${studentsBase(admin)}/${student.id}/reset-password`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(reset.status).toBe(200)
    expect(reset.body).toEqual({
      message: 'Password reset to the initial password recipe',
      temporaryPassword: 'ADM001AdaObi',
    })

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'student.password_reset' },
    })
    expect(audit).toMatchObject({
      schoolId: admin.activeSchool.id,
      actorUserId: admin.user.id,
      targetId: student.id,
    })

    const user = await testPrisma.user.findUniqueOrThrow({ where: { id: student.userId } })
    expect(user.mustChangePassword).toBe(true)

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: login.body.refreshToken })
    expect(refresh.status).toBe(401)

    const oldPassword = await request(app).post('/api/auth/student-login').send({
      schoolSlug: admin.activeSchool.slug,
      admissionNumber: 'ADM001',
      password: 'Str0ngPass!',
    })
    expect(oldPassword.status).toBe(401)

    const recipePassword = await request(app).post('/api/auth/student-login').send({
      schoolSlug: admin.activeSchool.slug,
      admissionNumber: 'ADM001',
      password: 'ADM001AdaObi',
    })
    expect(recipePassword.status).toBe(200)
    expect(recipePassword.body.onboarding.mustChangePassword).toBe(true)
    expect(recipePassword.body.onboarding.required).toBe(true)
  })
})
