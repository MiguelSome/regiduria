import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const body = await request.json().catch(() => null) as { documentId?: string; displayName?: string } | null;
  const documentId = String(body?.documentId ?? "");
  const displayName = String(body?.displayName ?? "").trim();
  if (!documentId || !displayName) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });

  const document = await prisma.scriptDocument.findFirst({ where: { id: documentId, production: { ownerId: user.id } } });
  if (!document) return NextResponse.json({ error: "No se encontró el PDF." }, { status: 404 });
  const updated = await prisma.scriptDocument.update({ where: { id: document.id }, data: { displayName } });
  return NextResponse.json({
    document: {
      id: updated.id, productionId: updated.productionId, fileName: updated.fileName,
      displayName: updated.displayName ?? undefined, updatedAt: updated.updatedAt.toISOString(),
    },
  });
}
