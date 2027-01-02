-- CreateEnum
CREATE TYPE "SessionType" AS ENUM ('MAIN', 'LESSON');

-- CreateEnum
CREATE TYPE "FeeScheduleStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "RemitaMode" AS ENUM ('MOCK', 'LIVE');

-- CreateEnum
CREATE TYPE "FeeRrrStatus" AS ENUM ('ACTIVE', 'PAID', 'EXPIRED', 'CANCELLED', 'REPLACED');

-- CreateEnum
CREATE TYPE "FeePaymentStatus" AS ENUM ('SUCCESS');

-- AlterEnum
BEGIN;
CREATE TYPE "SchoolModuleKey_new" AS ENUM ('ADMISSIONS', 'SESSIONS_FEES', 'RESULTS', 'ANNOUNCEMENTS');
ALTER TABLE "SchoolModule" ALTER COLUMN "moduleKey" TYPE "SchoolModuleKey_new" USING (CASE WHEN "moduleKey"::text = 'FEES' THEN 'SESSIONS_FEES' ELSE "moduleKey"::text END)::"SchoolModuleKey_new";
ALTER TYPE "SchoolModuleKey" RENAME TO "SchoolModuleKey_old";
ALTER TYPE "SchoolModuleKey_new" RENAME TO "SchoolModuleKey";
DROP TYPE "public"."SchoolModuleKey_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "FeeItem" DROP CONSTRAINT "FeeItem_classArmId_fkey";

-- DropForeignKey
ALTER TABLE "FeeItem" DROP CONSTRAINT "FeeItem_schoolId_fkey";

-- DropForeignKey
ALTER TABLE "FeeItem" DROP CONSTRAINT "FeeItem_termId_fkey";

-- DropForeignKey
ALTER TABLE "Invoice" DROP CONSTRAINT "Invoice_schoolId_fkey";

-- DropForeignKey
ALTER TABLE "Invoice" DROP CONSTRAINT "Invoice_studentId_fkey";

-- DropForeignKey
ALTER TABLE "Invoice" DROP CONSTRAINT "Invoice_termId_fkey";

-- DropForeignKey
ALTER TABLE "InvoiceLine" DROP CONSTRAINT "InvoiceLine_feeItemId_fkey";

-- DropForeignKey
ALTER TABLE "InvoiceLine" DROP CONSTRAINT "InvoiceLine_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_recordedBy_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_schoolId_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_studentId_fkey";

-- DropForeignKey
ALTER TABLE "StudentProfile" DROP CONSTRAINT "StudentProfile_classArmId_fkey";

-- DropIndex
DROP INDEX "ClassArm_schoolId_level_arm_key";

-- DropIndex
DROP INDEX "StudentProfile_schoolId_classArmId_idx";

-- DropIndex
DROP INDEX "Subject_schoolId_name_key";

-- Destructive redesign: old school-wide academic/fee records are discarded.
DELETE FROM "StudentProfile";
DELETE FROM "ClassArm";
DELETE FROM "Subject";

-- AlterTable
ALTER TABLE "AcademicSession" ADD COLUMN     "feesEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "type" "SessionType" NOT NULL DEFAULT 'MAIN';

-- AlterTable
ALTER TABLE "AdmissionApplication" ADD COLUMN     "sessionId" TEXT;

-- AlterTable
ALTER TABLE "Announcement" ADD COLUMN     "sessionId" TEXT;

-- AlterTable
ALTER TABLE "ClassArm" ADD COLUMN     "sessionId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "ImportJob" ADD COLUMN     "sessionId" TEXT;

-- AlterTable
ALTER TABLE "StudentProfile" DROP COLUMN "classArmId",
ALTER COLUMN "phone" SET NOT NULL;

-- AlterTable
ALTER TABLE "Subject" ADD COLUMN     "sessionId" TEXT NOT NULL;

-- DropTable
DROP TABLE "FeeItem";

-- DropTable
DROP TABLE "Invoice";

-- DropTable
DROP TABLE "InvoiceLine";

-- DropTable
DROP TABLE "Payment";

-- DropEnum
DROP TYPE "InvoiceStatus";

-- DropEnum
DROP TYPE "PaymentMethod";

-- DropEnum
DROP TYPE "PaymentStatus";

-- CreateTable
CREATE TABLE "StudentEnrollment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "classArmId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TermFeeSchedule" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "classArmId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "FeeScheduleStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TermFeeSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentTermFee" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "classArmId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentTermFee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RemitaCredential" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "mode" "RemitaMode" NOT NULL DEFAULT 'MOCK',
    "encryptedPayload" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RemitaCredential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeeRrr" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "studentTermFeeId" TEXT NOT NULL,
    "rrr" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "FeeRrrStatus" NOT NULL DEFAULT 'ACTIVE',
    "provider" TEXT NOT NULL DEFAULT 'MOCK',
    "slipToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeRrr_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeePayment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "studentTermFeeId" TEXT NOT NULL,
    "feeRrrId" TEXT NOT NULL,
    "rrr" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "FeePaymentStatus" NOT NULL DEFAULT 'SUCCESS',
    "receiptNo" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeePayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudentEnrollment_schoolId_sessionId_classArmId_idx" ON "StudentEnrollment"("schoolId", "sessionId", "classArmId");

-- CreateIndex
CREATE INDEX "StudentEnrollment_schoolId_studentId_idx" ON "StudentEnrollment"("schoolId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentEnrollment_studentId_sessionId_key" ON "StudentEnrollment"("studentId", "sessionId");

-- CreateIndex
CREATE INDEX "TermFeeSchedule_schoolId_termId_idx" ON "TermFeeSchedule"("schoolId", "termId");

-- CreateIndex
CREATE INDEX "TermFeeSchedule_schoolId_classArmId_idx" ON "TermFeeSchedule"("schoolId", "classArmId");

-- CreateIndex
CREATE INDEX "TermFeeSchedule_schoolId_status_idx" ON "TermFeeSchedule"("schoolId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TermFeeSchedule_termId_classArmId_key" ON "TermFeeSchedule"("termId", "classArmId");

-- CreateIndex
CREATE INDEX "StudentTermFee_schoolId_termId_idx" ON "StudentTermFee"("schoolId", "termId");

-- CreateIndex
CREATE INDEX "StudentTermFee_schoolId_studentId_idx" ON "StudentTermFee"("schoolId", "studentId");

-- CreateIndex
CREATE INDEX "StudentTermFee_schoolId_classArmId_idx" ON "StudentTermFee"("schoolId", "classArmId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentTermFee_studentId_termId_key" ON "StudentTermFee"("studentId", "termId");

-- CreateIndex
CREATE UNIQUE INDEX "RemitaCredential_schoolId_key" ON "RemitaCredential"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "FeeRrr_rrr_key" ON "FeeRrr"("rrr");

-- CreateIndex
CREATE UNIQUE INDEX "FeeRrr_orderId_key" ON "FeeRrr"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "FeeRrr_slipToken_key" ON "FeeRrr"("slipToken");

-- CreateIndex
CREATE INDEX "FeeRrr_schoolId_studentTermFeeId_idx" ON "FeeRrr"("schoolId", "studentTermFeeId");

-- CreateIndex
CREATE INDEX "FeeRrr_schoolId_status_idx" ON "FeeRrr"("schoolId", "status");

-- CreateIndex
CREATE INDEX "FeeRrr_studentId_idx" ON "FeeRrr"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "FeePayment_feeRrrId_key" ON "FeePayment"("feeRrrId");

-- CreateIndex
CREATE UNIQUE INDEX "FeePayment_receiptNo_key" ON "FeePayment"("receiptNo");

-- CreateIndex
CREATE INDEX "FeePayment_schoolId_createdAt_idx" ON "FeePayment"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "FeePayment_studentTermFeeId_idx" ON "FeePayment"("studentTermFeeId");

-- CreateIndex
CREATE INDEX "FeePayment_studentId_idx" ON "FeePayment"("studentId");

-- CreateIndex
CREATE INDEX "FeePayment_rrr_idx" ON "FeePayment"("rrr");

-- CreateIndex
CREATE INDEX "Announcement_schoolId_sessionId_idx" ON "Announcement"("schoolId", "sessionId");

-- CreateIndex
CREATE INDEX "ClassArm_schoolId_sessionId_idx" ON "ClassArm"("schoolId", "sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassArm_sessionId_level_arm_key" ON "ClassArm"("sessionId", "level", "arm");

-- CreateIndex
CREATE INDEX "Subject_schoolId_sessionId_idx" ON "Subject"("schoolId", "sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_sessionId_name_key" ON "Subject"("sessionId", "name");

-- AddForeignKey
ALTER TABLE "ClassArm" ADD CONSTRAINT "ClassArm_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentEnrollment" ADD CONSTRAINT "StudentEnrollment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentEnrollment" ADD CONSTRAINT "StudentEnrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentEnrollment" ADD CONSTRAINT "StudentEnrollment_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentEnrollment" ADD CONSTRAINT "StudentEnrollment_classArmId_fkey" FOREIGN KEY ("classArmId") REFERENCES "ClassArm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermFeeSchedule" ADD CONSTRAINT "TermFeeSchedule_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermFeeSchedule" ADD CONSTRAINT "TermFeeSchedule_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermFeeSchedule" ADD CONSTRAINT "TermFeeSchedule_classArmId_fkey" FOREIGN KEY ("classArmId") REFERENCES "ClassArm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermFeeSchedule" ADD CONSTRAINT "TermFeeSchedule_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTermFee" ADD CONSTRAINT "StudentTermFee_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTermFee" ADD CONSTRAINT "StudentTermFee_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTermFee" ADD CONSTRAINT "StudentTermFee_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTermFee" ADD CONSTRAINT "StudentTermFee_classArmId_fkey" FOREIGN KEY ("classArmId") REFERENCES "ClassArm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTermFee" ADD CONSTRAINT "StudentTermFee_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "TermFeeSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemitaCredential" ADD CONSTRAINT "RemitaCredential_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemitaCredential" ADD CONSTRAINT "RemitaCredential_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeRrr" ADD CONSTRAINT "FeeRrr_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeRrr" ADD CONSTRAINT "FeeRrr_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeRrr" ADD CONSTRAINT "FeeRrr_studentTermFeeId_fkey" FOREIGN KEY ("studentTermFeeId") REFERENCES "StudentTermFee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_studentTermFeeId_fkey" FOREIGN KEY ("studentTermFeeId") REFERENCES "StudentTermFee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_feeRrrId_fkey" FOREIGN KEY ("feeRrrId") REFERENCES "FeeRrr"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdmissionApplication" ADD CONSTRAINT "AdmissionApplication_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

