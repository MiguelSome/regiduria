import "server-only";

import { AccessError } from "@/lib/auth/permissions";
import { pdfUserQuotaBytes } from "@/lib/pdf-storage-core";
import { prisma } from "@/lib/prisma";

/**
 * Valida que el propietario no supere su cuota de PDFs. El documento actual de
 * la producción se descuenta porque va a ser sustituido, no sumado.
 */
export async function assertPdfQuota(
  userId: string,
  productionId: string,
  incomingSize: number,
): Promise<void> {
  if (!Number.isFinite(incomingSize) || incomingSize <= 0) {
    throw new AccessError("El tamaño del PDF no es válido.");
  }

  const [usage, current] = await Promise.all([
    prisma.scriptDocument.aggregate({
      _sum: { size: true },
      where: { production: { ownerId: userId } },
    }),
    prisma.scriptDocument.findUnique({
      where: { productionId },
      select: { size: true },
    }),
  ]);

  const used = Math.max(0, (usage._sum.size ?? 0) - (current?.size ?? 0));
  const quota = pdfUserQuotaBytes();
  if (used + incomingSize > quota) {
    const usedMb = Math.ceil(used / (1024 * 1024));
    const quotaMb = Math.ceil(quota / (1024 * 1024));
    throw new AccessError(
      `Has alcanzado la cuota de PDFs (${usedMb} MB de ${quotaMb} MB). Elimina algún libreto para subir otro.`,
    );
  }
}
