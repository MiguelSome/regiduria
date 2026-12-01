-- CreateEnum
CREATE TYPE "ProductionStatus" AS ENUM ('Activa', 'Archivada');

-- CreateEnum
CREATE TYPE "SyncStatus" AS ENUM ('Sincronizado', 'Pendiente', 'Conflicto');

-- CreateEnum
CREATE TYPE "ProductionMode" AS ENUM ('standard', 'dance');

-- CreateEnum
CREATE TYPE "CueStatus" AS ENUM ('Borrador', 'Preparado', 'Ejecutado', 'Pendiente');

-- CreateEnum
CREATE TYPE "CueExecutionState" AS ENUM ('Preparacion', 'Funcion');

-- CreateEnum
CREATE TYPE "ScriptLabelCategory" AS ENUM ('act', 'scene', 'cue');

-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('Abierta', 'Seguimiento', 'Cerrada');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Production" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT NOT NULL DEFAULT '',
    "venue" TEXT NOT NULL DEFAULT '',
    "status" "ProductionStatus" NOT NULL DEFAULT 'Activa',
    "syncStatus" "SyncStatus" NOT NULL DEFAULT 'Pendiente',
    "lastUpdated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "summary" TEXT NOT NULL DEFAULT '',
    "departments" JSONB NOT NULL DEFAULT '[]',
    "scenes" JSONB NOT NULL DEFAULT '[]',
    "team" JSONB,
    "mode" "ProductionMode",
    "templateOrigin" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Production_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cue" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "pie" TEXT,
    "act" TEXT NOT NULL DEFAULT '',
    "scene" TEXT NOT NULL DEFAULT '',
    "department" TEXT NOT NULL,
    "observations" TEXT NOT NULL DEFAULT '',
    "status" "CueStatus" NOT NULL DEFAULT 'Borrador',
    "executionState" "CueExecutionState" NOT NULL DEFAULT 'Preparacion',
    "order" INTEGER,
    "scriptDocumentId" TEXT,
    "scriptLabelId" TEXT,
    "includedTypes" JSONB,
    "timing" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DanceTrack" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "durationMs" INTEGER,
    "order" INTEGER NOT NULL,
    "startAtMs" INTEGER,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DanceTrack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Incident" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "departments" JSONB,
    "status" "IncidentStatus" NOT NULL DEFAULT 'Abierta',

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Performance" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "time" TEXT NOT NULL,
    "prepared" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL DEFAULT 0,
    "notes" JSONB NOT NULL DEFAULT '[]',
    "runReport" JSONB,
    "reportFields" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Performance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScriptDocument" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "displayName" TEXT,
    "pdfData" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScriptDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScriptLabel" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "category" "ScriptLabelCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "pie" TEXT,
    "page" INTEGER NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "cueType" TEXT,
    "includedTypes" JSONB,
    "cueId" TEXT,
    "cueIdentifier" TEXT,
    "cueIdentifierOverride" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScriptLabel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduleTemplate" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sourceTemplateId" TEXT,
    "tracks" JSONB NOT NULL DEFAULT '[]',
    "cues" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "ScheduleTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DancePreferences" (
    "id" TEXT NOT NULL DEFAULT 'dance',
    "userId" TEXT NOT NULL,
    "countdownBands" JSONB NOT NULL DEFAULT '[]',
    "fontScale" TEXT NOT NULL DEFAULT 'normal',
    "highContrast" BOOLEAN NOT NULL DEFAULT false,
    "soundFeedback" BOOLEAN NOT NULL DEFAULT false,
    "defaultAlertBeforeMs" INTEGER NOT NULL DEFAULT 30000,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DancePreferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Production_ownerId_title_idx" ON "Production"("ownerId", "title");

-- CreateIndex
CREATE INDEX "Cue_productionId_idx" ON "Cue"("productionId");

-- CreateIndex
CREATE INDEX "DanceTrack_productionId_order_idx" ON "DanceTrack"("productionId", "order");

-- CreateIndex
CREATE INDEX "Incident_productionId_date_idx" ON "Incident"("productionId", "date");

-- CreateIndex
CREATE INDEX "Performance_productionId_date_idx" ON "Performance"("productionId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ScriptDocument_productionId_key" ON "ScriptDocument"("productionId");

-- CreateIndex
CREATE INDEX "ScriptLabel_documentId_idx" ON "ScriptLabel"("documentId");

-- CreateIndex
CREATE INDEX "ScriptLabel_productionId_idx" ON "ScriptLabel"("productionId");

-- CreateIndex
CREATE INDEX "ScheduleTemplate_ownerId_name_idx" ON "ScheduleTemplate"("ownerId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "DancePreferences_userId_key" ON "DancePreferences"("userId");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Production" ADD CONSTRAINT "Production_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cue" ADD CONSTRAINT "Cue_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DanceTrack" ADD CONSTRAINT "DanceTrack_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Performance" ADD CONSTRAINT "Performance_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScriptDocument" ADD CONSTRAINT "ScriptDocument_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScriptLabel" ADD CONSTRAINT "ScriptLabel_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "ScriptDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScriptLabel" ADD CONSTRAINT "ScriptLabel_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleTemplate" ADD CONSTRAINT "ScheduleTemplate_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DancePreferences" ADD CONSTRAINT "DancePreferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
