// Local safety net for an open performance run.
//
// The database remains the source of truth, but a live show cannot depend on
// every save reaching the server: a reload, a crash or a network error must
// never lose the progress of a function that has not been closed yet. This
// module mirrors the in-memory session (record, timer, cues and dance runtime)
// into localStorage, keyed by production, so `/modo-funcion` can always offer
// to resume it.
import type {
  ClockSample,
  CueLaunchEvent,
  Performance,
  PerformanceQuickIncident,
  PerformanceRunReport,
  TrackRun,
} from "@/lib/types";
import type { TrackRuntime } from "@/store/dance-runtime-store";
import {
  deleteSessionSnapshot,
  getSessionSnapshot,
  putSessionSnapshot,
} from "@/lib/offline-db";

export type SessionTimerState = "idle" | "running" | "paused" | "finished";
export type SessionExecutionMode = "rehearsal" | "show" | null;

export interface PerformanceSessionSnapshot {
  version: 1;
  productionId: string;
  record: Performance;
  timerState: SessionTimerState;
  /** Accumulated time before the current running segment. */
  elapsedBeforeMs: number;
  /** Start of the current running segment, when the timer was running. */
  runStartedAtMs: number | null;
  launchedCueIds: string[];
  notReachedCueIds: string[];
  executionMode: SessionExecutionMode;
  showSample: ClockSample | null;
  trackRuntimes: Record<string, TrackRuntime>;
  savedAtMs: number;
}

const STORAGE_PREFIX = "regiduria:performance-session:v1:";
/**
 * A very long absence is treated as a paused session: restoring it after a
 * whole night cannot add hours to the show clock. A short reload or crash,
 * however, keeps the clock running.
 */
export const MAX_RUNNING_RESUME_GAP_MS = 5 * 60 * 1000;

function storageKey(productionId: string): string {
  return `${STORAGE_PREFIX}${productionId}`;
}

function isSnapshot(value: unknown): value is PerformanceSessionSnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<PerformanceSessionSnapshot>;
  return candidate.version === 1
    && typeof candidate.productionId === "string"
    && typeof candidate.record?.id === "string"
    && typeof candidate.record?.productionId === "string"
    && Boolean(candidate.record?.runReport)
    && typeof candidate.savedAtMs === "number"
    && typeof candidate.elapsedBeforeMs === "number";
}

function isOpenRecord(record: Performance | null | undefined): boolean {
  return Boolean(record?.runReport && !record.runReport.endedAt);
}

export function loadPerformanceSession(productionId: string): PerformanceSessionSnapshot | null {
  if (typeof window === "undefined" || !productionId) return null;
  try {
    const raw = window.localStorage.getItem(storageKey(productionId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isSnapshot(parsed)) return null;
    if (parsed.productionId !== productionId || !isOpenRecord(parsed.record)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function savePerformanceSession(snapshot: PerformanceSessionSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(snapshot.productionId), JSON.stringify(snapshot));
  } catch {
    // Private mode or quota exhausted: IndexedDB may still accept the write.
  }
  void putSessionSnapshot(snapshot);
}

/**
 * IndexedDB version of the mirror. It survives larger snapshots and is the
 * fallback when localStorage is unavailable; callers that can await should
 * prefer this over the synchronous read.
 */
export async function loadPerformanceSessionAsync(
  productionId: string,
): Promise<PerformanceSessionSnapshot | null> {
  const local = loadPerformanceSession(productionId);
  const stored = await getSessionSnapshot(productionId);
  if (!stored) return local;
  if (!isOpenRecord(stored.record) || stored.productionId !== productionId) return local;
  if (!local) return stored;
  return stored.savedAtMs >= local.savedAtMs ? stored : local;
}

export function clearPerformanceSession(productionId: string): void {
  if (typeof window === "undefined" || !productionId) return;
  try {
    window.localStorage.removeItem(storageKey(productionId));
  } catch {
    // Nothing else to do if the browser refuses to touch localStorage.
  }
  void deleteSessionSnapshot(productionId);
}

/** Clears the mirror only when it belongs to the given record. */
export function clearPerformanceSessionFor(productionId: string, recordId: string): void {
  const snapshot = loadPerformanceSession(productionId);
  if (snapshot?.record.id === recordId) {
    clearPerformanceSession(productionId);
  }
}

/**
 * Elapsed time to restore. A running clock keeps counting through a short
 * reload; after a long absence it is frozen at the last mirrored instant so
 * reopening the app the next day cannot inflate the show duration.
 */
export function getResumeElapsed(
  snapshot: PerformanceSessionSnapshot,
  now: number,
): { elapsedMs: number; running: boolean } {
  const elapsedBeforeMs = Math.max(0, snapshot.elapsedBeforeMs);
  const runStartedAtMs = snapshot.runStartedAtMs;

  if (
    snapshot.timerState === "running"
    && runStartedAtMs !== null
    && Number.isFinite(runStartedAtMs)
  ) {
    const gap = Math.max(0, now - snapshot.savedAtMs);
    if (gap <= MAX_RUNNING_RESUME_GAP_MS) {
      return {
        elapsedMs: Math.max(0, elapsedBeforeMs + Math.max(0, now - runStartedAtMs)),
        running: true,
      };
    }
    return {
      elapsedMs: Math.max(0, elapsedBeforeMs + Math.max(0, snapshot.savedAtMs - runStartedAtMs)),
      running: false,
    };
  }

  return { elapsedMs: elapsedBeforeMs, running: false };
}

/**
 * The mirrored record may be newer than the database copy (the mirror is
 * written before the save). Merge both open versions so no launch, break or
 * incident is lost, whichever side has more progress.
 */
export function mergeOpenRunRecords(
  primary: Performance,
  secondary: Performance | null | undefined,
): Performance {
  if (!secondary || secondary.id !== primary.id) return primary;
  const left = primary.runReport;
  const right = secondary.runReport;
  if (!left) return secondary;
  if (!right) return primary;

  const launches = new Map<string, CueLaunchEvent>();
  for (const launch of [...(left.cueLaunches ?? []), ...(right.cueLaunches ?? [])]) {
    if (!launches.has(launch.id)) launches.set(launch.id, launch);
  }
  const incidents = new Map<string, PerformanceQuickIncident>();
  for (const incident of [...(left.quickIncidents ?? []), ...(right.quickIncidents ?? [])]) {
    if (!incidents.has(incident.id)) incidents.set(incident.id, incident);
  }
  const trackRuns = new Map<string, TrackRun>();
  for (const run of [...(left.trackRuns ?? []), ...(right.trackRuns ?? [])]) {
    if (!trackRuns.has(run.trackId)) trackRuns.set(run.trackId, run);
  }

  const mergedReport: PerformanceRunReport = {
    ...left,
    ...right,
    // The opening instant is the run's identity: never replace it.
    startedAt: left.startedAt || right.startedAt,
    // If any copy closed the run, the merged record stays closed: an offline
    // close must not be reopened by syncing against an older open server copy.
    endedAt: right.endedAt ?? left.endedAt,
    durationMs: Math.max(left.durationMs ?? 0, right.durationMs ?? 0),
    launchedCueCount: Math.max(left.launchedCueCount ?? 0, right.launchedCueCount ?? 0),
    breaks: (left.breaks?.length ?? 0) >= (right.breaks?.length ?? 0)
      ? left.breaks
      : right.breaks,
    quickIncidents: [...incidents.values()].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)),
    ...(launches.size > 0 ? { cueLaunches: [...launches.values()] } : {}),
    ...(trackRuns.size > 0 ? { trackRuns: [...trackRuns.values()] } : {}),
    ...(left.timerStartedAt ?? right.timerStartedAt
      ? { timerStartedAt: left.timerStartedAt ?? right.timerStartedAt }
      : {}),
    ...((left.mode ?? right.mode) === "show" ? { mode: "show" as const } : {}),
  };

  return {
    ...primary,
    // The mirror keeps the most recent human-readable metadata of the run.
    title: secondary.title || primary.title,
    date: secondary.date || primary.date,
    time: secondary.time || primary.time,
    notes: secondary.notes?.length ? secondary.notes : primary.notes,
    total: Math.max(primary.total, secondary.total),
    runReport: mergedReport,
  };
}
