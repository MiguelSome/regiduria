import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/auth";
import { AccessError, requireOwner, requireProductionRole } from "@/lib/auth/access";
import {
  MAX_PDF_BYTES,
  PDF_MIME_TYPE,
  createSignedPdfUrl,
  deletePdfBlob,
  isBlobStorageEnabled,
  uploadPdfBlob,
} from "@/lib/pdf-storage";
import { prisma } from "@/lib/prisma";

function errorResponse(error: unknown) {
  const status = error instanceof AccessError ? error.status : 400;
  return NextResponse.json(
    { error: error instanceof Error ? error.message : "Error interno." },
    { status },
  );
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const productionId = searchParams.get("productionId");
  if (!productionId) return NextResponse.json({ error: "Falta productionId." }, { status: 400 });

  try {
    await requireProductionRole(user.id, productionId);
  } catch (error) {
    return errorResponse(error);
  }

  const doc = await prisma.scriptDocument.findFirst({ where: { productionId } });
  if (!doc) return NextResponse.json({ document: null });

  const metadata = {
    id: doc.id,
    productionId: doc.productionId,
    fileName: doc.fileName,
    displayName: doc.displayName ?? undefined,
    updatedAt: doc.updatedAt.toISOString(),
    mimeType: doc.mimeType ?? PDF_MIME_TYPE,
    size: doc.size ?? doc.pdfData?.byteLength ?? undefined,
  };

  if (doc.storageKey) {
    let pdfUrl: string | null = null;
    try {
      pdfUrl = await createSignedPdfUrl(doc.storageKey);
    } catch (error) {
      console.error("[api/documents] No se pudo firmar la URL del PDF", error);
    }
    if (pdfUrl) {
      return NextResponse.json({ document: { ...metadata, pdfUrl } });
    }
    // Si el almacenamiento no está disponible, conservamos una copia en BD.
    if (!doc.pdfData) {
      return NextResponse.json(
        { error: "El PDF no está disponible temporalmente." },
        { status: 503 },
      );
    }
  }

  if (!doc.pdfData) {
    return NextResponse.json(
      { error: "El PDF no está disponible temporalmente." },
      { status: 503 },
    );
  }

  return NextResponse.json({
    document: { ...metadata, pdfBase64: Buffer.from(doc.pdfData).toString("base64") },
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const form = await request.formData();
  const productionId = String(form.get("productionId") ?? "");
  const file = form.get("file");
  if (!productionId || !(file instanceof File)) {
    return NextResponse.json({ error: "Falta productionId o archivo." }, { status: 400 });
  }

  try {
    await requireOwner(user.id, productionId);
  } catch (error) {
    return errorResponse(error);
  }

  if (file.size === 0) {
    return NextResponse.json({ error: "El archivo está vacío." }, { status: 400 });
  }
  if (file.size > MAX_PDF_BYTES) {
    return NextResponse.json(
      { error: "El PDF supera el límite de 50 MB." },
      { status: 413 },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  // El tipo declarado por el navegador no es fiable: comprobamos la firma real.
  if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") {
    return NextResponse.json({ error: "El archivo no es un PDF válido." }, { status: 415 });
  }

  const fileName = file.name;
  const displayName = fileName.replace(/\.pdf$/i, "");

  let stored: { storageKey?: string; mimeType: string; size: number } = {
    mimeType: PDF_MIME_TYPE,
    size: bytes.byteLength,
  };
  if (isBlobStorageEnabled()) {
    try {
      stored = await uploadPdfBlob(productionId, bytes, fileName);
    } catch (error) {
      console.error("[api/documents] No se pudo subir a Blob", error);
      return NextResponse.json(
        { error: "No se pudo guardar el PDF en el almacenamiento." },
        { status: 502 },
      );
    }
  }

  const blobStorageKey = stored.storageKey;
  const document = await prisma.$transaction(async (tx) => {
    const previous = await tx.scriptDocument.findUnique({
      where: { productionId },
      select: { storageKey: true },
    });
    await tx.cue.deleteMany({ where: { scriptDocumentId: productionId } });
    await tx.scriptLabel.deleteMany({ where: { documentId: productionId } });
    const saved = await tx.scriptDocument.upsert({
      where: { productionId },
      create: {
        id: productionId,
        productionId,
        fileName,
        displayName,
        pdfData: blobStorageKey ? null : bytes,
        storageKey: blobStorageKey,
        mimeType: stored.mimeType,
        size: stored.size,
      },
      update: {
        fileName,
        displayName,
        pdfData: blobStorageKey ? null : bytes,
        storageKey: blobStorageKey,
        mimeType: stored.mimeType,
        size: stored.size,
      },
    });
    return { saved, previousStorageKey: previous?.storageKey ?? null };
  });

  // El blob anterior se borra después de confirmar la nueva fila.
  if (document.previousStorageKey && document.previousStorageKey !== blobStorageKey) {
    await deletePdfBlob(document.previousStorageKey);
  }

  return NextResponse.json({
    document: {
      id: document.saved.id,
      productionId: document.saved.productionId,
      fileName: document.saved.fileName,
      displayName: document.saved.displayName ?? undefined,
      updatedAt: document.saved.updatedAt.toISOString(),
      mimeType: document.saved.mimeType ?? PDF_MIME_TYPE,
      size: document.saved.size ?? undefined,
      storage: document.saved.storageKey ? "blob" : "database",
    },
  });
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const productionId = searchParams.get("productionId");
  if (!productionId) return NextResponse.json({ error: "Falta productionId." }, { status: 400 });

  try {
    await requireOwner(user.id, productionId);
  } catch (error) {
    return errorResponse(error);
  }

  const previous = await prisma.scriptDocument.findUnique({
    where: { productionId },
    select: { storageKey: true },
  });
  await prisma.scriptDocument.deleteMany({ where: { productionId } });
  if (previous?.storageKey) await deletePdfBlob(previous.storageKey);
  return NextResponse.json({ ok: true });
}
