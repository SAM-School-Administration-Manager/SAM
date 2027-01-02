import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { hashPassword } from '../src/lib/password.js'
import {
  clearCapturedProviderMessages,
  getCapturedProviderMessages,
} from '../src/lib/providers/index.js'
import { processOutboxBatch } from '../src/workers/outbox.js'
import { grantTestModules, testPrisma } from './db.js'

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
  const admin = res.body as AdminSession
  await grantTestModules(admin.activeSchool.id, ['announcements', 'sessionsFees'])
  return admin
}

const sessionIds = new Map<string, string>()

async function getSessionId(admin: AdminSession) {
  const cached = sessionIds.get(admin.activeSchool.id)
  if (cached) return cached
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

async function assignTeacher(
  admin: AdminSession,
  staffUserId: string,
  classArmId: string,
  subjectName = 'Mathematics',
) {
  const classArm = await testPrisma.classArm.findUniqueOrThrow({ where: { id: classArmId } })
  const subject = await testPrisma.subject.create({
    data: { schoolId: admin.activeSchool.id, sessionId: classArm.sessionId, name: subjectName },
  })
  await testPrisma.teachingAssignment.create({
    data: {
      schoolId: admin.activeSchool.id,
      staffUserId,
      classArmId,
      subjectId: subject.id,
    },
  })
}

async function addVerifiedChannel(
  userId: string,
  schoolId: string,
  type: 'EMAIL' | 'SMS' | 'WHATSAPP',
  value: string,
) {
  const channel = await testPrisma.announcementChannel.create({
    data: { schoolId, type, value, verifiedAt: new Date() },
  })
  const link = await testPrisma.channelLink.create({
    data: {
      channelId: channel.id,
      userId,
      relationship: 'SELF',
      verifiedAt: new Date(),
    },
  })
  return { channel, link }
}

async function addStudent(
  admin: AdminSession,
  options: {
    admissionNo: string
    name: string
    classArmId: string
    email?: string
    channelValue?: string
  },
) {
  const password = 'StudentPass123!'
  const passwordHash = await hashPassword(password)
  const user = await testPrisma.user.create({
    data: {
      username: options.admissionNo.toLowerCase(),
      email: options.email ?? null,
      name: options.name,
      passwordHash,
    },
  })
  await testPrisma.membership.create({
    data: { userId: user.id, schoolId: admin.activeSchool.id, role: 'STUDENT' },
  })
  const classArm = await testPrisma.classArm.findUniqueOrThrow({ where: { id: options.classArmId } })
  const profile = await testPrisma.studentProfile.create({
    data: {
      schoolId: admin.activeSchool.id,
      userId: user.id,
      admissionNo: options.admissionNo,
      phone: `+234801000${options.admissionNo.replace(/\D/g, '').padStart(4, '0')}`,
      enrollments: {
        create: {
          schoolId: admin.activeSchool.id,
          sessionId: classArm.sessionId,
          classArmId: options.classArmId,
        },
      },
    },
  })
  const channelValue = options.channelValue ?? `+234801000${options.admissionNo.replace(/\D/g, '').padStart(4, '0')}`
  const { channel } = await addVerifiedChannel(user.id, admin.activeSchool.id, 'SMS', channelValue)

  const login = await request(app).post('/api/auth/student-login').send({
    schoolSlug: admin.activeSchool.slug,
    admissionNumber: options.admissionNo,
    password,
  })
  expect(login.status).toBe(200)

  return {
    userId: user.id,
    profileId: profile.id,
    token: login.body.accessToken as string,
    password,
    channel,
  }
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

function base(admin: AdminSession) {
  return `/api/schools/${admin.activeSchool.id}`
}

describe('announcements', () => {
  beforeEach(() => {
    clearCapturedProviderMessages()
  })

  it('fans out class announcements to verified channels and MGT copies, idempotently', async () => {
    const admin = await createAdmin()
    const classA = await createClass(admin, 'JSS 1', 'A')
    const classB = await createClass(admin, 'JSS 2', 'B')
    const teacher = await addStaff(admin)
    await assignTeacher(admin, teacher.userId, classA.id)

    const studentA = await addStudent(admin, {
      admissionNo: 'ADM101',
      name: 'Ada Obi',
      classArmId: classA.id,
    })
    const studentB = await addStudent(admin, {
      admissionNo: 'ADM102',
      name: 'Tunde Ade',
      classArmId: classB.id,
    })

    const settings = await request(app)
      .put(`${base(admin)}/notification-settings`)
      .set(auth(admin.accessToken))
      .send({ mgtEmails: ['Owner@Example.com'] })
    expect(settings.status).toBe(200)
    expect(settings.body).toEqual({ mgtEmails: ['owner@example.com'] })

    const assigned = await request(app)
      .get(`${base(admin)}/announcements/assigned-classes`)
      .set(auth(teacher.token))
    expect(assigned.status).toBe(200)
    expect(assigned.body.classes).toEqual([
      expect.objectContaining({ id: classA.id, label: 'JSS 1 A' }),
    ])

    const schoolScope = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(teacher.token))
      .send({ scope: 'SCHOOL', title: 'Not allowed', body: 'Teachers cannot do this' })
    expect(schoolScope.status).toBe(403)

    const wrongClass = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(teacher.token))
      .send({
        scope: 'CLASS',
        sessionId: classA.sessionId,
        classArmId: classB.id,
        title: 'Not assigned',
        body: 'Teachers cannot post here',
      })
    expect(wrongClass.status).toBe(403)

    const created = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(teacher.token))
      .send({
        scope: 'CLASS',
        sessionId: classA.sessionId,
        classArmId: classA.id,
        subject: 'Excursion',
        title: 'Class excursion',
        body: 'Bring your permission slips by Friday.',
      })
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({
      scope: 'CLASS',
      classArmId: classA.id,
      classLabel: 'JSS 1 A',
      status: 'DRAFT',
      authorId: teacher.userId,
      delivery: { queued: 0, sent: 0, failed: 0, total: 0 },
    })
    const announcementId = created.body.id as string

    const published = await request(app)
      .post(`${base(admin)}/announcements/${announcementId}/publish`)
      .set(auth(teacher.token))
    expect(published.status).toBe(200)
    expect(published.body.status).toBe('PUBLISHED')
    expect(published.body.delivery).toEqual({ queued: 2, sent: 0, failed: 0, total: 2 })

    const republished = await request(app)
      .post(`${base(admin)}/announcements/${announcementId}/publish`)
      .set(auth(teacher.token))
    expect(republished.status).toBe(200)
    expect(republished.body.delivery).toEqual({ queued: 2, sent: 0, failed: 0, total: 2 })

    expect(
      await testPrisma.notification.count({ where: { announcementId } }),
    ).toBe(1)
    expect(
      await testPrisma.notification.findMany({ where: { announcementId } }),
    ).toEqual([
      expect.objectContaining({
        userId: studentA.userId,
        schoolId: admin.activeSchool.id,
        type: 'ANNOUNCEMENT',
        title: 'Class excursion',
        body: 'Bring your permission slips by Friday.',
        link: '/student/announcements',
        readAt: null,
      }),
    ])
    expect(
      await testPrisma.notification.count({ where: { userId: studentB.userId } }),
    ).toBe(0)

    const outbox = await testPrisma.outboxMessage.findMany({
      where: { announcementId },
      orderBy: { kind: 'asc' },
    })
    expect(outbox).toHaveLength(2)
    const channelRow = outbox.find((row) => row.kind === 'ANNOUNCEMENT')!
    expect(channelRow).toMatchObject({
      schoolId: admin.activeSchool.id,
      recipientUserId: studentA.userId,
      channelId: studentA.channel.id,
      provider: 'SMS',
      recipient: studentA.channel.value,
      status: 'QUEUED',
      subject: null,
    })
    expect(channelRow.body).toContain('Class excursion')
    expect(channelRow.body).toContain('Bring your permission slips by Friday.')

    const mgtRow = outbox.find((row) => row.kind === 'MGT_COPY')!
    expect(mgtRow).toMatchObject({
      schoolId: admin.activeSchool.id,
      recipientUserId: null,
      channelId: null,
      provider: 'EMAIL',
      recipient: 'owner@example.com',
      status: 'QUEUED',
    })
    expect(mgtRow.subject).toContain('[MGT copy]')
    expect(mgtRow.subject).toContain('Class excursion')
    expect(mgtRow.body).toContain('Scope: CLASS (JSS 1 A)')
    expect(mgtRow.body).toContain('Bring your permission slips by Friday.')

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'announcement.published', targetId: announcementId },
    })
    expect(audit).toMatchObject({
      schoolId: admin.activeSchool.id,
      actorUserId: teacher.userId,
      targetType: 'Announcement',
      targetId: announcementId,
    })
    expect(audit?.metadata).toMatchObject({
      scope: 'CLASS',
      classArmId: classA.id,
      recipientCount: 1,
      outboxCount: 2,
      mgtCopyCount: 1,
    })

    const delivery = await request(app)
      .get(`${base(admin)}/announcements/${announcementId}/delivery`)
      .set(auth(admin.accessToken))
    expect(delivery.status).toBe(200)
    expect(delivery.body).toMatchObject({
      announcementId,
      status: 'PUBLISHED',
      counts: { queued: 2, sent: 0, failed: 0, total: 2 },
      notificationCount: 1,
      failures: [],
    })

    const processed = await processOutboxBatch({ schoolId: admin.activeSchool.id })
    expect(processed).toEqual({ processed: 2, sent: 2, retried: 0, failed: 0 })

    const captured = getCapturedProviderMessages()
    expect(captured).toHaveLength(2)
    expect(captured).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: 'SMS',
          recipient: studentA.channel.value,
          body: expect.stringContaining('Class excursion'),
        }),
        expect.objectContaining({
          provider: 'EMAIL',
          recipient: 'owner@example.com',
          subject: expect.stringContaining('[MGT copy]'),
        }),
      ]),
    )

    const afterSend = await request(app)
      .get(`${base(admin)}/announcements/${announcementId}/delivery`)
      .set(auth(admin.accessToken))
    expect(afterSend.body.counts).toEqual({ queued: 0, sent: 2, failed: 0, total: 2 })

    const studentVisible = await request(app)
      .get(`${base(admin)}/announcements/${announcementId}`)
      .set(auth(studentA.token))
    expect(studentVisible.status).toBe(200)
    expect(studentVisible.body).toMatchObject({
      id: announcementId,
      read: false,
      notificationId: expect.any(String),
    })

    const otherStudentHidden = await request(app)
      .get(`${base(admin)}/announcements/${announcementId}`)
      .set(auth(studentB.token))
    expect(otherStudentHidden.status).toBe(404)
  })

  it('supports oversight filters, audience-scoped feeds, read state and notification inbox actions', async () => {
    const admin = await createAdmin()
    const classA = await createClass(admin, 'JSS 1', 'A')
    const classB = await createClass(admin, 'JSS 2', 'B')
    const teacher = await addStaff(admin)
    await assignTeacher(admin, teacher.userId, classA.id)
    await addVerifiedChannel(teacher.userId, admin.activeSchool.id, 'EMAIL', 'teacher@example.com')

    const studentA = await addStudent(admin, {
      admissionNo: 'ADM201',
      name: 'Ada Obi',
      classArmId: classA.id,
    })
    const studentB = await addStudent(admin, {
      admissionNo: 'ADM202',
      name: 'Tunde Ade',
      classArmId: classB.id,
    })

    const schoolAnnouncement = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(admin.accessToken))
      .send({
        scope: 'SCHOOL',
        sessionId: classA.sessionId,
        title: 'School resumes Monday',
        body: 'All students resume on Monday at 8am.',
        status: 'PUBLISHED',
      })
    expect(schoolAnnouncement.status).toBe(201)
    expect(schoolAnnouncement.body.status).toBe('PUBLISHED')

    const classAnnouncement = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(teacher.token))
      .send({
        scope: 'CLASS',
        sessionId: classA.sessionId,
        classArmId: classA.id,
        title: 'Maths assignment',
        body: 'Submit exercises 1 to 5 on Wednesday.',
        status: 'PUBLISHED',
      })
    expect(classAnnouncement.status).toBe(201)

    const staffAnnouncement = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(admin.accessToken))
      .send({
        scope: 'STAFF',
        title: 'Staff meeting',
        body: 'Staff meeting holds on Friday in the hall.',
        status: 'PUBLISHED',
      })
    expect(staffAnnouncement.status).toBe(201)

    const draftB = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(admin.accessToken))
      .send({
        scope: 'CLASS',
        sessionId: classB.sessionId,
        classArmId: classB.id,
        title: 'Draft for JSS 2',
        body: 'This should not appear in any feed yet.',
      })
    expect(draftB.status).toBe(201)

    const all = await request(app)
      .get(`${base(admin)}/announcements`)
      .set(auth(admin.accessToken))
    expect(all.status).toBe(200)
    expect(all.body.pagination).toMatchObject({ total: 4, page: 1, pageSize: 20 })

    const classOnly = await request(app)
      .get(`${base(admin)}/announcements?scope=CLASS`)
      .set(auth(admin.accessToken))
    expect(classOnly.status).toBe(200)
    expect(classOnly.body.announcements).toHaveLength(2)
    expect(classOnly.body.announcements.map((entry: { title: string }) => entry.title)).toEqual(
      expect.arrayContaining(['Maths assignment', 'Draft for JSS 2']),
    )

    const byTeacher = await request(app)
      .get(`${base(admin)}/announcements?authorId=${teacher.userId}`)
      .set(auth(admin.accessToken))
    expect(byTeacher.body.announcements).toHaveLength(1)
    expect(byTeacher.body.announcements[0].title).toBe('Maths assignment')

    const drafts = await request(app)
      .get(`${base(admin)}/announcements?status=DRAFT`)
      .set(auth(admin.accessToken))
    expect(drafts.body.announcements).toHaveLength(1)
    expect(drafts.body.announcements[0].id).toBe(draftB.body.id)

    const search = await request(app)
      .get(`${base(admin)}/announcements?search=assignment`)
      .set(auth(admin.accessToken))
    expect(search.body.announcements).toHaveLength(1)
    expect(search.body.announcements[0].id).toBe(classAnnouncement.body.id)

    const studentAFeed = await request(app)
      .get(`${base(admin)}/announcements/feed`)
      .set(auth(studentA.token))
    expect(studentAFeed.status).toBe(200)
    expect(studentAFeed.body.pagination.total).toBe(2)
    expect(studentAFeed.body.announcements.map((a: { title: string }) => a.title)).toEqual(
      expect.arrayContaining(['School resumes Monday', 'Maths assignment']),
    )
    expect(studentAFeed.body.announcements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: 'Maths assignment', read: false, notificationId: expect.any(String) }),
      ]),
    )

    const studentBFeed = await request(app)
      .get(`${base(admin)}/announcements/feed`)
      .set(auth(studentB.token))
    expect(studentBFeed.status).toBe(200)
    expect(studentBFeed.body.pagination.total).toBe(1)
    expect(studentBFeed.body.announcements[0].title).toBe('School resumes Monday')

    const teacherFeed = await request(app)
      .get(`${base(admin)}/announcements/feed`)
      .set(auth(teacher.token))
    expect(teacherFeed.status).toBe(200)
    expect(teacherFeed.body.pagination.total).toBe(3)
    expect(teacherFeed.body.announcements.map((a: { title: string }) => a.title)).toEqual(
      expect.arrayContaining(['School resumes Monday', 'Maths assignment', 'Staff meeting']),
    )

    const hiddenClassFromB = await request(app)
      .get(`${base(admin)}/announcements/${classAnnouncement.body.id}`)
      .set(auth(studentB.token))
    expect(hiddenClassFromB.status).toBe(404)

    const hiddenStaffFromStudent = await request(app)
      .get(`${base(admin)}/announcements/${staffAnnouncement.body.id}`)
      .set(auth(studentA.token))
    expect(hiddenStaffFromStudent.status).toBe(404)

    const studentCannotCreate = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(studentA.token))
      .send({ scope: 'SCHOOL', title: 'Nope', body: 'Students cannot post' })
    expect(studentCannotCreate.status).toBe(403)

    const studentCannotOversee = await request(app)
      .get(`${base(admin)}/announcements`)
      .set(auth(studentA.token))
    expect(studentCannotOversee.status).toBe(403)

    const staffCannotOversee = await request(app)
      .get(`${base(admin)}/announcements`)
      .set(auth(teacher.token))
    expect(staffCannotOversee.status).toBe(403)

    const inbox = await request(app)
      .get(`${base(admin)}/notifications`)
      .set(auth(studentA.token))
    expect(inbox.status).toBe(200)
    expect(inbox.body.unreadCount).toBe(2)
    expect(inbox.body.notifications).toHaveLength(2)

    const unreadOnly = await request(app)
      .get(`${base(admin)}/notifications?unread=true`)
      .set(auth(studentA.token))
    expect(unreadOnly.body.notifications).toHaveLength(2)

    const countBefore = await request(app)
      .get(`${base(admin)}/notifications/unread-count`)
      .set(auth(studentA.token))
    expect(countBefore.body).toEqual({ unreadCount: 2 })

    const schoolNotification = inbox.body.notifications.find(
      (n: { title: string }) => n.title === 'School resumes Monday',
    )
    const markedNotification = await request(app)
      .post(`${base(admin)}/notifications/${schoolNotification.id}/read`)
      .set(auth(studentA.token))
    expect(markedNotification.status).toBe(200)
    expect(markedNotification.body.notification.read).toBe(true)
    expect(markedNotification.body.unreadCount).toBe(1)

    const markedAnnouncement = await request(app)
      .post(`${base(admin)}/announcements/${classAnnouncement.body.id}/read`)
      .set(auth(studentA.token))
    expect(markedAnnouncement.status).toBe(200)
    expect(markedAnnouncement.body.read).toBe(true)
    expect(markedAnnouncement.body.readAt).toEqual(expect.any(String))

    const countAfter = await request(app)
      .get(`${base(admin)}/notifications/unread-count`)
      .set(auth(studentA.token))
    expect(countAfter.body).toEqual({ unreadCount: 0 })

    const feedRead = await request(app)
      .get(`${base(admin)}/announcements/feed`)
      .set(auth(studentA.token))
    expect(feedRead.body.announcements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: 'Maths assignment', read: true }),
      ]),
    )

    await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(admin.accessToken))
      .send({
        scope: 'SCHOOL',
        sessionId: classA.sessionId,
        title: 'New term notice',
        body: 'Term starts next week.',
        status: 'PUBLISHED',
      })
      .expect(201)

    const unreadBeforeAll = await request(app)
      .get(`${base(admin)}/notifications/unread-count`)
      .set(auth(studentA.token))
    expect(unreadBeforeAll.body).toEqual({ unreadCount: 1 })

    const readAll = await request(app)
      .post(`${base(admin)}/notifications/read-all`)
      .set(auth(studentA.token))
    expect(readAll.status).toBe(200)
    expect(readAll.body).toEqual({ updated: 1, unreadCount: 0 })

    const unreadAfterAll = await request(app)
      .get(`${base(admin)}/notifications?unread=true`)
      .set(auth(studentA.token))
    expect(unreadAfterAll.body.notifications).toHaveLength(0)

    const crossNotification = await request(app)
      .post(`${base(admin)}/notifications/${schoolNotification.id}/read`)
      .set(auth(studentB.token))
    expect(crossNotification.status).toBe(404)

    const crossTenant = await request(app)
      .get(`${base(admin)}/announcements`)
      .set(auth(studentB.token))
    expect(crossTenant.status).toBe(403)
  })

  it('allows only admins or authors to manage announcements and blocks audience edits while published', async () => {
    const admin = await createAdmin()
    const classA = await createClass(admin, 'JSS 1', 'A')
    const teacherOne = await addStaff(admin, 'teacher1@example.com')
    const teacherTwo = await addStaff(admin, 'teacher2@example.com')
    await assignTeacher(admin, teacherOne.userId, classA.id)
    await assignTeacher(admin, teacherTwo.userId, classA.id, 'English')

    const created = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(teacherOne.token))
      .send({
        scope: 'CLASS',
        sessionId: classA.sessionId,
        classArmId: classA.id,
        title: 'Original title',
        body: 'Original body',
      })
    expect(created.status).toBe(201)
    const id = created.body.id as string

    const otherEdit = await request(app)
      .patch(`${base(admin)}/announcements/${id}`)
      .set(auth(teacherTwo.token))
      .send({ title: 'Hijacked' })
    expect(otherEdit.status).toBe(403)

    const otherPublish = await request(app)
      .post(`${base(admin)}/announcements/${id}/publish`)
      .set(auth(teacherTwo.token))
    expect(otherPublish.status).toBe(403)

    const otherDelete = await request(app)
      .delete(`${base(admin)}/announcements/${id}`)
      .set(auth(teacherTwo.token))
    expect(otherDelete.status).toBe(403)

    const ownEdit = await request(app)
      .patch(`${base(admin)}/announcements/${id}`)
      .set(auth(teacherOne.token))
      .send({ title: 'Updated title' })
    expect(ownEdit.status).toBe(200)
    expect(ownEdit.body.title).toBe('Updated title')

    const adminEdit = await request(app)
      .patch(`${base(admin)}/announcements/${id}`)
      .set(auth(admin.accessToken))
      .send({ subject: 'Reminder' })
    expect(adminEdit.status).toBe(200)
    expect(adminEdit.body.subject).toBe('Reminder')

    await request(app)
      .post(`${base(admin)}/announcements/${id}/publish`)
      .set(auth(teacherOne.token))
      .expect(200)

    const audienceEdit = await request(app)
      .patch(`${base(admin)}/announcements/${id}`)
      .set(auth(admin.accessToken))
      .send({ scope: 'SCHOOL' })
    expect(audienceEdit.status).toBe(409)
    expect(audienceEdit.body.error.code).toBe('ANNOUNCEMENT_PUBLISHED')

    const unpublish = await request(app)
      .post(`${base(admin)}/announcements/${id}/unpublish`)
      .set(auth(teacherOne.token))
    expect(unpublish.status).toBe(200)
    expect(unpublish.body.status).toBe('DRAFT')
    expect(unpublish.body.publishedAt).toBeNull()
    expect(await testPrisma.notification.count({ where: { announcementId: id } })).toBe(0)
    expect(await testPrisma.outboxMessage.count({ where: { announcementId: id } })).toBe(0)

    const removed = await request(app)
      .delete(`${base(admin)}/announcements/${id}`)
      .set(auth(teacherOne.token))
    expect(removed.status).toBe(204)
    expect(await testPrisma.announcement.count({ where: { id } })).toBe(0)
    expect(
      await testPrisma.auditLog.findFirst({ where: { action: 'announcement.deleted', targetId: id } }),
    ).toMatchObject({ schoolId: admin.activeSchool.id, actorUserId: teacherOne.userId })
  })

  it('cleans queued notifications/outbox on unpublish and records delivery failures', async () => {
    const admin = await createAdmin()
    const classA = await createClass(admin, 'JSS 1', 'A')
    const student = await addStudent(admin, {
      admissionNo: 'ADM301',
      name: 'Ada Obi',
      classArmId: classA.id,
    })

    const published = await request(app)
      .post(`${base(admin)}/announcements`)
      .set(auth(admin.accessToken))
      .send({
        scope: 'SCHOOL',
        sessionId: classA.sessionId,
        title: 'Fee reminder',
        body: 'Please clear outstanding fees.',
        status: 'PUBLISHED',
      })
    expect(published.status).toBe(201)
    const id = published.body.id as string
    expect(await testPrisma.notification.count({ where: { announcementId: id } })).toBe(1)
    expect(await testPrisma.outboxMessage.count({ where: { announcementId: id } })).toBe(1)

    const unpublish = await request(app)
      .post(`${base(admin)}/announcements/${id}/unpublish`)
      .set(auth(admin.accessToken))
    expect(unpublish.status).toBe(200)
    expect(await testPrisma.notification.count({ where: { announcementId: id } })).toBe(0)
    expect(await testPrisma.outboxMessage.count({ where: { announcementId: id } })).toBe(0)

    const again = await request(app)
      .post(`${base(admin)}/announcements/${id}/publish`)
      .set(auth(admin.accessToken))
    expect(again.status).toBe(200)
    expect(again.body.delivery).toEqual({ queued: 1, sent: 0, failed: 0, total: 1 })

    const outbox = await testPrisma.outboxMessage.findFirstOrThrow({
      where: { announcementId: id },
    })
    await testPrisma.outboxMessage.update({
      where: { id: outbox.id },
      data: { maxAttempts: 2 },
    })

    const t0 = new Date('2026-01-01T10:00:00.000Z')
    const fail = async () => {
      throw new Error('Provider unavailable')
    }

    const first = await processOutboxBatch({
      schoolId: admin.activeSchool.id,
      now: t0,
      send: fail,
    })
    expect(first).toEqual({ processed: 1, sent: 0, retried: 1, failed: 0 })

    const afterFirst = await testPrisma.outboxMessage.findUniqueOrThrow({ where: { id: outbox.id } })
    expect(afterFirst.status).toBe('QUEUED')
    expect(afterFirst.attempts).toBe(1)
    expect(afterFirst.lastError).toBe('Provider unavailable')
    expect(afterFirst.nextAttemptAt).toEqual(new Date(t0.getTime() + 2_000))

    const early = await processOutboxBatch({
      schoolId: admin.activeSchool.id,
      now: new Date(t0.getTime() + 1_000),
      send: fail,
    })
    expect(early.processed).toBe(0)

    const deliveryDuringRetry = await request(app)
      .get(`${base(admin)}/announcements/${id}/delivery`)
      .set(auth(admin.accessToken))
    expect(deliveryDuringRetry.body.failures).toEqual([
      expect.objectContaining({
        id: outbox.id,
        recipient: student.channel.value,
        provider: 'SMS',
        status: 'QUEUED',
        attempts: 1,
        lastError: 'Provider unavailable',
      }),
    ])

    const second = await processOutboxBatch({
      schoolId: admin.activeSchool.id,
      now: new Date(t0.getTime() + 2_001),
      send: fail,
    })
    expect(second).toEqual({ processed: 1, sent: 0, retried: 0, failed: 1 })

    const afterSecond = await testPrisma.outboxMessage.findUniqueOrThrow({ where: { id: outbox.id } })
    expect(afterSecond.status).toBe('FAILED')
    expect(afterSecond.attempts).toBe(2)
    expect(afterSecond.nextAttemptAt).toBeNull()

    const deliveryAfterFailure = await request(app)
      .get(`${base(admin)}/announcements/${id}/delivery`)
      .set(auth(admin.accessToken))
    expect(deliveryAfterFailure.body.counts).toEqual({ queued: 0, sent: 0, failed: 1, total: 1 })
    expect(deliveryAfterFailure.body.failures).toEqual([
      expect.objectContaining({ id: outbox.id, status: 'FAILED', attempts: 2 }),
    ])
  })

  it('manages MGT email notification settings with school settings sync and audit', async () => {
    const admin = await createAdmin()
    const staff = await addStaff(admin)

    const initial = await request(app)
      .get(`${base(admin)}/notification-settings`)
      .set(auth(admin.accessToken))
    expect(initial.status).toBe(200)
    expect(initial.body).toEqual({
      mgtEmails: [],
      source: 'school',
      fallbackMgtEmails: [],
    })

    const staffForbidden = await request(app)
      .get(`${base(admin)}/notification-settings`)
      .set(auth(staff.token))
    expect(staffForbidden.status).toBe(403)

    const fromSchool = await request(app)
      .patch(`/api/schools/${admin.activeSchool.id}`)
      .set(auth(admin.accessToken))
      .send({ settings: { mgtEmails: ['Owner@Example.com', 'Principal@Example.com'] } })
    expect(fromSchool.status).toBe(200)

    const settingAfterSchool = await testPrisma.schoolNotificationSetting.findUniqueOrThrow({
      where: { schoolId: admin.activeSchool.id },
    })
    expect(settingAfterSchool.mgtEmails).toEqual(['owner@example.com', 'principal@example.com'])

    const readAfterSchool = await request(app)
      .get(`${base(admin)}/notification-settings`)
      .set(auth(admin.accessToken))
    expect(readAfterSchool.body).toEqual({
      mgtEmails: ['owner@example.com', 'principal@example.com'],
      source: 'setting',
      fallbackMgtEmails: ['owner@example.com', 'principal@example.com'],
    })

    const updated = await request(app)
      .put(`${base(admin)}/notification-settings`)
      .set(auth(admin.accessToken))
      .send({ mgtEmails: ['Bursar@Example.com'] })
    expect(updated.status).toBe(200)
    expect(updated.body).toEqual({ mgtEmails: ['bursar@example.com'] })

    const school = await request(app)
      .get(`/api/schools/${admin.activeSchool.id}`)
      .set(auth(admin.accessToken))
    expect(school.body.settings.mgtEmails).toEqual(['bursar@example.com'])

    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'notification_settings.updated' },
    })
    expect(audit).toMatchObject({
      schoolId: admin.activeSchool.id,
      actorUserId: admin.user.id,
      targetType: 'SchoolNotificationSetting',
      targetId: admin.activeSchool.id,
    })
    expect(audit?.metadata).toEqual({ mgtEmails: ['bursar@example.com'] })

    const invalid = await request(app)
      .put(`${base(admin)}/notification-settings`)
      .set(auth(admin.accessToken))
      .send({ mgtEmails: ['not-an-email'] })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')

    // Fallback to school.settings.mgtEmails when the setting has an empty list.
    await testPrisma.schoolNotificationSetting.update({
      where: { schoolId: admin.activeSchool.id },
      data: { mgtEmails: [] },
    })
    const fallback = await request(app)
      .get(`${base(admin)}/notification-settings`)
      .set(auth(admin.accessToken))
    expect(fallback.body).toEqual({
      mgtEmails: ['bursar@example.com'],
      source: 'school',
      fallbackMgtEmails: ['bursar@example.com'],
    })
  })

  it('enforces tenant isolation for announcements, notifications and settings', async () => {
    const first = await createAdmin('first@example.com', 'First School')
    const second = await createAdmin('second@example.com', 'Second School')
    const classFirst = await createClass(first, 'JSS 1', 'A')
    const classSecond = await createClass(second, 'JSS 1', 'A')
    const studentFirst = await addStudent(first, {
      admissionNo: 'ADM401',
      name: 'Ada Obi',
      classArmId: classFirst.id,
    })
    const studentSecond = await addStudent(second, {
      admissionNo: 'ADM402',
      name: 'Tunde Ade',
      classArmId: classSecond.id,
    })

    const announcement = await request(app)
      .post(`${base(first)}/announcements`)
      .set(auth(first.accessToken))
      .send({
        scope: 'SCHOOL',
        sessionId: classFirst.sessionId,
        title: 'First school notice',
        body: 'Only first school should see this.',
        status: 'PUBLISHED',
      })
    expect(announcement.status).toBe(201)

    const crossList = await request(app)
      .get(`${base(first)}/announcements`)
      .set(auth(second.accessToken))
    expect(crossList.status).toBe(403)

    const crossAnnouncement = await request(app)
      .get(`${base(first)}/announcements/${announcement.body.id}`)
      .set(auth(second.accessToken))
    expect(crossAnnouncement.status).toBe(403)

    const crossDelivery = await request(app)
      .get(`${base(first)}/announcements/${announcement.body.id}/delivery`)
      .set(auth(second.accessToken))
    expect(crossDelivery.status).toBe(403)

    const crossFeed = await request(app)
      .get(`${base(first)}/announcements/feed`)
      .set(auth(studentSecond.token))
    expect(crossFeed.status).toBe(403)

    const crossNotifications = await request(app)
      .get(`${base(first)}/notifications`)
      .set(auth(studentSecond.token))
    expect(crossNotifications.status).toBe(403)

    const crossSettings = await request(app)
      .get(`${base(first)}/notification-settings`)
      .set(auth(second.accessToken))
    expect(crossSettings.status).toBe(403)

    const ownFeed = await request(app)
      .get(`${base(first)}/announcements/feed`)
      .set(auth(studentFirst.token))
    expect(ownFeed.status).toBe(200)
    expect(ownFeed.body.announcements).toHaveLength(1)
  })
})
