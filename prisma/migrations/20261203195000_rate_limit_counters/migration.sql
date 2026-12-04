CREATE TABLE "RateLimitCounter" (
    "key" TEXT PRIMARY KEY,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL CHECK ("count" > 0)
);

CREATE INDEX "RateLimitCounter_windowStart_idx" ON "RateLimitCounter" ("windowStart");
