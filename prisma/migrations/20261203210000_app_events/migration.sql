CREATE TABLE "AppEvent" (
    "id" TEXT NOT NULL,
    "installId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "props" JSONB NOT NULL DEFAULT '{}',
    "appVersion" TEXT,
    "build" TEXT,
    "platform" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AppEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AppEvent_name_createdAt_idx" ON "AppEvent"("name", "createdAt");
CREATE INDEX "AppEvent_installId_createdAt_idx" ON "AppEvent"("installId", "createdAt");
