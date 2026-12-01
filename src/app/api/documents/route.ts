import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const productionId = searchParams.get("productionId");
  if (!productionId) return NextResponse.json({ error: "Falta productionId." }, { status: 400 });

  const doc = await prisma.scriptDocument.findFirst({
    where: { productionId, production: { ownerId: user.id } },
  });
  if (!doc) return NextResponse.json({ document: null });

  return NextResponse.json({
    document: {
      id: doc.id,
      productionId: doc.productionId,
      fileName: doc.fileName,
      displayName: doc.displayName ?? undefined,
      updatedAt: doc.updatedAt.toISOString(),
      pdfBase64: Buffer.from(doc.pdfData).toString("base64"),
    },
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

  const production = await prisma.production.findFirst({ where: { id: productionId, ownerId: user.id } });
  if (!production) return NextResponse.json({ error: "Proyecto no encontrado." }, { status: 404 });

  const bytes = Buffer.from(await file.arrayBuffer());
  const fileName = file.name;
  const displayName = fileName.replace(/\.pdf$/i, "");

  const document = await prisma.$transaction(async (tx) => {
    await tx.cue.deleteMany({ where: { scriptDocumentId: productionId, production: { ownerId: user.id } } });
    await tx.scriptLabel.deleteMany({ where: { documentId: productionId, production: { ownerId: user.id } } });
    return tx.scriptDocument.upsert({
      where: { productionId },
      create: { id: productionId, productionId, fileName, displayName, pdfData: bytes },
      update: { fileName, displayName, pdfData: bytes },
    });
  });

  return NextResponse.json({
    document: {
      id: document.id,
      productionId: document.productionId,
      fileName: document.fileName,
      displayName: document.displayName ?? undefined,
      updatedAt: document.updatedAt.toISOString(),
    },
  });
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const productionId = searchParams.get("productionId");
  if (!productionId) return NextResponse.json({ error: "Falta productionId." }, { status: 400 });

  await prisma.scriptDocument.deleteMany({ where: { productionId, production: { ownerId: user.id } } });
  return NextResponse.json({ ok: true });
}
