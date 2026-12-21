import { describe, expect, it } from "vitest";

import { mergeOpenRunRecords } from "@/lib/performance-session";
import type { Performance, PerformanceRunReport } from "@/lib/types";

function record(
  id: string,
  report: Partial<PerformanceRunReport> | undefined,
): Performance {
  return {
    id,
    productionId: "prod-1",
    title: "Función",
    date: "2026-12-11",
    time: "20:00",
    prepared: 0,
    total: 3,
    notes: [],
    ...(report
      ? {
          runReport: {
            startedAt: "2026-12-11T19:00:00.000Z",
            durationMs: 0,
            launchedCueCount: 0,
            breaks: [],
            quickIncidents: [],
            ...report,
          },
        }
      : {}),
  };
}

describe("mergeOpenRunRecords", () => {
  it("keeps the run open when neither copy closed it", () => {
    const merged = mergeOpenRunRecords(
      record("p1", { launchedCueCount: 1 }),
      record("p1", { launchedCueCount: 2 }),
    );
    expect(merged.runReport?.endedAt).toBeUndefined();
    expect(merged.runReport?.launchedCueCount).toBe(2);
  });

  it("keeps a local offline close when the server still has an open copy", () => {
    const merged = mergeOpenRunRecords(
      record("p1", { launchedCueCount: 1 }),
      record("p1", {
        launchedCueCount: 2,
        endedAt: "2026-12-11T20:00:00.000Z",
        durationMs: 60_000,
      }),
    );
    expect(merged.runReport?.endedAt).toBe("2026-12-11T20:00:00.000Z");
    expect(merged.runReport?.durationMs).toBe(60_000);
  });

  it("never reopens a run that the server already closed", () => {
    const merged = mergeOpenRunRecords(
      record("p1", {
        launchedCueCount: 3,
        endedAt: "2026-12-11T20:00:00.000Z",
        durationMs: 90_000,
      }),
      record("p1", { launchedCueCount: 2 }),
    );
    expect(merged.runReport?.endedAt).toBe("2026-12-11T20:00:00.000Z");
    expect(merged.runReport?.launchedCueCount).toBe(3);
  });

  it("ignores a snapshot from another record", () => {
    const primary = record("p1", { launchedCueCount: 1 });
    const merged = mergeOpenRunRecords(primary, record("p2", { launchedCueCount: 9 }));
    expect(merged).toBe(primary);
  });
});
