import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/auth";
import { MAX_PDF_BYTES, isBlobStorageEnabled } from "@/lib/pdf-storage";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  return NextResponse.json({
    blob: isBlobStorageEnabled(),
    maxBytes: MAX_PDF_BYTES,
  });
}
