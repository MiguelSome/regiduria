-- AlterTable
ALTER TABLE "ScriptDocument" ALTER COLUMN "pdfData" DROP NOT NULL,
ADD COLUMN "storageKey" TEXT,
ADD COLUMN "mimeType" TEXT,
ADD COLUMN "size" INTEGER;
