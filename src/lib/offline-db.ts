import { openDB, type DBSchema, type IDBPDatabase } from "idb";

import type {
  Cue,
  DancePreferences,
  DanceTrack,
  Performance,
  Production,
  ScriptDocument,
  ScriptLabel,
} from "@/lib/types";
import type { PerformanceSessionSnapshot } from "@/lib/performance-session";

/** Metadatos del libreto; los bytes del PDF viven en el store `pdfs`. */
export type PreparedScriptDocument = Omit<ScriptDocument, "pdfData">;

/**
 * Datos que se descargan antes de la función para poder operar sin red.
 * El PDF es opcional: es el archivo más pesado y no siempre hace falta.
 */
export interface PreparedPerformanceBundle {
  version: 1;
  productionId: string;
  production: Production;
  cues: Cue[];
  labels: ScriptLabel[];
  scriptDocument: PreparedScriptDocument | null;
  danceTracks: DanceTrack[];
  dancePreferences: DancePreferences | null;
  savedAtMs: number;
  includesPdf: boolean;
  /** Tamaño aproximado del paquete (JSON + PDF) en bytes. */
  bytes: number;
}

export interface OutboxEntry {
  performanceId: string;
  productionId: string;
  performance: Performance;
  queuedAtMs: number;
  attempts: number;
  lastError?: string;
}

interface OfflineDb extends DBSchema {
  sessions: {
    key: string;
    value: PerformanceSessionSnapshot;
  };
  prepared: {
    key: string;
    value: PreparedPerformanceBundle;
  };
  outbox: {
    key: string;
    value: OutboxEntry;
  };
  pdfs: {
    key: string;
    value: { productionId: string; fileName: string; blob: Blob; savedAtMs: number };
  };
}

const DB_NAME = "regiduria-offline";
const DB_VERSION = 1;
let dbPromise: Promise<IDBPDatabase<OfflineDb>> | null = null;

export function offlineDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

export function getOfflineDb(): Promise<IDBPDatabase<OfflineDb>> {
  if (!offlineDbAvailable()) {
    return Promise.reject(new Error("IndexedDB no está disponible en este navegador."));
  }
  if (!dbPromise) {
    dbPromise = openDB<OfflineDb>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("sessions")) db.createObjectStore("sessions", { keyPath: "productionId" });
        if (!db.objectStoreNames.contains("prepared")) db.createObjectStore("prepared", { keyPath: "productionId" });
        if (!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox", { keyPath: "performanceId" });
        if (!db.objectStoreNames.contains("pdfs")) db.createObjectStore("pdfs", { keyPath: "productionId" });
      },
    });
  }
  return dbPromise;
}

export async function putSessionSnapshot(snapshot: PerformanceSessionSnapshot): Promise<void> {
  if (!offlineDbAvailable()) return;
  try {
    const db = await getOfflineDb();
    await db.put("sessions", snapshot);
  } catch {
    // IndexedDB can fail in private mode; localStorage remains the fallback.
  }
}

export async function getSessionSnapshot(productionId: string): Promise<PerformanceSessionSnapshot | null> {
  if (!offlineDbAvailable()) return null;
  try {
    const db = await getOfflineDb();
    return (await db.get("sessions", productionId)) ?? null;
  } catch {
    return null;
  }
}

export async function deleteSessionSnapshot(productionId: string): Promise<void> {
  if (!offlineDbAvailable()) return;
  try {
    const db = await getOfflineDb();
    await db.delete("sessions", productionId);
  } catch {
    // Ignore: the synchronous localStorage mirror is already cleared.
  }
}

export async function putPreparedBundle(bundle: PreparedPerformanceBundle): Promise<void> {
  if (!offlineDbAvailable()) return;
  const db = await getOfflineDb();
  await db.put("prepared", bundle);
}

export async function getPreparedBundle(productionId: string): Promise<PreparedPerformanceBundle | null> {
  if (!offlineDbAvailable()) return null;
  try {
    const db = await getOfflineDb();
    return (await db.get("prepared", productionId)) ?? null;
  } catch {
    return null;
  }
}

export async function listPreparedBundles(): Promise<PreparedPerformanceBundle[]> {
  if (!offlineDbAvailable()) return [];
  try {
    const db = await getOfflineDb();
    return await db.getAll("prepared");
  } catch {
    return [];
  }
}

export async function deletePreparedBundle(productionId: string): Promise<void> {
  if (!offlineDbAvailable()) return;
  try {
    const db = await getOfflineDb();
    await db.delete("prepared", productionId);
    await db.delete("pdfs", productionId);
  } catch {
    // Ignore.
  }
}

export async function putOfflinePdf(productionId: string, fileName: string, blob: Blob): Promise<void> {
  if (!offlineDbAvailable()) return;
  const db = await getOfflineDb();
  await db.put("pdfs", { productionId, fileName, blob, savedAtMs: Date.now() });
}

export async function getOfflinePdf(productionId: string): Promise<{ fileName: string; blob: Blob } | null> {
  if (!offlineDbAvailable()) return null;
  try {
    const db = await getOfflineDb();
    const entry = await db.get("pdfs", productionId);
    return entry ? { fileName: entry.fileName, blob: entry.blob } : null;
  } catch {
    return null;
  }
}

export async function deleteOfflinePdf(productionId: string): Promise<void> {
  if (!offlineDbAvailable()) return;
  try {
    const db = await getOfflineDb();
    await db.delete("pdfs", productionId);
  } catch {
    // Ignore: there is no PDF to clean up.
  }
}

export async function putOutboxEntry(entry: OutboxEntry): Promise<void> {
  if (!offlineDbAvailable()) return;
  const db = await getOfflineDb();
  await db.put("outbox", entry);
}

export async function deleteOutboxEntry(performanceId: string): Promise<void> {
  if (!offlineDbAvailable()) return;
  const db = await getOfflineDb();
  await db.delete("outbox", performanceId);
}

export async function listOutboxEntries(): Promise<OutboxEntry[]> {
  if (!offlineDbAvailable()) return [];
  try {
    const db = await getOfflineDb();
    return await db.getAll("outbox");
  } catch {
    return [];
  }
}
