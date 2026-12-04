-- Adaptive calorie targets: goal settings, Apple Health weight samples, weekly check-ins. Additive only.
ALTER TABLE "UserProfile" ADD COLUMN "goalWeightLbs" DOUBLE PRECISION;
ALTER TABLE "UserProfile" ADD COLUMN "weeklyRateLbs" DOUBLE PRECISION;
ALTER TABLE "UserProfile" ADD COLUMN "adaptiveTargetsEnabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "WeightEntry" ADD COLUMN "bodyFatPercent" DOUBLE PRECISION;
ALTER TABLE "WeightEntry" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE "WeightEntry" ADD COLUMN "externalId" TEXT;
ALTER TABLE "WeightEntry" ADD COLUMN "measuredAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "WeightEntry_userId_externalId_key" ON "WeightEntry"("userId", "externalId");

CREATE TABLE "AdaptiveCheckIn" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "mode" TEXT NOT NULL,
    "confidence" TEXT NOT NULL,
    "trendWeightLbs" DOUBLE PRECISION,
    "weeklyTrendChangeLbs" DOUBLE PRECISION,
    "estimatedMaintenance" INTEGER NOT NULL,
    "maintainCalories" INTEGER NOT NULL,
    "loseCalories" INTEGER NOT NULL,
    "gainCalories" INTEGER NOT NULL,
    "previousCalorieGoal" INTEGER NOT NULL,
    "newCalorieGoal" INTEGER NOT NULL,
    "applied" BOOLEAN NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdaptiveCheckIn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdaptiveCheckIn_userId_day_key" ON "AdaptiveCheckIn"("userId", "day");
CREATE INDEX "AdaptiveCheckIn_userId_createdAt_idx" ON "AdaptiveCheckIn"("userId", "createdAt");
ALTER TABLE "AdaptiveCheckIn" ADD CONSTRAINT "AdaptiveCheckIn_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
