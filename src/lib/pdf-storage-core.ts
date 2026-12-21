import { randomUUID } from "node:crypto";
import { del, get, head, put } from "@vercel/blob";

export const MAX_PDF_BYTES = 50 * 1024 * 1024;
export const PDF_MIME_TYPE = "application/pdf";

/** Cuota total de PDFs por propietario (configurable). */
export const DEFAULT_PDF_USER_QUOTA_BYTES = 500 * 1024 * 1024;

export function pdfUserQuotaBytes(): number {
  const raw = Number(process.env.PDF_USER_QUOTA_BYTES);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_PDF_USER_QUOTA_BYTES;
}

/** Sin token, el PDF sigue guardándose en Postgres (fallback local). */
export function isBlobStorageEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

/** Prefijo obligatorio para que un cliente no pueda escribir fuera de su PDF. */
export function pdfPathnamePrefix(productionId: string): string {
  return `pdfs/${productionId}/`;
}

export function newPdfPathname(productionId: string, fileName: string): string {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "libreto.pdf";
  const unique = randomUUID();
  return `${pdfPathnamePrefix(productionId)}${unique}-${safeName.endsWith(".pdf") ? safeName : `${safeName}.pdf`}`;
}

export interface StoredPdfBlob {
  storageKey: string;
  mimeType: string;
  size: number;
}

export async function uploadPdfBlob(
  productionId: string,
  bytes: Uint8Array,
  fileName: string,
): Promise<StoredPdfBlob> {
  const pathname = newPdfPathname(productionId, fileName);
  const result = await put(pathname, Buffer.from(bytes), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: false,
    contentType: PDF_MIME_TYPE,
  });

  return {
    storageKey: result.pathname,
    mimeType: result.contentType || PDF_MIME_TYPE,
    size: bytes.byteLength,
  };
}

export async function deletePdfBlob(storageKey: string): Promise<void> {
  if (!isBlobStorageEnabled()) return;
  try {
    await del(storageKey);
  } catch (error) {
    // La fila debe poder borrarse aunque el objeto ya no exista.
    console.warn("[pdf-storage] No se pudo borrar el blob", storageKey, error);
  }
}

export async function verifyPdfBlob(storageKey: string): Promise<{ size: number; contentType: string } | null> {
  if (!isBlobStorageEnabled()) return null;
  try {
    const blob = await head(storageKey);
    return { size: blob.size, contentType: blob.contentType };
  } catch {
    return null;
  }
}

export async function readPdfBlob(storageKey: string): Promise<Uint8Array | null> {
  if (!isBlobStorageEnabled()) return null;
  const blob = await get(storageKey, { access: "private" });
  if (!blob) return null;
  return new Uint8Array(await new Response(blob.stream).arrayBuffer());
}

type SignedUrlApi = {
  issueSignedToken: (options: {
    pathname: string;
    operations: ("get" | "head" | "put" | "delete")[];
    validUntil?: number;
  }) => Promise<{ delegationToken: string; clientSigningToken: string; validUntil: number }>;
  presignUrl: (
    token: { delegationToken: string; clientSigningToken: string },
    options: {
      access: "private" | "public";
      operation: "get";
      pathname: string;
      validUntil?: number;
    },
  ) => Promise<{ presignedUrl: string }>;
};

/**
 * URL temporal para que el navegador descargue un blob privado sin exponer el
 * token de escritura. El SDK la expone en runtime aunque sus tipos actuales no
 * la declaren en el entrypoint principal.
 */
export async function createSignedPdfUrl(storageKey: string): Promise<string | null> {
  if (!isBlobStorageEnabled()) return null;

  const blob = await import("@vercel/blob") as unknown as SignedUrlApi;
  const validUntil = Date.now() + 10 * 60 * 1000;
  const token = await blob.issueSignedToken({
    pathname: storageKey,
    operations: ["get"],
    validUntil,
  });
  const { presignedUrl } = await blob.presignUrl(token, {
    access: "private",
    operation: "get",
    pathname: storageKey,
    validUntil,
  });
  return presignedUrl;
}
