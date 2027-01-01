-- CreateEnum
CREATE TYPE "SchoolModuleKey" AS ENUM ('ADMISSIONS', 'FEES', 'RESULTS', 'ANNOUNCEMENTS');

-- CreateEnum
CREATE TYPE "SchoolModuleSource" AS ENUM ('PAID', 'COMP');

-- CreateTable
CREATE TABLE "SchoolModule" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "moduleKey" "SchoolModuleKey" NOT NULL,
    "source" "SchoolModuleSource" NOT NULL DEFAULT 'COMP',
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "grantedByUserId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolModule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SchoolModule_schoolId_moduleKey_key" ON "SchoolModule"("schoolId", "moduleKey");

-- CreateIndex
CREATE INDEX "SchoolModule_schoolId_idx" ON "SchoolModule"("schoolId");

-- CreateIndex
CREATE INDEX "SchoolModule_endsAt_idx" ON "SchoolModule"("endsAt");

-- AddForeignKey
ALTER TABLE "SchoolModule" ADD CONSTRAINT "SchoolModule_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolModule" ADD CONSTRAINT "SchoolModule_grantedByUserId_fkey" FOREIGN KEY ("grantedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reset existing schools to the website-only core baseline. Module data and
-- tables are preserved; previously enabled modules must be granted/re-activated.
UPDATE "School"
SET "modules" = '{"results":false,"fees":false,"announcements":false,"admissions":false,"timetable":false,"website":true}'::jsonb;
