import { afterAll, beforeEach } from 'vitest'
import { testPrisma } from './db.js'

beforeEach(async () => {
  await testPrisma.$executeRawUnsafe(
    'TRUNCATE TABLE "AuditLog", "ImportJob", "ChannelLink", "AnnouncementChannel", "StudentProfile", "StaffProfile", "PasswordResetToken", "RefreshToken", "Invite", "Membership", "Domain", "User", "School", "TeachingAssignment", "ClassSubject", "Term", "ClassArm", "Subject", "AcademicSession" RESTART IDENTITY CASCADE',
  )
})

afterAll(async () => {
  await testPrisma.$disconnect()
})
