-- Normalize legacy trial subscriptions to the active free core workspace before
-- removing the trial status and trial timestamp from the data model.
UPDATE "Subscription"
SET
  "status" = 'ACTIVE',
  "planId" = COALESCE((SELECT "id" FROM "Plan" WHERE "code" = 'free' LIMIT 1), "planId"),
  "graceEndsAt" = NULL,
  "pendingPlanId" = NULL
WHERE "status" = 'TRIAL';

-- AlterEnum
ALTER TABLE "Subscription" ALTER COLUMN "status" DROP DEFAULT;
ALTER TYPE "SubscriptionStatus" RENAME TO "SubscriptionStatus_old";
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'PAST_DUE', 'GRACE', 'CANCELED');
ALTER TABLE "Subscription"
  ALTER COLUMN "status" TYPE "SubscriptionStatus"
  USING ("status"::text::"SubscriptionStatus");
ALTER TABLE "Subscription" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';
DROP TYPE "SubscriptionStatus_old";

-- AlterTable
ALTER TABLE "Subscription" DROP COLUMN "trialEndsAt";
