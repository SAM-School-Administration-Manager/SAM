import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashToken } from '../src/lib/tokens.js'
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

function staffBase(admin: AdminSession) {
  return `/api/schools/${admin.activeSchool.id}/staff`
}

async function createSession(admin: AdminSession) {
  const res = await request(app)
    .post(`/api/schools/${admin.activeSchool.id}/academic/sessions`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ name: '2026/2027' })
  expect(res.status).toBe(201)
  return res.body as { id: string }
}

async function createInvite(
  admin: AdminSession,
  email = 'teacher@example.com',
  expiresInDays = 7,
) {
  const res = await request(app)
    .post(`${staffBase(admin)}/invites`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ email, expiresInDays })
  expect(res.status).toBe(201)
  return res.body as {
    invite: { id: string; email: string; role: string; status: string; resendCount: number }
    inviteUrl: string
    devToken: string
  }
}

describe('staff invites', () => {
  it('creates, lists, resends and revokes a hashed invite', async () => {
    const admin = await createAdmin()
    const created = await createInvite(admin, 'Teacher@Example.com')
    expect(created.invite).toMatchObject({
      email: 'teacher@example.com',
      role: 'STAFF',
      status: 'PENDING',
      resendCount: 0,
    })
    expect(created.inviteUrl).toContain('/accept-invite?token=')
    expect(created.devToken).toEqual(expect.any(String))

    const stored = await testPrisma.invite.findUniqueOrThrow({
      where: { id: created.invite.id },
    })
    expect(stored.tokenHash).toBe(hashToken(created.devToken))
    expect(stored.tokenHash).not.toBe(created.devToken)

    const audit = await testPrisma.auditLog.findFirst({ where: { action: 'staff.invite_created' } })
    expect(audit).toMatchObject({
      schoolId: admin.activeSchool.id,
      actorUserId: admin.user.id,
      targetId: created.invite.id,
    })

    const duplicate = await request(app)
      .post(`${staffBase(admin)}/invites`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ email: 'teacher@example.com' })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('INVITE_PENDING')

    const list = await request(app)
      .get(`${staffBase(admin)}/invites`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(list.status).toBe(200)
    expect(list.body.invites).toHaveLength(1)
    expect(list.body.invites[0]).toMatchObject({ id: created.invite.id, status: 'PENDING' })

    const resent = await request(app)
      .post(`${staffBase(admin)}/invites/${created.invite.id}/resend`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(resent.status).toBe(200)
    expect(resent.body.invite.resendCount).toBe(1)
    expect(resent.body.devToken).not.toBe(created.devToken)

    const oldPreview = await request(app).get(`/api/invites/${created.devToken}`)
    expect(oldPreview.status).toBe(404)
    expect(oldPreview.body.error.code).toBe('INVITE_INVALID')

    const preview = await request(app).get(`/api/invites/${resent.body.devToken}`)
    expect(preview.status).toBe(200)
    expect(preview.body.invite).toMatchObject({
      email: 'teacher@example.com',
      role: 'STAFF',
      school: { id: admin.activeSchool.id, slug: admin.activeSchool.slug },
    })

    const revoked = await request(app)
      .post(`${staffBase(admin)}/invites/${created.invite.id}/revoke`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(revoked.status).toBe(200)
    expect(revoked.body.invite.status).toBe('REVOKED')

    const afterRevoke = await request(app).get(`/api/invites/${resent.body.devToken}`)
    expect(afterRevoke.status).toBe(404)
  })

  it('accepts an invite, creates the staff member and invalidates the invite', async () => {
    const admin = await createAdmin()
    const created = await createInvite(admin)

    const accepted = await request(app)
      .post(`/api/invites/${created.devToken}/accept`)
      .send({ name: 'Grace Teacher', password: 'teacherpass123' })
    expect(accepted.status).toBe(200)
    expect(accepted.body).toMatchObject({
      user: { email: 'teacher@example.com', name: 'Grace Teacher' },
      school: { id: admin.activeSchool.id, name: 'Oak Ridge School', role: 'STAFF' },
    })
    expect(accepted.body.user).not.toHaveProperty('passwordHash')
    expect(accepted.body.onboarding.required).toBe(false)

    const user = await testPrisma.user.findUniqueOrThrow({
      where: { email: 'teacher@example.com' },
      include: { memberships: true, staffProfile: true },
    })
    expect(user.memberships).toEqual([
      expect.objectContaining({
        schoolId: admin.activeSchool.id,
        role: 'STAFF',
        status: 'ACTIVE',
      }),
    ])
    expect(user.staffProfile).toMatchObject({ schoolId: admin.activeSchool.id })

    const invite = await testPrisma.invite.findUniqueOrThrow({
      where: { id: created.invite.id },
    })
    expect(invite.acceptedAt).toBeInstanceOf(Date)

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'staff.invite_accepted' },
    })
    expect(audit).toMatchObject({ actorUserId: user.id, targetId: created.invite.id })

    const reuse = await request(app)
      .post(`/api/invites/${created.devToken}/accept`)
      .send({ name: 'Someone Else', password: 'anotherpass123' })
    expect(reuse.status).toBe(404)
    expect(reuse.body.error.code).toBe('INVITE_INVALID')

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'teacher@example.com', password: 'teacherpass123' })
    expect(login.status).toBe(200)
    expect(login.body.activeSchool).toMatchObject({
      id: admin.activeSchool.id,
      role: 'STAFF',
    })

    const resendAccepted = await request(app)
      .post(`${staffBase(admin)}/invites/${created.invite.id}/resend`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(resendAccepted.status).toBe(409)
    expect(resendAccepted.body.error.code).toBe('INVITE_ACCEPTED')
  })

  it('rejects expired or unknown invites and attaches existing accounts', async () => {
    const admin = await createAdmin()
    const created = await createInvite(admin, 'second@example.com')
    await testPrisma.invite.update({
      where: { id: created.invite.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    })

    const expiredPreview = await request(app).get(`/api/invites/${created.devToken}`)
    expect(expiredPreview.status).toBe(404)

    const expiredAccept = await request(app)
      .post(`/api/invites/${created.devToken}/accept`)
      .send({ name: 'Late Teacher', password: 'teacherpass123' })
    expect(expiredAccept.status).toBe(404)

    const unknown = await request(app).get('/api/invites/totally-made-up-token')
    expect(unknown.status).toBe(404)

    const existingDomain = await createAdmin('existing@example.com', 'Other School')
    expect(existingDomain.user.id).toBeTruthy()

    const fresh = await createInvite(admin, 'existing@example.com')
    const attach = await request(app)
      .post(`/api/invites/${fresh.devToken}/accept`)
      .send({ name: 'Existing Teacher', password: 'newpassword123' })
    expect(attach.status).toBe(200)
    expect(attach.body.school.id).toBe(admin.activeSchool.id)

    const logins = await request(app)
      .post('/api/auth/login')
      .send({ email: 'existing@example.com', password: 'newpassword123' })
    expect(logins.status).toBe(200)
    expect(logins.body.schools).toHaveLength(2)

    const alreadyMember = await testPrisma.membership.findFirstOrThrow({
      where: { userId: existingDomain.user.id, schoolId: admin.activeSchool.id },
    })
    expect(alreadyMember.role).toBe('STAFF')
  })

  it('prevents inviting an existing member and requires admin role', async () => {
    const admin = await createAdmin()
    const created = await createInvite(admin)
    const accepted = await request(app)
      .post(`/api/invites/${created.devToken}/accept`)
      .send({ name: 'Grace Teacher', password: 'teacherpass123' })
    expect(accepted.status).toBe(200)

    const inviteExisting = await request(app)
      .post(`${staffBase(admin)}/invites`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ email: 'teacher@example.com' })
    expect(inviteExisting.status).toBe(409)
    expect(inviteExisting.body.error.code).toBe('ALREADY_MEMBER')

    const staffLogin = await request(app).post('/api/auth/login').send({
      email: 'teacher@example.com',
      password: 'teacherpass123',
    })
    const staffAuth = { Authorization: `Bearer ${staffLogin.body.accessToken}` }

    const staffInvites = await request(app).get(`${staffBase(admin)}/invites`).set(staffAuth)
    expect(staffInvites.status).toBe(403)

    const staffCreate = await request(app)
      .post(`${staffBase(admin)}/invites`)
      .set(staffAuth)
      .send({ email: 'someoneelse@example.com' })
    expect(staffCreate.status).toBe(403)

    const anonymous = await request(app)
      .post(`${staffBase(admin)}/invites`)
      .send({ email: 'someoneelse@example.com' })
    expect(anonymous.status).toBe(401)
  })
})

describe('staff roster and teaching assignments', () => {
  it('lists staff, updates contact/status and manages assignments', async () => {
    const admin = await createAdmin()
    const auth = { Authorization: `Bearer ${admin.accessToken}` }
    const created = await createInvite(admin)
    const accepted = await request(app)
      .post(`/api/invites/${created.devToken}/accept`)
      .send({ name: 'Grace Teacher', password: 'teacherpass123' })
    expect(accepted.status).toBe(200)
    const staffUserId = accepted.body.user.id as string

    const session = await createSession(admin)
    const classRes = await request(app)
      .post(`/api/schools/${admin.activeSchool.id}/academic/classes`)
      .set(auth)
      .send({ sessionId: session.id, level: 'JSS 1', arm: 'A' })
    const subjectRes = await request(app)
      .post(`/api/schools/${admin.activeSchool.id}/academic/subjects`)
      .set(auth)
      .send({ sessionId: session.id, name: 'Mathematics', code: 'MTH' })
    expect(classRes.status).toBe(201)
    expect(subjectRes.status).toBe(201)

    const list = await request(app).get(staffBase(admin)).set(auth)
    expect(list.status).toBe(200)
    expect(list.body.staff).toEqual([
      expect.objectContaining({
        userId: staffUserId,
        name: 'Grace Teacher',
        email: 'teacher@example.com',
        status: 'ACTIVE',
        assignmentCount: 0,
      }),
    ])

    const updatedPhone = await request(app)
      .patch(`${staffBase(admin)}/${staffUserId}`)
      .set(auth)
      .send({ phone: '08099887766' })
    expect(updatedPhone.status).toBe(200)
    expect(updatedPhone.body.phone).toBe('+2348099887766')

    const badPhone = await request(app)
      .patch(`${staffBase(admin)}/${staffUserId}`)
      .set(auth)
      .send({ phone: 'nope' })
    expect(badPhone.status).toBe(400)

    const assignment = await request(app)
      .post(`${staffBase(admin)}/assignments`)
      .set(auth)
      .send({ staffUserId, classArmId: classRes.body.id, subjectId: subjectRes.body.id })
    expect(assignment.status).toBe(201)
    expect(assignment.body).toMatchObject({
      staffUserId,
      staffName: 'Grace Teacher',
      classLabel: 'JSS 1 A',
      subjectName: 'Mathematics',
      subjectCode: 'MTH',
    })
    const assignmentId = assignment.body.id as string

    const duplicate = await request(app)
      .post(`${staffBase(admin)}/assignments`)
      .set(auth)
      .send({ staffUserId, classArmId: classRes.body.id, subjectId: subjectRes.body.id })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('ASSIGNMENT_EXISTS')

    const assignments = await request(app).get(`${staffBase(admin)}/assignments`).set(auth)
    expect(assignments.status).toBe(200)
    expect(assignments.body.assignments).toHaveLength(1)

    const staffAfter = await request(app).get(staffBase(admin)).set(auth)
    expect(staffAfter.body.staff[0].assignmentCount).toBe(1)

    const invalidAssignment = await request(app)
      .post(`${staffBase(admin)}/assignments`)
      .set(auth)
      .send({ staffUserId, classArmId: 'missing-class', subjectId: subjectRes.body.id })
    expect(invalidAssignment.status).toBe(400)
    expect(invalidAssignment.body.error.code).toBe('VALIDATION_ERROR')

    const deleteAssignment = await request(app)
      .delete(`${staffBase(admin)}/assignments/${assignmentId}`)
      .set(auth)
    expect(deleteAssignment.status).toBe(204)
    expect(await testPrisma.teachingAssignment.count()).toBe(0)

    const staffLogin = await request(app).post('/api/auth/login').send({
      email: 'teacher@example.com',
      password: 'teacherpass123',
    })
    const suspended = await request(app)
      .patch(`${staffBase(admin)}/${staffUserId}/status`)
      .set(auth)
      .send({ status: 'SUSPENDED' })
    expect(suspended.status).toBe(200)
    expect(suspended.body.status).toBe('SUSPENDED')

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: staffLogin.body.refreshToken })
    expect(refresh.status).toBe(401)

    const loginWhileSuspended = await request(app).post('/api/auth/login').send({
      email: 'teacher@example.com',
      password: 'teacherpass123',
    })
    // Login still authenticates the account, but the suspended membership is not returned.
    expect(loginWhileSuspended.status).toBe(200)
    expect(loginWhileSuspended.body.schools).toHaveLength(0)
    expect(loginWhileSuspended.body.activeSchool).toBeNull()

    const reactivated = await request(app)
      .patch(`${staffBase(admin)}/${staffUserId}/status`)
      .set(auth)
      .send({ status: 'ACTIVE' })
    expect(reactivated.status).toBe(200)
    expect(reactivated.body.status).toBe('ACTIVE')
  })

  it('enforces tenant isolation for staff, invites and assignments', async () => {
    const first = await createAdmin('first@example.com', 'First School')
    const second = await createAdmin('second@example.com', 'Second School')
    const firstAuth = { Authorization: `Bearer ${first.accessToken}` }
    const secondAuth = { Authorization: `Bearer ${second.accessToken}` }

    const firstInvite = await createInvite(first)
    const secondInvite = await createInvite(second, 'secondteacher@example.com')
    const accepted = await request(app)
      .post(`/api/invites/${firstInvite.devToken}/accept`)
      .send({ name: 'First Teacher', password: 'teacherpass123' })
    expect(accepted.status).toBe(200)
    const firstStaffId = accepted.body.user.id as string

    const firstSession = await createSession(first)
    const firstClass = await request(app)
      .post(`/api/schools/${first.activeSchool.id}/academic/classes`)
      .set(firstAuth)
      .send({ sessionId: firstSession.id, level: 'JSS 1' })
    const firstSubject = await request(app)
      .post(`/api/schools/${first.activeSchool.id}/academic/subjects`)
      .set(firstAuth)
      .send({ sessionId: firstSession.id, name: 'English' })
    expect(firstClass.status).toBe(201)
    expect(firstSubject.status).toBe(201)

    const crossInvites = await request(app)
      .get(`${staffBase(second)}/invites`)
      .set(firstAuth)
    expect(crossInvites.status).toBe(403)

    const crossRevoke = await request(app)
      .post(`${staffBase(second)}/invites/${secondInvite.invite.id}/revoke`)
      .set(firstAuth)
    expect(crossRevoke.status).toBe(403)

    const crossStaffPatch = await request(app)
      .patch(`${staffBase(second)}/${firstStaffId}`)
      .set(secondAuth)
      .send({ phone: '08011112222' })
    expect(crossStaffPatch.status).toBe(404)

    const crossAssignment = await request(app)
      .post(`${staffBase(second)}/assignments`)
      .set(secondAuth)
      .send({
        staffUserId: firstStaffId,
        classArmId: firstClass.body.id,
        subjectId: firstSubject.body.id,
      })
    expect(crossAssignment.status).toBe(400)

    const ownAssignment = await request(app)
      .post(`${staffBase(first)}/assignments`)
      .set(firstAuth)
      .send({
        staffUserId: firstStaffId,
        classArmId: firstClass.body.id,
        subjectId: firstSubject.body.id,
      })
    expect(ownAssignment.status).toBe(201)

    const crossDelete = await request(app)
      .delete(`${staffBase(second)}/assignments/${ownAssignment.body.id}`)
      .set(secondAuth)
    expect(crossDelete.status).toBe(404)
    expect(await testPrisma.teachingAssignment.count()).toBe(1)
  })
})
