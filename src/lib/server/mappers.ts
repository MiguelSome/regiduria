import type {
  Cue,
  DanceTrack,
  Incident,
  Performance,
  Production,
  ScheduleTemplate,
  ScriptDocument,
  ScriptLabel,
} from "@/lib/types";

type Row = Record<string, unknown>;
const asStr = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const asOptStr = (v: unknown) => (typeof v === "string" ? v : undefined);
const asIso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v ?? ""));

export function mapProduction(row: Row): Production {
  return {
    id: asStr(row.id),
    title: asStr(row.title),
    subtitle: asStr(row.subtitle),
    venue: asStr(row.venue),
    status: row.status as Production["status"],
    syncStatus: row.syncStatus as Production["syncStatus"],
    lastUpdated: asIso(row.lastUpdated),
    summary: asStr(row.summary),
    departments: (row.departments ?? []) as Production["departments"],
    scenes: (row.scenes ?? []) as Production["scenes"],
    team: (row.team ?? undefined) as Production["team"],
    mode: (row.mode ?? undefined) as Production["mode"],
    templateOrigin: (row.templateOrigin ?? undefined) as Production["templateOrigin"],
  };
}

export function mapCue(row: Row): Cue {
  return {
    id: asStr(row.id),
    productionId: asStr(row.productionId),
    identifier: asStr(row.identifier),
    type: asStr(row.type) as Cue["type"],
    description: asStr(row.description),
    pie: asOptStr(row.pie),
    act: asStr(row.act),
    scene: asStr(row.scene),
    department: asStr(row.department) as Cue["department"],
    observations: asStr(row.observations),
    status: row.status as Cue["status"],
    executionState: row.executionState === "Preparacion" ? "Preparación" : "Función",
    order: typeof row.order === "number" ? row.order : undefined,
    scriptDocumentId: asOptStr(row.scriptDocumentId),
    scriptLabelId: asOptStr(row.scriptLabelId),
    includedTypes: (row.includedTypes ?? undefined) as Cue["includedTypes"],
    timing: (row.timing ?? undefined) as Cue["timing"],
  };
}

export function mapTrack(row: Row): DanceTrack {
  return {
    id: asStr(row.id),
    productionId: asStr(row.productionId),
    title: asStr(row.title),
    durationMs: typeof row.durationMs === "number" ? row.durationMs : undefined,
    order: typeof row.order === "number" ? row.order : 0,
    startAtMs: typeof row.startAtMs === "number" ? row.startAtMs : undefined,
    notes: asStr(row.notes),
  };
}

export function mapIncident(row: Row): Incident {
  return {
    id: asStr(row.id),
    productionId: asStr(row.productionId),
    title: asStr(row.title),
    description: asStr(row.description),
    date: asStr(row.date),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : asOptStr(row.createdAt),
    departments: (row.departments ?? undefined) as Incident["departments"],
    status: row.status as Incident["status"],
  };
}

export function mapPerformance(row: Row): Performance {
  return {
    id: asStr(row.id),
    productionId: asStr(row.productionId),
    title: asStr(row.title),
    date: asStr(row.date),
    time: asStr(row.time),
    prepared: typeof row.prepared === "number" ? row.prepared : 0,
    total: typeof row.total === "number" ? row.total : 0,
    notes: (row.notes ?? []) as string[],
    runReport: (row.runReport ?? undefined) as Performance["runReport"],
    reportFields: (row.reportFields ?? undefined) as Performance["reportFields"],
  };
}

export function mapScriptDocument(row: Row): ScriptDocument {
  // El PDF puede vivir en Blob (sin bytes en Postgres) o en la base de datos.
  const bytes = row.pdfData as Uint8Array | null;
  let pdfData: Blob;
  if (bytes) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    pdfData = new Blob([copy.buffer], { type: "application/pdf" });
  } else {
    pdfData = new Blob([], { type: "application/pdf" });
  }
  return {
    id: asStr(row.id),
    productionId: asStr(row.productionId),
    fileName: asStr(row.fileName),
    displayName: asOptStr(row.displayName),
    pdfData,
    updatedAt: asIso(row.updatedAt),
    storage: row.storageKey ? "blob" : "database",
    size: typeof row.size === "number" ? row.size : undefined,
  };
}

export function mapScriptLabel(row: Row): ScriptLabel {
  return {
    id: asStr(row.id),
    documentId: asStr(row.documentId),
    productionId: asStr(row.productionId),
    category: row.category as ScriptLabel["category"],
    title: asStr(row.title),
    pie: asOptStr(row.pie),
    page: typeof row.page === "number" ? row.page : 0,
    x: typeof row.x === "number" ? row.x : 0,
    y: typeof row.y === "number" ? row.y : 0,
    cueType: (row.cueType ?? undefined) as ScriptLabel["cueType"],
    includedTypes: (row.includedTypes ?? undefined) as ScriptLabel["includedTypes"],
    cueId: asOptStr(row.cueId),
    cueIdentifier: asOptStr(row.cueIdentifier),
    cueIdentifierOverride: asOptStr(row.cueIdentifierOverride),
  };
}

export function mapTemplate(row: Row): ScheduleTemplate {
  return {
    id: asStr(row.id),
    name: asStr(row.name),
    description: asStr(row.description),
    version: typeof row.version === "number" ? row.version : 1,
    createdAt: asIso(row.createdAt),
    updatedAt: asIso(row.updatedAt),
    sourceTemplateId: asOptStr(row.sourceTemplateId),
    tracks: (row.tracks ?? []) as ScheduleTemplate["tracks"],
    cues: (row.cues ?? []) as ScheduleTemplate["cues"],
  };
}

export function toDbExecutionState(state: Cue["executionState"]) {
  return state === "Preparación" ? "Preparacion" : "Funcion";
}
