-- Shared cache for outside nutrition lookups. Additive only: a new table nothing else references.
CREATE TABLE "ExternalLookupCache" (
    "key" TEXT NOT NULL,
    "namespace" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalLookupCache_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "ExternalLookupCache_expiresAt_idx" ON "ExternalLookupCache"("expiresAt");
CREATE INDEX "ExternalLookupCache_namespace_idx" ON "ExternalLookupCache"("namespace");
