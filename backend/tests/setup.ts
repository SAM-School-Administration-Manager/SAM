import { afterAll, beforeEach } from 'vitest'
import { testPrisma } from './db.js'

beforeEach(async () => {
  await testPrisma.$executeRawUnsafe(
    'TRUNCATE TABLE "PlatformSetting", "NotificationPreference", "BillingPayment", "BillingInvoice", "Subscription", "Plan", "SchoolModule", "AdmissionApplication", "TimetableSlot", "TimetablePeriod", "FeePayment", "FeeRrr", "RemitaCredential", "StudentTermFee", "TermFeeSchedule", "StudentEnrollment", "Score", "ResultSummary", "ResultPublication", "AssessmentComponent", "GradeBand", "GradingScheme", "OutboxMessage", "Notification", "Announcement", "SchoolNotificationSetting", "AuditLog", "ImportJob", "ChannelLink", "AnnouncementChannel", "SiteBlock", "SitePage", "StudentProfile", "StaffProfile", "PasswordResetToken", "RefreshToken", "Invite", "Membership", "Domain", "User", "School", "TeachingAssignment", "ClassSubject", "Term", "ClassArm", "Subject", "AcademicSession" RESTART IDENTITY CASCADE',
  )
})

afterAll(async () => {
  await testPrisma.$disconnect()
})
