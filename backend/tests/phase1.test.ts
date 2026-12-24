import ExcelJS from 'exceljs'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { testPrisma } from './db.js'

const PASSWORD = 'password123'

type AdminSession = {
  userId: string
  schoolId: string
  schoolSlug: string
  token: string
}

async function createAdmin(email = 'admin@example.com', schoolName = 'Oak Ridge School'): Promise<AdminSession> {
  const res = await request(app).post('/api/auth/signup').send({
    name: 'School Admin',
    email,
    password: PASSWORD,
    schoolName,
  })
  expect(res.status).toBe(201)
  return {
    userId: res.body.user.id,
    schoolId: res.body.activeSchool.id,
    schoolSlug: res.body.activeSchool.slug,
    token: res.body.accessToken,
  }
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

async function setupAcademics(admin: AdminSession) {
  const session = await request(app)
    .post(`/api/schools/${admin.schoolId}/academics/sessions`)
    .set(auth(admin.token))
    .send({ name: '2025/2026', startDate: '2025-09-01', endDate: '2026-07-31' })
  expect(session.status).toBe(201)

  const term = await request(app)
    .post(`/api/schools/${admin.schoolId}/academics/terms`)
    .set(auth(admin.token))
    .send({ sessionId: session.body.id, name: 'First Term', isCurrent: true })
  expect(term.status).toBe(201)

  const classArm = await request(app)
    .post(`/api/schools/${admin.schoolId}/academics/class-arms`)
    .set(auth(admin.token))
    .send({ level: 'SS 3', arm: 'A' })
  expect(classArm.status).toBe(201)

  const subject = await request(app)
    .post(`/api/schools/${admin.schoolId}/academics/subjects`)
    .set(auth(admin.token))
    .send({ name: 'Mathematics', code: 'MTH' })
  expect(subject.status).toBe(201)

  const classSubject = await request(app)
    .post(`/api/schools/${admin.schoolId}/academics/class-arms/${classArm.body.id}/subjects`)
    .set(auth(admin.token))
    .send({ subjectId: subject.body.id })
  expect(classSubject.status).toBe(201)

  return {
    sessionId: session.body.id as string,
    termId: term.body.id as string,
    classArmId: classArm.body.id as string,
    subjectId: subject.body.id as string,
  }
}

async function buildWorkbook(rows: Array<Record<string, string | number>>): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Students')
  sheet.columns = [
    { header: 'Admission No', key: 'admissionNo' },
    { header: 'Full Name', key: 'name' },
    { header: 'Class/Arm', key: 'className' },
    { header: 'Gender', key: 'gender' },
    { header: 'Date of Birth', key: 'dob' },
    { header: 'Phone', key: 'phone' },
    { header: 'Guardian Name', key: 'guardianName' },
    { header: 'Guardian Phone', key: 'guardianPhone' },
    { header: 'Guardian Email', key: 'guardianEmail' },
  ]
  for (const row of rows) sheet.addRow(row)
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

async function upload(
  token: string,
  schoolId: string,
  action: 'validate' | 'commit',
  buffer: Buffer,
  fileName = 'students.xlsx',
) {
  return request(app)
    .post(`/api/schools/${schoolId}/students/import/${action}`)
    .set(auth(token))
    .attach('file', buffer, {
      filename: fileName,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
}

async function importStudent(
  admin: AdminSession,
  classArmId: string,
  overrides: Partial<{ admissionNo: string; phone: string; name: string; className: string }> = {},
) {
  const row = {
    admissionNo: overrides.admissionNo ?? 'ADM/2026/001',
    name: overrides.name ?? 'Ada Obi',
    className: overrides.className ?? 'SS 3 A',
    gender: 'FEMALE',
    dob: '2010-05-14',
    phone: overrides.phone ?? '08031234567',
    guardianName: 'Mr Obi',
    guardianPhone: '08039876543',
    guardianEmail: 'guardian@example.com',
  }
  void classArmId
  const buffer = await buildWorkbook([row])
  const commit = await upload(admin.token, admin.schoolId, 'commit', buffer)
  expect(commit.status).toBe(201)
  const profile = await testPrisma.studentProfile.findFirstOrThrow({
    where: { schoolId: admin.schoolId, admissionNo: overrides.admissionNo ?? 'ADM/2026/001' },
  })
  return { profile, row }
}

async function loginStudent(schoolSlug: string, admissionNo: string, password: string) {
  return request(app).post('/api/auth/login').send({
    identifier: admissionNo,
    schoolSlug,
    password,
  })
}

describe('Phase 1 admin setup APIs', () => {
  it('updates profile settings and module toggles and validates input', async () => {
    const admin = await createAdmin()

    const res = await request(app)
      .patch(`/api/schools/${admin.schoolId}`)
      .set(auth(admin.token))
      .send({
        settings: {
          logoUrl: 'https://cdn.example.com/logo.png',
          primaryColor: '#181E4B',
          secondaryColor: '#F1A501',
          mgtEmails: ['owner@example.com'],
          motto: 'Learn and lead',
        },
        modules: { results: true, announcements: true, website: false },
      })

    expect(res.status).toBe(200)
    expect(res.body.settings).toMatchObject({
      logoUrl: 'https://cdn.example.com/logo.png',
      primaryColor: '#181E4B',
      secondaryColor: '#F1A501',
      mgtEmails: ['owner@example.com'],
      contactEmail: 'admin@example.com',
    })
    expect(res.body.modules).toEqual({ results: true, announcements: true, website: false })

    const invalid = await request(app)
      .patch(`/api/schools/${admin.schoolId}`)
      .set(auth(admin.token))
      .send({ settings: { primaryColor: 'blue' } })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'school.updated', schoolId: admin.schoolId },
    })
    expect(audit).not.toBeNull()
  })

  it('supports academic CRUD, current-term switching and tenant isolation', async () => {
    const first = await createAdmin('first@example.com', 'First School')
    const second = await createAdmin('second@example.com', 'Second School')
    const academics = await setupAcademics(first)

    const secondTerm = await request(app)
      .post(`/api/schools/${first.schoolId}/academics/terms`)
      .set(auth(first.token))
      .send({ sessionId: academics.sessionId, name: 'Second Term' })
    expect(secondTerm.status).toBe(201)

    const current = await request(app)
      .post(`/api/schools/${first.schoolId}/academics/terms/${academics.termId}/current`)
      .set(auth(first.token))
    expect(current.status).toBe(200)

    const terms = await request(app)
      .get(`/api/schools/${first.schoolId}/academics/terms`)
      .set(auth(first.token))
    expect(terms.status).toBe(200)
    expect(terms.body.filter((term: { isCurrent: boolean }) => term.isCurrent)).toHaveLength(1)
    expect(terms.body.find((term: { isCurrent: boolean }) => term.isCurrent).id).toBe(academics.termId)

    const classArms = await request(app)
      .get(`/api/schools/${first.schoolId}/academics/class-arms`)
      .set(auth(first.token))
    expect(classArms.body[0].subjects).toHaveLength(1)

    const crossTenant = await request(app)
      .get(`/api/schools/${first.schoolId}/academics/terms`)
      .set(auth(second.token))
    expect(crossTenant.status).toBe(403)
    expect(crossTenant.body.error.code).toBe('FORBIDDEN')

    const duplicateSubject = await request(app)
      .post(`/api/schools/${first.schoolId}/academics/subjects`)
      .set(auth(first.token))
      .send({ name: 'Mathematics' })
    expect(duplicateSubject.status).toBe(409)
    expect(duplicateSubject.body.error.code).toBe('SUBJECT_EXISTS')

    const removeSubject = await request(app)
      .delete(`/api/schools/${first.schoolId}/academics/class-arms/${academics.classArmId}/subjects/${academics.subjectId}`)
      .set(auth(first.token))
    expect(removeSubject.status).toBe(204)
  })

  it('rejects deleting a class arm that still has students', async () => {
    const admin = await createAdmin()
    const academics = await setupAcademics(admin)
    await importStudent(admin, academics.classArmId)

    const res = await request(app)
      .delete(`/api/schools/${admin.schoolId}/academics/class-arms/${academics.classArmId}`)
      .set(auth(admin.token))
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('CLASS_ARM_IN_USE')
  })
})

describe('Phase 1 student Excel import', () => {
  it('downloads an Excel template with a required phone column and instructions', async () => {
    const admin = await createAdmin()
    const res = await request(app)
      .get(`/api/schools/${admin.schoolId}/students/import/template`)
      .set(auth(admin.token))
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => chunks.push(chunk))
        response.on('end', () => callback(null, Buffer.concat(chunks)))
      })

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toContain('spreadsheetml')
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(res.body)
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(['Students', 'Instructions'])
    const headers = (workbook.getWorksheet('Students')!.getRow(1).values as string[]).slice(1)
    expect(headers).toContain('Phone')
    expect(headers).toContain('Admission No')
  })

  it('validates row errors without persisting anything', async () => {
    const admin = await createAdmin()
    await setupAcademics(admin)
    await importStudent(admin, '', { admissionNo: 'ADM/EXISTING', phone: '08030000001' })
    const jobsBefore = await testPrisma.importJob.count({ where: { schoolId: admin.schoolId } })

    const buffer = await buildWorkbook([
      { admissionNo: '', name: 'Missing Adm', className: 'SS 3 A', phone: '08030000002' },
      { admissionNo: 'ADM/BADPHONE', name: 'Bad Phone', className: 'SS 3 A', phone: '123' },
      { admissionNo: 'ADM/UNKNOWN', name: 'Unknown Class', className: 'SS 1 Z', phone: '08030000003' },
      { admissionNo: 'ADM/EXISTING', name: 'Existing', className: 'SS 3 A', phone: '08030000004' },
      { admissionNo: 'ADM/EXISTINGPHONE', name: 'Existing Phone', className: 'SS 3 A', phone: '08030000001' },
      { admissionNo: 'ADM/DUP', name: 'Dup One', className: 'SS 3 A', phone: '08030000005' },
      { admissionNo: 'ADM/DUP', name: 'Dup Two', className: 'SS 3 A', phone: '08030000005' },
      { admissionNo: 'ADM/GUARD', name: 'Bad Guardian', className: 'SS 3 A', phone: '08030000006', guardianEmail: 'bad' },
    ])

    const res = await upload(admin.token, admin.schoolId, 'validate', buffer)
    expect(res.status).toBe(200)
    expect(res.body.summary).toEqual({ totalRows: 8, validRows: 1, invalidRows: 7 })

    const errorsByRow = new Map<number, string[]>()
    for (const row of res.body.rows) errorsByRow.set(row.rowNumber, row.errors)
    expect(errorsByRow.get(2)).toContain('Admission number is required')
    expect(errorsByRow.get(3)).toContain('Phone number is invalid')
    expect(errorsByRow.get(4).join(' ')).toContain('Unknown class')
    expect(errorsByRow.get(5).join(' ')).toContain('Admission number already exists')
    expect(errorsByRow.get(6).join(' ')).toContain('Phone number is already used')
    expect(errorsByRow.get(8).join(' ')).toContain('Phone number duplicates row 7')
    expect(errorsByRow.get(8).join(' ')).toContain('Admission number duplicates row 7')
    expect(errorsByRow.get(9).join(' ')).toContain('Guardian email is invalid')

    const count = await testPrisma.studentProfile.count({ where: { schoolId: admin.schoolId } })
    expect(count).toBe(1)
    expect(await testPrisma.importJob.count({ where: { schoolId: admin.schoolId } })).toBe(jobsBefore)
  })

  it('accepts 10-digit phones and international formats, commits an import job and creates onboarding accounts', async () => {
    const admin = await createAdmin()
    const academics = await setupAcademics(admin)
    const buffer = await buildWorkbook([
      {
        admissionNo: 'adm/2026/001',
        name: 'Ada Obi',
        className: 'ss 3 a',
        gender: 'F',
        dob: '2010-05-14',
        phone: 8031234567,
        guardianName: 'Mr Obi',
        guardianPhone: '08039876543',
        guardianEmail: 'Guardian@Example.com',
      },
      {
        admissionNo: 'ADM/2026/002',
        name: 'Chidi Eze',
        className: 'SS 3 A',
        gender: 'MALE',
        phone: '+44 7700 900123',
      },
    ])

    const commit = await upload(admin.token, admin.schoolId, 'commit', buffer)
    expect(commit.status).toBe(201)
    expect(commit.body.created).toBe(2)

    const job = await testPrisma.importJob.findFirstOrThrow({ where: { schoolId: admin.schoolId } })
    expect(job.status).toBe('COMPLETED')
    expect(job.report).toMatchObject({ created: 2, totalRows: 2 })
    expect(job.fileName).toBe('students.xlsx')

    const student = await testPrisma.studentProfile.findFirstOrThrow({
      where: { schoolId: admin.schoolId, admissionNo: 'ADM/2026/001' },
      include: { user: true, classArm: true },
    })
    expect(student.phone).toBe('+2348031234567')
    expect(student.classArmId).toBe(academics.classArmId)
    expect(student.guardianEmail).toBe('guardian@example.com')
    expect(student.dob?.toISOString().slice(0, 10)).toBe('2010-05-14')
    expect(student.user.mustChangePassword).toBe(true)
    expect(student.user.username).toBe('ADM/2026/001')

    const membership = await testPrisma.membership.findUniqueOrThrow({
      where: { userId_schoolId: { userId: student.userId, schoolId: admin.schoolId } },
    })
    expect(membership.role).toBe('STUDENT')

    const login = await loginStudent(admin.schoolSlug, 'adm/2026/001', '+2348031234567')
    expect(login.status).toBe(200)
    expect(login.body.onboardingRequired).toBe(true)
    expect(login.body.activeSchool.role).toBe('STUDENT')

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'students.imported', schoolId: admin.schoolId },
    })
    expect(audit?.actorUserId).toBe(admin.userId)
  })

  it('rejects commit with validation errors, records a failed import job, and rejects non-Excel files', async () => {
    const admin = await createAdmin()
    await setupAcademics(admin)
    const buffer = await buildWorkbook([
      { admissionNo: 'ADM/1', name: 'No Phone', className: 'SS 3 A', phone: '' },
    ])
    const commit = await upload(admin.token, admin.schoolId, 'commit', buffer)
    expect(commit.status).toBe(422)
    expect(commit.body.error.code).toBe('IMPORT_VALIDATION_FAILED')

    const job = await testPrisma.importJob.findFirstOrThrow({ where: { schoolId: admin.schoolId } })
    expect(job.status).toBe('FAILED')

    const badFile = await upload(admin.token, admin.schoolId, 'validate', Buffer.from('hello'), 'students.csv')
    expect(badFile.status).toBe(400)
    expect(badFile.body.error.code).toBe('INVALID_FILE_TYPE')
  })

  it('lists and exports credentials and audits views', async () => {
    const admin = await createAdmin()
    const academics = await setupAcademics(admin)
    await importStudent(admin, academics.classArmId)

    const credentials = await request(app)
      .get(`/api/schools/${admin.schoolId}/students/credentials`)
      .set(auth(admin.token))
    expect(credentials.status).toBe(200)
    expect(credentials.body).toHaveLength(1)
    expect(credentials.body[0]).toMatchObject({
      admissionNo: 'ADM/2026/001',
      phone: '+2348031234567',
    })

    const viewAudit = await testPrisma.auditLog.findFirst({
      where: { action: 'student.credentials_viewed', schoolId: admin.schoolId },
    })
    expect(viewAudit).not.toBeNull()

    const exported = await request(app)
      .get(`/api/schools/${admin.schoolId}/students/credentials/export`)
      .set(auth(admin.token))
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => chunks.push(chunk))
        response.on('end', () => callback(null, Buffer.concat(chunks)))
      })

    expect(exported.status).toBe(200)
    expect(exported.headers['content-type']).toContain('spreadsheetml')
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(exported.body)
    const row = workbook.getWorksheet('Credential slips')!.getRow(2).values as string[]
    expect(row).toContain('ADM/2026/001')
    expect(row).toContain('+2348031234567')
  })
})

describe('Phase 1 student roster, onboarding gate and reset', () => {
  it('supports manual add, edit, clear optional fields, deactivate/reactivate and enforces phone uniqueness per school', async () => {
    const first = await createAdmin('first@example.com', 'First School')
    const second = await createAdmin('second@example.com', 'Second School')
    const firstAcademics = await setupAcademics(first)
    const secondAcademics = await setupAcademics(second)

    const created = await request(app)
      .post(`/api/schools/${first.schoolId}/students`)
      .set(auth(first.token))
      .send({
        name: 'Manual Student',
        admissionNo: 'man/001',
        classArmId: firstAcademics.classArmId,
        phone: '08035550001',
        gender: 'MALE',
        dob: '2011-02-03',
        guardianName: 'Guardian',
        guardianEmail: 'guardian@example.com',
      })
    expect(created.status).toBe(201)
    expect(created.body.admissionNo).toBe('MAN/001')
    expect(created.body.phone).toBe('+2348035550001')
    expect(created.body.mustChangePassword).toBe(true)

    const duplicate = await request(app)
      .post(`/api/schools/${first.schoolId}/students`)
      .set(auth(first.token))
      .send({
        name: 'Second Student',
        admissionNo: 'MAN/002',
        classArmId: firstAcademics.classArmId,
        phone: '08035550001',
      })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('STUDENT_PHONE_TAKEN')

    const otherSchool = await request(app)
      .post(`/api/schools/${second.schoolId}/students`)
      .set(auth(second.token))
      .send({
        name: 'Same Phone Other School',
        admissionNo: 'MAN/001',
        classArmId: secondAcademics.classArmId,
        phone: '08035550001',
      })
    expect(otherSchool.status).toBe(201)

    const updated = await request(app)
      .patch(`/api/schools/${first.schoolId}/students/${created.body.id}`)
      .set(auth(first.token))
      .send({ name: 'Edited Student', gender: '', dob: '', guardianName: '', guardianEmail: '' })
    expect(updated.status).toBe(200)
    expect(updated.body).toMatchObject({
      name: 'Edited Student',
      gender: null,
      dob: null,
      guardianName: null,
      guardianEmail: null,
    })

    const deactivated = await request(app)
      .patch(`/api/schools/${first.schoolId}/students/${created.body.id}/status`)
      .set(auth(first.token))
      .send({ status: 'INACTIVE' })
    expect(deactivated.status).toBe(200)
    expect(deactivated.body.status).toBe('INACTIVE')

    const blockedLogin = await loginStudent(first.schoolSlug, 'MAN/001', '+2348035550001')
    expect(blockedLogin.status).toBe(401)

    const reactivated = await request(app)
      .patch(`/api/schools/${first.schoolId}/students/${created.body.id}/status`)
      .set(auth(first.token))
      .send({ status: 'ACTIVE' })
    expect(reactivated.status).toBe(200)
    expect(reactivated.body.status).toBe('ACTIVE')

    const filtered = await request(app)
      .get(`/api/schools/${first.schoolId}/students`)
      .query({ classArmId: firstAcademics.classArmId, search: 'edited' })
      .set(auth(first.token))
    expect(filtered.status).toBe(200)
    expect(filtered.body).toHaveLength(1)
  })

  it('blocks onboarding endpoints before password change and channel verification, then unblocks', async () => {
    const admin = await createAdmin()
    const academics = await setupAcademics(admin)
    await importStudent(admin, academics.classArmId)

    const login = await loginStudent(admin.schoolSlug, 'ADM/2026/001', '+2348031234567')
    expect(login.status).toBe(200)
    const token = login.body.accessToken as string
    expect(login.body.onboardingRequired).toBe(true)

    const blockedSchool = await request(app)
      .get(`/api/schools/${admin.schoolId}`)
      .set(auth(token))
    expect(blockedSchool.status).toBe(403)
    expect(blockedSchool.body.error.code).toBe('ONBOARDING_REQUIRED')

    const blockedChannels = await request(app)
      .get(`/api/schools/${admin.schoolId}/channels`)
      .set(auth(token))
    expect(blockedChannels.status).toBe(403)
    expect(blockedChannels.body.error.code).toBe('ONBOARDING_REQUIRED')

    const wrongCurrent = await request(app)
      .post('/api/auth/change-password')
      .set(auth(token))
      .send({ currentPassword: 'wrong-password', newPassword: 'newpassword123' })
    expect(wrongCurrent.status).toBe(400)

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set(auth(token))
      .send({ currentPassword: '+2348031234567', newPassword: 'newpassword123' })
    expect(changed.status).toBe(200)

    const stillBlocked = await request(app)
      .get(`/api/schools/${admin.schoolId}`)
      .set(auth(token))
    expect(stillBlocked.status).toBe(403)
    expect(stillBlocked.body.error.code).toBe('ONBOARDING_REQUIRED')

    const meAfterPassword = await request(app).get('/api/auth/me').set(auth(token))
    expect(meAfterPassword.status).toBe(200)
    expect(meAfterPassword.body.onboardingRequired).toBe(true)
    expect(meAfterPassword.body.user.mustChangePassword).toBe(false)

    const addChannel = await request(app)
      .post(`/api/schools/${admin.schoolId}/channels`)
      .set(auth(token))
      .send({ type: 'EMAIL', value: 'ada.student@example.com' })
    expect(addChannel.status).toBe(201)
    expect(addChannel.body.devOtp).toMatch(/^\d{6}$/)
    const channelId = addChannel.body.channel.id as string

    const badVerify = await request(app)
      .post(`/api/schools/${admin.schoolId}/channels/${channelId}/verify`)
      .set(auth(token))
      .send({ code: '000000' })
    expect(badVerify.status).toBe(400)
    expect(badVerify.body.error.code).toBe('INVALID_OTP')

    const resend = await request(app)
      .post(`/api/schools/${admin.schoolId}/channels/${channelId}/resend`)
      .set(auth(token))
    expect(resend.status).toBe(200)
    const otp = resend.body.devOtp as string

    const verified = await request(app)
      .post(`/api/schools/${admin.schoolId}/channels/${channelId}/verify`)
      .set(auth(token))
      .send({ code: otp })
    expect(verified.status).toBe(200)
    expect(verified.body.verified).toBe(true)

    const meAfterChannel = await request(app).get('/api/auth/me').set(auth(token))
    expect(meAfterChannel.body.onboardingRequired).toBe(false)

    const unblocked = await request(app)
      .get(`/api/schools/${admin.schoolId}`)
      .set(auth(token))
    expect(unblocked.status).toBe(200)

    const channels = await request(app)
      .get(`/api/schools/${admin.schoolId}/channels`)
      .set(auth(token))
    expect(channels.status).toBe(200)
    expect(channels.body).toHaveLength(1)
    expect(channels.body[0]).toMatchObject({ type: 'EMAIL', value: 'ada.student@example.com' })
  })

  it('requires admission number + school slug for student login and allows admin fallback reset with audit and token revocation', async () => {
    const admin = await createAdmin()
    const academics = await setupAcademics(admin)
    await importStudent(admin, academics.classArmId)

    const wrongSlug = await loginStudent('other-school', 'ADM/2026/001', '+2348031234567')
    expect(wrongSlug.status).toBe(401)

    const missingSlug = await request(app).post('/api/auth/login').send({
      identifier: 'ADM/2026/001',
      password: '+2348031234567',
    })
    expect(missingSlug.status).toBe(400)

    const login = await loginStudent(admin.schoolSlug, 'ADM/2026/001', '+2348031234567')
    expect(login.status).toBe(200)
    const studentId = (await testPrisma.studentProfile.findFirstOrThrow({
      where: { schoolId: admin.schoolId },
    })).id

    const reset = await request(app)
      .post(`/api/schools/${admin.schoolId}/students/${studentId}/reset-password`)
      .set(auth(admin.token))
    expect(reset.status).toBe(200)
    expect(reset.body.mustChangePassword).toBe(true)

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'student.password_reset', schoolId: admin.schoolId },
    })
    expect(audit?.actorUserId).toBe(admin.userId)

    const activeTokens = await testPrisma.refreshToken.count({
      where: { userId: login.body.user.id, revokedAt: null },
    })
    expect(activeTokens).toBe(0)

    const relogin = await loginStudent(admin.schoolSlug, 'ADM/2026/001', '+2348031234567')
    expect(relogin.status).toBe(200)
    expect(relogin.body.onboardingRequired).toBe(true)
  })
})

describe('Phase 1 staff invites and teaching assignments', () => {
  it('creates, resends and revokes invites; accepts an invite; and manages teaching assignments', async () => {
    const admin = await createAdmin()
    const academics = await setupAcademics(admin)

    const invite = await request(app)
      .post(`/api/schools/${admin.schoolId}/staff/invites`)
      .set(auth(admin.token))
      .send({ email: 'Teacher@Example.com' })
    expect(invite.status).toBe(201)
    expect(invite.body.invite).toMatchObject({ email: 'teacher@example.com', status: 'PENDING', role: 'STAFF' })
    expect(invite.body.devToken).toEqual(expect.any(String))
    expect(invite.body.devInviteUrl).toContain('/accept-invite?token=')

    const duplicate = await request(app)
      .post(`/api/schools/${admin.schoolId}/staff/invites`)
      .set(auth(admin.token))
      .send({ email: 'teacher@example.com' })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('INVITE_PENDING')

    const resent = await request(app)
      .post(`/api/schools/${admin.schoolId}/staff/invites/${invite.body.invite.id}/resend`)
      .set(auth(admin.token))
    expect(resent.status).toBe(200)
    expect(resent.body.devToken).not.toBe(invite.body.devToken)

    const revokeTarget = await request(app)
      .post(`/api/schools/${admin.schoolId}/staff/invites`)
      .set(auth(admin.token))
      .send({ email: 'revoked@example.com' })
    expect(revokeTarget.status).toBe(201)
    const revoked = await request(app)
      .post(`/api/schools/${admin.schoolId}/staff/invites/${revokeTarget.body.invite.id}/revoke`)
      .set(auth(admin.token))
    expect(revoked.status).toBe(200)
    expect(revoked.body.status).toBe('REVOKED')

    const list = await request(app)
      .get(`/api/schools/${admin.schoolId}/staff/invites`)
      .set(auth(admin.token))
    expect(list.status).toBe(200)
    expect(list.body).toHaveLength(2)
    expect(list.body.map((item: { status: string }) => item.status).sort()).toEqual(['PENDING', 'REVOKED'])

    const token = resent.body.devToken as string
    const preview = await request(app).get(`/api/auth/invites/${token}`)
    expect(preview.status).toBe(200)
    expect(preview.body).toMatchObject({
      email: 'teacher@example.com',
      role: 'STAFF',
      school: { id: admin.schoolId, name: 'Oak Ridge School' },
    })

    const accepted = await request(app).post('/api/auth/accept-invite').send({
      token,
      name: 'Teacher One',
      password: 'teacherpass123',
    })
    expect(accepted.status).toBe(201)
    expect(accepted.body.activeSchool).toMatchObject({ id: admin.schoolId, role: 'STAFF' })
    expect(accepted.body.onboardingRequired).toBe(false)
    const staffToken = accepted.body.accessToken as string
    const staffUserId = accepted.body.user.id as string

    const reuse = await request(app).post('/api/auth/accept-invite').send({
      token,
      name: 'Teacher One',
      password: 'teacherpass123',
    })
    expect(reuse.status).toBe(400)
    expect(reuse.body.error.code).toBe('INVITE_INVALID')

    const myStaff = await request(app)
      .get(`/api/schools/${admin.schoolId}/staff/me`)
      .set(auth(staffToken))
    expect(myStaff.status).toBe(200)
    expect(myStaff.body).toMatchObject({ userId: staffUserId, name: 'Teacher One', assignments: [] })

    const staffList = await request(app)
      .get(`/api/schools/${admin.schoolId}/staff`)
      .set(auth(admin.token))
    expect(staffList.status).toBe(200)
    expect(staffList.body[0]).toMatchObject({
      userId: staffUserId,
      name: 'Teacher One',
      email: 'teacher@example.com',
      assignments: [],
    })

    const assignment = await request(app)
      .post(`/api/schools/${admin.schoolId}/staff/${staffUserId}/assignments`)
      .set(auth(admin.token))
      .send({ classArmId: academics.classArmId, subjectId: academics.subjectId })
    expect(assignment.status).toBe(201)
    expect(assignment.body.classArm.label).toBe('SS 3 A')
    expect(assignment.body.subject.name).toBe('Mathematics')

    const duplicateAssignment = await request(app)
      .post(`/api/schools/${admin.schoolId}/staff/${staffUserId}/assignments`)
      .set(auth(admin.token))
      .send({ classArmId: academics.classArmId, subjectId: academics.subjectId })
    expect(duplicateAssignment.status).toBe(409)

    const updatedStaffList = await request(app)
      .get(`/api/schools/${admin.schoolId}/staff`)
      .set(auth(admin.token))
    expect(updatedStaffList.body[0].assignments).toHaveLength(1)

    const staffForbidden = await request(app)
      .get(`/api/schools/${admin.schoolId}/staff/invites`)
      .set(auth(staffToken))
    expect(staffForbidden.status).toBe(403)

    const removed = await request(app)
      .delete(`/api/schools/${admin.schoolId}/staff/assignments/${assignment.body.id}`)
      .set(auth(admin.token))
    expect(removed.status).toBe(204)
  })

  it('prevents inviting an existing member and rejects tenant-crossing assignments', async () => {
    const first = await createAdmin('first@example.com', 'First School')
    const second = await createAdmin('second@example.com', 'Second School')
    const firstAcademics = await setupAcademics(first)
    const secondAcademics = await setupAcademics(second)

    const memberInvite = await request(app)
      .post(`/api/schools/${first.schoolId}/staff/invites`)
      .set(auth(first.token))
      .send({ email: 'first@example.com' })
    expect(memberInvite.status).toBe(409)
    expect(memberInvite.body.error.code).toBe('ALREADY_MEMBER')

    const invite = await request(app)
      .post(`/api/schools/${first.schoolId}/staff/invites`)
      .set(auth(first.token))
      .send({ email: 'teacher@example.com' })
    const accepted = await request(app).post('/api/auth/accept-invite').send({
      token: invite.body.devToken,
      name: 'Teacher One',
      password: 'teacherpass123',
    })
    expect(accepted.status).toBe(201)
    const staffUserId = accepted.body.user.id as string

    const crossAssignment = await request(app)
      .post(`/api/schools/${first.schoolId}/staff/${staffUserId}/assignments`)
      .set(auth(first.token))
      .send({ classArmId: secondAcademics.classArmId, subjectId: secondAcademics.subjectId })
    expect(crossAssignment.status).toBe(404)

    const crossList = await request(app)
      .get(`/api/schools/${first.schoolId}/staff`)
      .set(auth(second.token))
    expect(crossList.status).toBe(403)

    void firstAcademics
  })
})
