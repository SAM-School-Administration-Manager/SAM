import { afterAll, beforeEach } from 'vitest'
import { testPrisma } from './db.js'

beforeEach(async () => {
  await testPrisma.$executeRawUnsafe(
    'TRUNCATE TABLE "AuditLog", "PasswordResetToken", "RefreshToken", "Invite", "Membership", "Domain", "User", "School", "AcademicSession", "Term", "ClassArm", "Subject", "ClassSubject", "TeachingAssignment", "StudentProfile", "StaffProfile", "AnnouncementChannel", "ChannelLink", "ImportJob" RESTART IDENTITY CASCADE',
  )
})

afterAll(async () => {
  await testPrisma.$disconnect()
})
