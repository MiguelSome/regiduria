import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/auth";
import { AccessError, requireOwner } from "@/lib/auth/access";
import {
  MAX_PDF_BYTES,
  PDF_MIME_TYPE,
  deletePdfBlob,
  isBlobStorageEnabled,
  pdfPathnamePrefix,
  verifyPdfBlob,
} from "@/lib/pdf-storage";
import { assertPdfQuota } from "@/lib/pdf-quota";
import { prisma } from "@/lib/prisma";

function errorResponse(error: unknown) {
  const status = error instanceof AccessError ? error.status : 400;
  return NextResponse.json(
    { error: error instanceof Error ? error.message : "Error interno." },
    { status },
  );
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  if (!isBlobStorageEnabled()) {
    return NextResponse.json(
      { error: "El almacenamiento de PDFs no está configurado." },
      { status: 503 },
    );
  }

  const body = await request.json().catch(() => null) as {
    productionId?: string;
    fileName?: string;
    storageKey?: string;
  } | null;

  const productionId = String(body?.productionId ?? "");
  const storageKey = String(body?.storageKey ?? "");
  const fileName = String(body?.fileName ?? "").trim().slice(0, 200);
  if (!productionId || !storageKey || !fileName) {
    return NextResponse.json({ error: "Faltan datos del PDF." }, { status: 400 });
  }
  if (!storageKey.startsWith(pdfPathnamePrefix(productionId))) {
    return NextResponse.json({ error: "Ruta de PDF no permitida." }, { status: 400 });
  }

  try {
    await requireOwner(user.id, productionId);
  } catch (error) {
    return errorResponse(error);
  }

  const blob = await verifyPdfBlob(storageKey);
  if (!blob) {
    return NextResponse.json({ error: "El PDF subido no está disponible." }, { status: 404 });
  }
  if (blob.size <= 0 || blob.size > MAX_PDF_BYTES) {
    return NextResponse.json({ error: "El tamaño del PDF no es válido." }, { status: 413 });
  }
  if (blob.contentType && blob.contentType !== PDF_MIME_TYPE) {
    return NextResponse.json({ error: "El archivo no es un PDF válido." }, { status: 415 });
  }

  try {
    await assertPdfQuota(user.id, productionId, blob.size);
  } catch (error) {
    return errorResponse(error);
  }

  const displayName = fileName.replace(/\.pdf$/i, "").slice(0, 120);
  const { saved, previousStorageKey } = await prisma.$transaction(async (tx) => {
    const previous = await tx.scriptDocument.findUnique({
      where: { productionId },
      select: { storageKey: true },
    });
    await tx.cue.deleteMany({ where: { scriptDocumentId: productionId } });
    await tx.scriptLabel.deleteMany({ where: { documentId: productionId } });
    const document = await tx.scriptDocument.upsert({
      where: { productionId },
      create: {
        id: productionId,
        productionId,
        fileName,
        displayName,
        pdfData: null,
        storageKey,
        mimeType: PDF_MIME_TYPE,
        size: blob.size,
      },
      update: {
        fileName,
        displayName,
        pdfData: null,
        storageKey,
        mimeType: PDF_MIME_TYPE,
        size: blob.size,
      },
    });
    return { saved: document, previousStorageKey: previous?.storageKey ?? null };
  });

  if (previousStorageKey && previousStorageKey !== storageKey) {
    await deletePdfBlob(previousStorageKey);
  }

  return NextResponse.json({
    document: {
      id: saved.id,
      productionId: saved.productionId,
      fileName: saved.fileName,
      displayName: saved.displayName ?? undefined,
      updatedAt: saved.updatedAt.toISOString(),
      mimeType: saved.mimeType ?? PDF_MIME_TYPE,
      size: saved.size ?? blob.size,
      storage: "blob",
    },
  });
}
