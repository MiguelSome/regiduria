import {
  getCuesByProduction,
  getDancePreferences,
  getDanceTracks,
  getPerformances,
  getProductions,
  getScriptDocument,
  getScriptDocumentMetadata,
  getScriptLabels,
  savePerformance,
} from "@/lib/data-service";
import {
  deleteOfflinePdf,
  deleteOutboxEntry,
  getOfflinePdf,
  getPreparedBundle,
  listOutboxEntries,
  listPreparedBundles,
  putOfflinePdf,
  putOutboxEntry,
  putPreparedBundle,
  type PreparedPerformanceBundle,
} from "@/lib/offline-db";
import {
  clearPerformanceSessionFor,
  mergeOpenRunRecords,
} from "@/lib/performance-session";
import type { Performance, Production, ScriptDocument } from "@/lib/types";

export interface OfflineBundleSummary {
  savedAtMs: number;
  includesPdf: boolean;
  bytes: number;
}

function bundleBytes(value: unknown): number {
  try {
    return new Blob([JSON.stringify(value)]).size;
  } catch {
    return 0;
  }
}

/** Descarga y guarda en IndexedDB todo lo necesario para operar sin red. */
export async function preparePerformanceOffline(
  productionId: string,
  includePdf: boolean,
): Promise<OfflineBundleSummary> {
  const productions = await getProductions();
  const production = productions.find((item) => item.id === productionId);
  if (!production) throw new Error("No se encontró la producción seleccionada.");

  const [cues, scriptDocument, danceTracks, dancePreferences] = await Promise.all([
    getCuesByProduction(productionId),
    getScriptDocumentMetadata(productionId),
    getDanceTracks(productionId),
    getDancePreferences(),
  ]);
  const labels = scriptDocument ? await getScriptLabels(scriptDocument.id) : [];

  let savedPdfBytes = 0;
  let includesPdf = false;
  if (includePdf && scriptDocument) {
    const downloaded = await getScriptDocument(productionId);
    if (downloaded?.pdfData) {
      await putOfflinePdf(productionId, downloaded.fileName, downloaded.pdfData);
      savedPdfBytes = downloaded.pdfData.size;
      includesPdf = true;
    }
  }
  if (!includesPdf) {
    // Volver a preparar sin PDF no debe dejar el libreto anterior en disco.
    await deleteOfflinePdf(productionId);
  }

  const bundle: PreparedPerformanceBundle = {
    version: 1,
    productionId,
    production,
    cues,
    labels,
    scriptDocument,
    danceTracks,
    dancePreferences: dancePreferences ?? null,
    savedAtMs: Date.now(),
    includesPdf,
    bytes: 0,
  };
  bundle.bytes = bundleBytes(bundle) + savedPdfBytes;
  await putPreparedBundle(bundle);

  return {
    savedAtMs: bundle.savedAtMs,
    includesPdf: bundle.includesPdf,
    bytes: bundle.bytes,
  };
}

/** Resume lo que ya está descargado para una producción. */
export async function describePreparedPerformance(
  productionId: string,
): Promise<OfflineBundleSummary | null> {
  const bundle = await getPreparedBundle(productionId);
  if (!bundle) return null;
  return {
    savedAtMs: bundle.savedAtMs,
    includesPdf: bundle.includesPdf,
    bytes: bundle.bytes ?? 0,
  };
}

export async function loadPreparedPerformance(
  productionId: string,
): Promise<PreparedPerformanceBundle | null> {
  return getPreparedBundle(productionId);
}

export async function loadOfflinePdf(productionId: string) {
  return getOfflinePdf(productionId);
}

/** Producciones que ya se prepararon para operar sin red. */
export async function listOfflineProductions(): Promise<Production[]> {
  const bundles = await listPreparedBundles();
  return bundles.map((bundle) => bundle.production);
}

/**
 * Reconstruye el libreto (metadatos + PDF) desde IndexedDB. Devuelve `null`
 * cuando el PDF no se incluyó en la preparación.
 */
export async function loadOfflineScriptDocument(
  productionId: string,
): Promise<ScriptDocument | null> {
  const bundle = await getPreparedBundle(productionId);
  if (!bundle?.scriptDocument) return null;
  const pdf = bundle.includesPdf ? await getOfflinePdf(productionId) : null;
  if (!pdf) return null;
  return {
    ...bundle.scriptDocument,
    pdfData: pdf.blob,
  };
}

/** Guarda una escritura de modo función para enviarla al recuperar la red. */
export async function queuePerformanceSave(performance: Performance, error?: unknown): Promise<void> {
  const existing = (await listOutboxEntries()).find((entry) => entry.performanceId === performance.id);
  await putOutboxEntry({
    performanceId: performance.id,
    productionId: performance.productionId,
    performance,
    queuedAtMs: Date.now(),
    attempts: (existing?.attempts ?? 0) + 1,
    lastError: error instanceof Error ? error.message : undefined,
  });
}

/** Una escritura online correcta deja obsoleta cualquier copia en la cola. */
export async function clearQueuedPerformance(performanceId: string): Promise<void> {
  await deleteOutboxEntry(performanceId);
}

export interface OutboxFlushResult {
  synced: number;
  pending: number;
  conflicts: number;
}

/**
 * Envía las funciones guardadas offline. Si el servidor ya tiene más progreso
 * del mismo registro, se fusiona para no perder lanzamientos; si el servidor
 * ya lo cerró, se conserva el servidor y la entrada queda pendiente para
 * revisión manual.
 */
export async function flushOfflineOutbox(): Promise<OutboxFlushResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { synced: 0, pending: (await listOutboxEntries()).length, conflicts: 0 };
  }
  const entries = await listOutboxEntries();
  const serverPerformances = entries.length > 0 ? await getPerformances() : [];
  const byId = new Map(serverPerformances.map((performance) => [performance.id, performance]));

  let synced = 0;
  let conflicts = 0;
  let pending = 0;

  for (const entry of entries) {
    const server = byId.get(entry.performanceId);
    const local = entry.performance;

    if (server?.runReport?.endedAt) {
      conflicts += 1;
      pending += 1;
      await putOutboxEntry({
        ...entry,
        attempts: entry.attempts + 1,
        lastError: "El servidor ya cerró esta función; revisa ambas versiones.",
      });
      continue;
    }

    const merged = server ? mergeOpenRunRecords(server, local) : local;

    try {
      await savePerformance(merged);
      await deleteOutboxEntry(entry.performanceId);
      if (merged.runReport?.endedAt) {
        clearPerformanceSessionFor(merged.productionId, merged.id);
      }
      synced += 1;
    } catch (error) {
      pending += 1;
      await putOutboxEntry({
        ...entry,
        performance: merged,
        attempts: entry.attempts + 1,
        lastError: error instanceof Error ? error.message : "Error al sincronizar.",
      });
    }
  }

  return { synced, pending, conflicts };
}

export async function pendingOutboxCount(): Promise<number> {
  return (await listOutboxEntries()).length;
}
