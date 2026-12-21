import { loadEnvConfig } from "@next/env";

import { createInterface } from "node:readline/promises";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";
import {
  isBlobStorageEnabled,
  uploadPdfBlob,
  verifyPdfBlob,
} from "../src/lib/pdf-storage-core";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

/**
 * Mueve los PDFs guardados en Postgres a Vercel Blob.
 *
 * Por defecto solo simula el trabajo. Para escribir de verdad:
 *   npm run pdf:backfill -- --apply
 * Añade `--drop-bytes` para borrar `pdfData` una vez verificado el blob
 * (mantén los bytes durante una versión si quieres poder revertir).
 */
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL no está definida.");
if (!isBlobStorageEnabled()) {
  throw new Error("Falta BLOB_READ_WRITE_TOKEN: no hay almacenamiento Blob configurado.");
}

const apply = process.argv.includes("--apply");
const dropBytes = process.argv.includes("--drop-bytes");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

function targetSummary(): string {
  try {
    const url = new URL(connectionString!);
    return `${url.hostname}:${url.port || "5432"}${url.pathname}`;
  } catch {
    return "(URL no parseable)";
  }
}

async function main() {
  console.log(`Base de datos: ${targetSummary()}`);
  console.log(apply ? "Modo: APLICAR" : "Modo: simulación (usa --apply para escribir)");
  if (dropBytes) {
    console.log("Se eliminarán los bytes de Postgres tras verificar el blob.");
    if (apply) {
      if (!process.stdin.isTTY) {
        throw new Error("Para --drop-bytes necesitas una terminal interactiva.");
      }
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const answer = await rl.question('Escribe "ELIMINAR BYTES" para confirmar: ');
      rl.close();
      if (answer.trim() !== "ELIMINAR BYTES") throw new Error("Operación cancelada.");
    }
  }

  const documents = await prisma.scriptDocument.findMany({
    select: {
      id: true,
      productionId: true,
      fileName: true,
      storageKey: true,
      pdfData: true,
    },
    orderBy: { createdAt: "asc" },
  });

  let migrated = 0;
  let dropped = 0;
  let skipped = 0;

  for (const document of documents) {
    if (document.storageKey && !document.pdfData) {
      skipped += 1;
      continue;
    }

    if (document.storageKey && document.pdfData && !dropBytes) {
      skipped += 1;
      continue;
    }

    if (document.storageKey && document.pdfData && dropBytes) {
      const blob = await verifyPdfBlob(document.storageKey);
      if (!blob || blob.size !== document.pdfData.byteLength) {
        console.warn(`[omitido] ${document.id}: el blob no coincide con los bytes guardados.`);
        skipped += 1;
        continue;
      }
      if (apply) {
        await prisma.scriptDocument.update({
          where: { id: document.id },
          data: { pdfData: null },
        });
      }
      console.log(`[bytes eliminados] ${document.id} (${document.fileName})`);
      dropped += 1;
      continue;
    }

    const bytes = document.pdfData;
    if (!bytes) {
      skipped += 1;
      continue;
    }

    console.log(`[migrar] ${document.id} (${document.fileName}, ${bytes.byteLength} bytes)`);
    if (!apply) {
      migrated += 1;
      continue;
    }

    const stored = await uploadPdfBlob(document.productionId, new Uint8Array(bytes), document.fileName);
    const verified = await verifyPdfBlob(stored.storageKey);
    if (!verified || verified.size !== bytes.byteLength) {
      throw new Error(`Verificación fallida para ${document.id}; no se actualiza la fila.`);
    }

    await prisma.scriptDocument.update({
      where: { id: document.id },
      data: {
        storageKey: stored.storageKey,
        mimeType: stored.mimeType,
        size: stored.size,
        ...(dropBytes ? { pdfData: null } : {}),
      },
    });
    if (dropBytes) dropped += 1;
    migrated += 1;
  }

  console.log(
    `Listo: ${migrated} migrados, ${dropped} sin bytes en Postgres, ${skipped} omitidos.`,
  );
  if (!apply && migrated > 0) {
    console.log("Vuelve a ejecutarlo con --apply para aplicar los cambios.");
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
