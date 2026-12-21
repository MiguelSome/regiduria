import { NextResponse } from "next/server";
import { handleUpload } from "@vercel/blob/client";
import type { HandleUploadBody } from "@vercel/blob/client";

import { getCurrentUser } from "@/lib/auth/auth";
import { AccessError, requireOwner } from "@/lib/auth/access";
import {
  MAX_PDF_BYTES,
  PDF_MIME_TYPE,
  isBlobStorageEnabled,
  pdfPathnamePrefix,
} from "@/lib/pdf-storage";
import { assertPdfQuota } from "@/lib/pdf-quota";

function statusFor(error: unknown): number {
  return error instanceof AccessError ? error.status : 400;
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

  let body: HandleUploadBody;
  try {
    body = await request.json() as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        let productionId = "";
        let size = 0;
        try {
          const payload = JSON.parse(clientPayload ?? "{}") as {
            productionId?: unknown;
            size?: unknown;
          };
          productionId = String(payload.productionId ?? "");
          size = Number(payload.size ?? 0);
        } catch {
          throw new AccessError("Datos de subida inválidos.");
        }
        if (!productionId) throw new AccessError("Falta la producción de la subida.");
        await requireOwner(user.id, productionId);
        if (size <= 0 || size > MAX_PDF_BYTES) {
          throw new AccessError("El tamaño del PDF no es válido.");
        }
        if (!pathname.startsWith(pdfPathnamePrefix(productionId))) {
          throw new AccessError("Ruta de subida no permitida.");
        }
        await assertPdfQuota(user.id, productionId, size);
        return {
          allowedContentTypes: [PDF_MIME_TYPE],
          maximumSizeInBytes: MAX_PDF_BYTES,
          addRandomSuffix: false,
          allowOverwrite: false,
        };
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (error) {
    console.error("[api/documents/upload]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudo autorizar la subida." },
      { status: statusFor(error) },
    );
  }
}
