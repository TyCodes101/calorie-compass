-- Production food fixes read at request time. Additive only: a new table nothing else references.
CREATE TABLE "FoodHotfix" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "recordMatch" TEXT NOT NULL,
    "queryMatch" TEXT,
    "replacement" JSONB,
    "note" TEXT NOT NULL,
    "reportRef" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FoodHotfix_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FoodHotfix_active_idx" ON "FoodHotfix"("active");
