import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";

import { getCurrentUser } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";
import {
  cueSchema,
  dancePreferencesSchema,
  danceTrackSchema,
  incidentSchema,
  moveScriptLabelSchema,
  performanceSchema,
  productionSchema,
  scheduleTemplateSchema,
  scriptLabelSchema,
} from "@/lib/schemas";
import { buildSchedule, materializeAtMs } from "@/lib/dance/schedule";
import { cueDepartmentByType } from "@/lib/cue-presentation";
import {
  getCueIdentifierNumber,
  getCueIdentifierSequenceType,
  getNextCueIdentifier,
} from "@/lib/cue-identifiers";
import {
  mapCue,
  mapIncident,
  mapPerformance,
  mapProduction,
  mapScriptLabel,
  mapTemplate,
  mapTrack,
  toDbExecutionState,
} from "@/lib/server/mappers";
import type { Cue, CueType, ScriptLabel } from "@/lib/types";

function compareLabels(first: ScriptLabel, second: ScriptLabel): number {
  return first.page - second.page || first.y - second.y || first.x - second.x;
}

function assignDocumentCueIdentifiers(
  labels: ScriptLabel[],
  existingCues: Cue[],
  documentId: string,
): Map<string, string> {
  const nextNumberByType = new Map<CueType, number>();
  for (const cue of existingCues) {
    if (cue.scriptDocumentId === documentId) continue;
    if (cue.type === "PREVENIR") continue;
    const number = getCueIdentifierNumber(cue.identifier, cue.type);
    if (number !== undefined) {
      nextNumberByType.set(cue.type, Math.max(nextNumberByType.get(cue.type) ?? 0, number));
    }
  }

  const cueLabels = labels.filter(
    (label) => label.category === "cue" && label.cueType && label.cueId,
  );
  const identifiers = new Map<string, string>();

  for (const label of cueLabels) {
    if (!label.cueType || !label.cueId) continue;
    const overrideIdentifier = label.cueIdentifierOverride?.trim();
    const identifierType = getCueIdentifierSequenceType(label.cueType);
    let identifier: string;
    if (overrideIdentifier) {
      identifier = overrideIdentifier;
      const overrideNumber = getCueIdentifierNumber(identifier, label.cueType);
      if (overrideNumber !== undefined && label.cueType !== "PREVENIR") {
        nextNumberByType.set(
          identifierType,
          Math.max(nextNumberByType.get(identifierType) ?? 0, overrideNumber),
        );
      }
    } else {
      const currentMaximum = nextNumberByType.get(identifierType) ?? 0;
      identifier = getNextCueIdentifier(label.cueType, currentMaximum);
      if (label.cueType !== "PREVENIR") {
        const nextNumber = getCueIdentifierNumber(identifier, label.cueType);
        if (nextNumber !== undefined) nextNumberByType.set(identifierType, nextNumber);
      }
    }
    identifiers.set(label.id, identifier);
  }

  return identifiers;
}

async function ownedProduction(userId: string, productionId: string) {
  return prisma.production.findFirst({ where: { id: productionId, ownerId: userId } });
}

async function updateDocumentCues(userId: string, documentId: string) {
  const document = await prisma.scriptDocument.findFirst({
    where: { id: documentId, production: { ownerId: userId } },
  });
  if (!document) return;
  const [labelsRows, cueRows] = await Promise.all([
    prisma.scriptLabel.findMany({ where: { documentId, production: { ownerId: userId } } }),
    prisma.cue.findMany({ where: { productionId: document.productionId, production: { ownerId: userId } } }),
  ]);
  const labels = labelsRows.map(mapScriptLabel).sort(compareLabels);
  const existingCues = cueRows.map(mapCue);
  const identifiers = assignDocumentCueIdentifiers(labels, existingCues, documentId);

  for (const label of labels) {
    if (label.category !== "cue" || !label.cueType || !label.cueId) continue;
    const identifier = identifiers.get(label.id);
    if (!identifier) continue;
    const previousLabels = labels.filter((candidate) => compareLabels(candidate, label) <= 0);
    const actLabels = previousLabels.filter((candidate) => candidate.category === "act");
    const sceneLabels = previousLabels.filter((candidate) => candidate.category === "scene");
    const act = actLabels[actLabels.length - 1]?.title ?? "Acto I";
    const scene = sceneLabels[sceneLabels.length - 1]?.title ?? "1";
    await prisma.cue.updateMany({
      where: { id: label.cueId, production: { ownerId: userId } },
      data: { identifier, act, scene },
    });
    await prisma.scriptLabel.updateMany({
      where: { id: label.id, production: { ownerId: userId } },
      data: { cueIdentifier: identifier },
    });
  }
}

async function handleAction(userId: string, action: string, args: unknown[]) {
  switch (action) {
    case "getProductions": {
      const rows = await prisma.production.findMany({ where: { ownerId: userId }, orderBy: { title: "asc" } });
      return rows.map(mapProduction);
    }
    case "getProduction": {
      const row = await prisma.production.findFirst({ where: { id: String(args[0]), ownerId: userId } });
      return row ? mapProduction(row) : undefined;
    }
    case "getCuesByProduction": {
      const rows = await prisma.cue.findMany({ where: { productionId: String(args[0]), production: { ownerId: userId } } });
      return rows.map(mapCue);
    }
    case "getCueById": {
      const row = await prisma.cue.findFirst({ where: { id: String(args[0]), production: { ownerId: userId } } });
      return row ? mapCue(row) : undefined;
    }
    case "getAllCues": {
      const rows = await prisma.cue.findMany({ where: { production: { ownerId: userId } }, orderBy: { identifier: "asc" } });
      return rows.map(mapCue);
    }
    case "saveProduction": {
      const validated = productionSchema.parse(args[0]);
      await prisma.production.upsert({
        where: { id: validated.id },
        create: {
          id: validated.id, ownerId: userId, title: validated.title, subtitle: validated.subtitle, venue: validated.venue,
          status: validated.status, syncStatus: validated.syncStatus, lastUpdated: new Date(validated.lastUpdated || Date.now()),
          summary: validated.summary, departments: validated.departments as unknown as Prisma.InputJsonValue, scenes: validated.scenes as unknown as Prisma.InputJsonValue,
          team: validated.team as unknown as Prisma.InputJsonValue, mode: validated.mode, templateOrigin: validated.templateOrigin as unknown as Prisma.InputJsonValue,
        },
        update: {
          title: validated.title, subtitle: validated.subtitle, venue: validated.venue, status: validated.status, syncStatus: validated.syncStatus,
          lastUpdated: new Date(validated.lastUpdated || Date.now()), summary: validated.summary, departments: validated.departments as unknown as Prisma.InputJsonValue,
          scenes: validated.scenes as unknown as Prisma.InputJsonValue, team: validated.team as unknown as Prisma.InputJsonValue, mode: validated.mode, templateOrigin: validated.templateOrigin as unknown as Prisma.InputJsonValue,
        },
      });
      return null;
    }
    case "createProductionWithPdf":
      throw new Error("Usa el endpoint de documentos para crear un proyecto con PDF.");
    case "createProductionWithoutPdf": {
      const validated = productionSchema.parse(args[0]);
      await prisma.production.create({
        data: {
          id: validated.id, ownerId: userId, title: validated.title, subtitle: validated.subtitle, venue: validated.venue,
          status: validated.status, syncStatus: validated.syncStatus, lastUpdated: new Date(validated.lastUpdated || Date.now()),
          summary: validated.summary, departments: validated.departments as unknown as Prisma.InputJsonValue, scenes: validated.scenes as unknown as Prisma.InputJsonValue,
          team: validated.team as unknown as Prisma.InputJsonValue, mode: validated.mode, templateOrigin: validated.templateOrigin as unknown as Prisma.InputJsonValue,
        },
      });
      return null;
    }
    case "deleteProduction":
      await prisma.production.deleteMany({ where: { id: String(args[0]), ownerId: userId } });
      return null;
    case "deleteAllProductions":
      await prisma.production.deleteMany({ where: { ownerId: userId } });
      return null;
    case "saveCue": {
      const validated = cueSchema.parse(args[0]);
      if (!(await ownedProduction(userId, validated.productionId))) throw new Error("Proyecto no encontrado.");
      const existing = await prisma.cue.findFirst({ where: { id: validated.id, production: { ownerId: userId } } });
      if (!existing?.scriptDocumentId) {
        await prisma.cue.upsert({
          where: { id: validated.id },
          create: {
            id: validated.id, productionId: validated.productionId, identifier: validated.identifier, type: validated.type,
            description: validated.description, pie: validated.pie ?? null, act: validated.act, scene: validated.scene,
            department: validated.department, observations: validated.observations, status: validated.status,
            executionState: toDbExecutionState(validated.executionState) as "Preparacion" | "Funcion", order: validated.order ?? null,
            scriptDocumentId: validated.scriptDocumentId ?? null, scriptLabelId: validated.scriptLabelId ?? null,
            includedTypes: (validated.includedTypes ?? null) as unknown as Prisma.InputJsonValue, timing: ((validated.timing ?? existing?.timing) ?? null) as unknown as Prisma.InputJsonValue,
          },
          update: {
            identifier: validated.identifier, type: validated.type, description: validated.description, pie: validated.pie ?? null,
            act: validated.act, scene: validated.scene, department: validated.department, observations: validated.observations,
            status: validated.status, executionState: toDbExecutionState(validated.executionState) as "Preparacion" | "Funcion", order: validated.order ?? null,
            includedTypes: (validated.includedTypes ?? null) as unknown as Prisma.InputJsonValue, timing: ((validated.timing ?? existing?.timing) ?? null) as unknown as Prisma.InputJsonValue,
          },
        });
        return null;
      }
      const timing = (validated.timing ?? (existing.timing as unknown as Prisma.InputJsonValue)) ?? null;
      await prisma.cue.update({
        where: { id: existing.id },
        data: {
          identifier: validated.identifier, description: validated.description, pie: validated.pie ?? null, observations: validated.observations,
          status: validated.status, executionState: toDbExecutionState(validated.executionState) as "Preparacion" | "Funcion", order: validated.order ?? null,
          includedTypes: (validated.includedTypes ?? null) as unknown as Prisma.InputJsonValue, timing: timing as unknown as Prisma.InputJsonValue,
        },
      });
      if (existing.scriptLabelId) {
        await prisma.scriptLabel.updateMany({
          where: { id: existing.scriptLabelId, production: { ownerId: userId } },
          data: {
            title: validated.description, pie: validated.pie?.trim() ?? "", includedTypes: (validated.includedTypes ?? null) as unknown as Prisma.InputJsonValue,
            ...(validated.identifier !== existing.identifier ? { cueIdentifierOverride: validated.identifier.trim() } : {}),
          },
        });
      }
      await updateDocumentCues(userId, existing.scriptDocumentId);
      return null;
    }
    case "deleteCue": {
      const cue = await prisma.cue.findFirst({ where: { id: String(args[0]), production: { ownerId: userId } } });
      if (!cue) return null;
      await prisma.cue.delete({ where: { id: cue.id } });
      if (cue.scriptLabelId) await prisma.scriptLabel.deleteMany({ where: { id: cue.scriptLabelId, production: { ownerId: userId } } });
      if (cue.scriptDocumentId) await updateDocumentCues(userId, cue.scriptDocumentId);
      return null;
    }
    case "getScriptLabels": {
      const rows = await prisma.scriptLabel.findMany({ where: { documentId: String(args[0]), production: { ownerId: userId } } });
      return rows.map(mapScriptLabel).sort(compareLabels);
    }
    case "saveScriptLabel": {
      const draft = scriptLabelSchema.parse(args[0]);
      const document = await prisma.scriptDocument.findFirst({ where: { id: draft.documentId, production: { ownerId: userId } } });
      if (!document || document.productionId !== draft.productionId) throw new Error("No se encontró el PDF asociado a esta etiqueta.");
      const id = crypto.randomUUID();
      const cueId = draft.category === "cue" && draft.cueType ? crypto.randomUUID() : undefined;
      await prisma.$transaction(async (tx) => {
        if (cueId && draft.cueType) {
          await tx.cue.create({
            data: {
              id: cueId, productionId: draft.productionId, identifier: "", type: draft.cueType, includedTypes: (draft.includedTypes ?? null) as unknown as Prisma.InputJsonValue,
              description: draft.title, pie: draft.pie ?? "", act: "Acto I", scene: "1", department: cueDepartmentByType[draft.cueType],
              observations: "", status: "Borrador", executionState: "Preparacion", scriptDocumentId: draft.documentId, scriptLabelId: id,
            },
          });
        }
        await tx.scriptLabel.create({
          data: {
            id, documentId: draft.documentId, productionId: draft.productionId, category: draft.category, title: draft.title, pie: draft.pie ?? null,
            page: draft.page, x: draft.x, y: draft.y, cueType: draft.cueType ?? null, includedTypes: (draft.includedTypes ?? null) as unknown as Prisma.InputJsonValue,
            cueId: cueId ?? null, cueIdentifier: null, cueIdentifierOverride: draft.cueIdentifierOverride ?? null,
          },
        });
      });
      await updateDocumentCues(userId, draft.documentId);
      const row = await prisma.scriptLabel.findFirst({ where: { id, production: { ownerId: userId } } });
      return row ? mapScriptLabel(row) : null;
    }
    case "deleteScriptLabel": {
      const label = await prisma.scriptLabel.findFirst({ where: { id: String(args[0]), production: { ownerId: userId } } });
      if (!label) return null;
      if (label.cueId) await prisma.cue.deleteMany({ where: { id: label.cueId, production: { ownerId: userId } } });
      await prisma.scriptLabel.delete({ where: { id: label.id } });
      await updateDocumentCues(userId, label.documentId);
      return null;
    }
    case "moveScriptLabel": {
      const draft = moveScriptLabelSchema.parse(args[0]);
      const label = await prisma.scriptLabel.findFirst({ where: { id: draft.id, production: { ownerId: userId } } });
      if (!label) throw new Error("No se encontró la etiqueta.");
      await prisma.scriptLabel.update({ where: { id: label.id }, data: { page: draft.page, x: draft.x, y: draft.y } });
      await updateDocumentCues(userId, label.documentId);
      const row = await prisma.scriptLabel.findFirst({ where: { id: label.id, production: { ownerId: userId } } });
      return row ? mapScriptLabel(row) : null;
    }
    case "getNextScriptCueIdentifier": {
      const [documentId, productionId, page, x, y, cueType] = args as [string, string, number, number, number, CueType];
      const document = await prisma.scriptDocument.findFirst({ where: { id: documentId, production: { ownerId: userId } } });
      if (!document || document.productionId !== productionId) throw new Error("No se encontró el PDF asociado a esta etiqueta.");
      const [labelsRows, cueRows] = await Promise.all([
        prisma.scriptLabel.findMany({ where: { documentId, production: { ownerId: userId } } }),
        prisma.cue.findMany({ where: { productionId, production: { ownerId: userId } } }),
      ]);
      const labels = labelsRows.map(mapScriptLabel);
      const existingCues = cueRows.map(mapCue);
      const pendingLabel: ScriptLabel = { id: crypto.randomUUID(), documentId, productionId, category: "cue", title: "", page, x, y, cueType, cueId: crypto.randomUUID() };
      const orderedLabels = [...labels, pendingLabel].sort(compareLabels);
      const identifiers = assignDocumentCueIdentifiers(orderedLabels, existingCues, documentId);
      const identifier = identifiers.get(pendingLabel.id);
      if (!identifier) throw new Error("No se pudo calcular el identificador del cue.");
      return identifier;
    }
    case "renameScriptDocument": {
      const [documentId, displayName] = args as [string, string];
      const normalizedName = String(displayName).trim();
      if (!normalizedName) throw new Error("El nombre del libreto no puede estar vacío.");
      const document = await prisma.scriptDocument.findFirst({ where: { id: documentId, production: { ownerId: userId } } });
      if (!document) throw new Error("No se encontró el PDF que quieres renombrar.");
      const updated = await prisma.scriptDocument.update({ where: { id: document.id }, data: { displayName: normalizedName } });
      return { id: updated.id, productionId: updated.productionId, fileName: updated.fileName, displayName: updated.displayName ?? undefined, updatedAt: updated.updatedAt.toISOString() };
    }
    case "deleteScriptDocument":
      await prisma.scriptDocument.deleteMany({ where: { productionId: String(args[0]), production: { ownerId: userId } } });
      return null;
    case "getIncidents":
      return (await prisma.incident.findMany({ where: { production: { ownerId: userId } }, orderBy: { date: "desc" } })).map(mapIncident);
    case "saveIncident": {
      const validated = incidentSchema.parse(args[0]);
      if (!(await ownedProduction(userId, validated.productionId))) throw new Error("Proyecto no encontrado.");
      await prisma.incident.upsert({
        where: { id: validated.id },
        create: {
          id: validated.id, productionId: validated.productionId, title: validated.title, description: validated.description, date: validated.date,
          createdAt: validated.createdAt ? new Date(validated.createdAt) : undefined, departments: (validated.departments ?? null) as unknown as Prisma.InputJsonValue, status: validated.status,
        },
        update: { title: validated.title, description: validated.description, date: validated.date, departments: (validated.departments ?? null) as unknown as Prisma.InputJsonValue, status: validated.status },
      });
      return null;
    }
    case "getPerformances":
      return (await prisma.performance.findMany({ where: { production: { ownerId: userId } }, orderBy: { date: "asc" } })).map(mapPerformance);
    case "savePerformance": {
      const validated = performanceSchema.parse(args[0]);
      if (!(await ownedProduction(userId, validated.productionId))) throw new Error("Proyecto no encontrado.");
      await prisma.performance.upsert({
        where: { id: validated.id },
        create: {
          id: validated.id, productionId: validated.productionId, title: validated.title, date: validated.date, time: validated.time,
          prepared: validated.prepared, total: validated.total, notes: validated.notes as unknown as Prisma.InputJsonValue, runReport: (validated.runReport ?? null) as unknown as Prisma.InputJsonValue, reportFields: (validated.reportFields ?? null) as unknown as Prisma.InputJsonValue,
        },
        update: {
          title: validated.title, date: validated.date, time: validated.time, prepared: validated.prepared, total: validated.total,
          notes: validated.notes as unknown as Prisma.InputJsonValue, runReport: (validated.runReport ?? null) as unknown as Prisma.InputJsonValue, reportFields: (validated.reportFields ?? null) as unknown as Prisma.InputJsonValue,
        },
      });
      return null;
    }
    case "deletePerformance":
      await prisma.performance.deleteMany({ where: { id: String(args[0]), production: { ownerId: userId } } });
      return null;
    case "getDanceTracks":
      return (await prisma.danceTrack.findMany({ where: { productionId: String(args[0]), production: { ownerId: userId } } })).map(mapTrack);
    case "getDanceTrack": {
      const row = await prisma.danceTrack.findFirst({ where: { id: String(args[0]), production: { ownerId: userId } } });
      return row ? mapTrack(row) : undefined;
    }
    case "saveDanceTrack": {
      const validated = danceTrackSchema.parse(args[0]);
      if (!(await ownedProduction(userId, validated.productionId))) throw new Error("Proyecto no encontrado.");
      await prisma.danceTrack.upsert({ where: { id: validated.id }, create: { ...validated, notes: validated.notes ?? "" }, update: { ...validated, notes: validated.notes ?? "" } });
      return null;
    }
    case "deleteDanceTrack": {
      const id = args[0] as string;
      return prisma.$transaction(async (tx) => {
        const track = await tx.danceTrack.findFirst({ where: { id, production: { ownerId: userId } } });
        if (!track) return 0;
        const [tracks, cues] = await Promise.all([
          tx.danceTrack.findMany({ where: { productionId: track.productionId, production: { ownerId: userId } } }),
          tx.cue.findMany({ where: { productionId: track.productionId, production: { ownerId: userId } } }),
        ]);
        const now = Date.now();
        const schedule = buildSchedule({ tracks: tracks.map(mapTrack), cues: cues.map(mapCue), now });
        let unlinkedCueCount = 0;
        for (const cueRow of cues) {
          const cue = mapCue(cueRow);
          const wasLinked = cue.timing?.trackId === id;
          const wasStarted = cue.timing?.startsTrackId === id;
          if (!wasLinked && !wasStarted) continue;
          const nextTiming = wasLinked
            ? materializeAtMs(cue, schedule, now).timing
            : (() => { const timing = { ...cue.timing }; delete timing.startsTrackId; return Object.keys(timing).length > 0 ? timing : undefined; })();
          await tx.cue.update({ where: { id: cue.id }, data: { timing: (nextTiming ?? null) as unknown as Prisma.InputJsonValue } });
          unlinkedCueCount += 1;
        }
        await tx.danceTrack.delete({ where: { id } });
        return unlinkedCueCount;
      });
    }
    case "getScheduleTemplates":
      return (await prisma.scheduleTemplate.findMany({ where: { ownerId: userId }, orderBy: { name: "asc" } })).map(mapTemplate);
    case "getScheduleTemplate": {
      const row = await prisma.scheduleTemplate.findFirst({ where: { id: String(args[0]), ownerId: userId } });
      return row ? mapTemplate(row) : undefined;
    }
    case "saveScheduleTemplate": {
      const validated = scheduleTemplateSchema.parse(args[0]);
      const id = validated.id ?? (typeof args[0] === "object" && args[0] && "id" in args[0] ? String((args[0] as {id?:unknown}).id) : undefined);
      if (!id) throw new Error("La plantilla necesita un identificador.");
      await prisma.scheduleTemplate.upsert({
        where: { id },
        create: {
          id, ownerId: userId, name: validated.name, description: validated.description ?? "", version: validated.version ?? 1,
          createdAt: validated.createdAt ? new Date(validated.createdAt) : undefined, updatedAt: validated.updatedAt ? new Date(validated.updatedAt) : undefined,
          sourceTemplateId: validated.sourceTemplateId ?? null, tracks: validated.tracks as unknown as Prisma.InputJsonValue, cues: validated.cues as unknown as Prisma.InputJsonValue,
        },
        update: {
          name: validated.name, description: validated.description ?? "", version: validated.version ?? 1,
          updatedAt: validated.updatedAt ? new Date(validated.updatedAt) : new Date(), sourceTemplateId: validated.sourceTemplateId ?? null,
          tracks: validated.tracks as unknown as Prisma.InputJsonValue, cues: validated.cues as unknown as Prisma.InputJsonValue,
        },
      });
      return null;
    }
    case "deleteScheduleTemplate":
      await prisma.scheduleTemplate.deleteMany({ where: { id: String(args[0]), ownerId: userId } });
      return null;
    case "getDancePreferences": {
      const row = await prisma.dancePreferences.findUnique({ where: { userId } });
      if (!row) return undefined;
      return { id: "dance", countdownBands: row.countdownBands as unknown as Prisma.InputJsonValue, fontScale: row.fontScale, highContrast: row.highContrast, soundFeedback: row.soundFeedback, defaultAlertBeforeMs: row.defaultAlertBeforeMs, updatedAt: row.updatedAt.toISOString() };
    }
    case "saveDancePreferences": {
      const validated = dancePreferencesSchema.parse(args[0]);
      await prisma.dancePreferences.upsert({
        where: { userId },
        create: { id: "dance", userId, countdownBands: validated.countdownBands as unknown as Prisma.InputJsonValue, fontScale: validated.fontScale, highContrast: validated.highContrast, soundFeedback: validated.soundFeedback, defaultAlertBeforeMs: validated.defaultAlertBeforeMs },
        update: { countdownBands: validated.countdownBands as unknown as Prisma.InputJsonValue, fontScale: validated.fontScale, highContrast: validated.highContrast, soundFeedback: validated.soundFeedback, defaultAlertBeforeMs: validated.defaultAlertBeforeMs },
      });
      return null;
    }
    case "deleteDancePreferences":
      await prisma.dancePreferences.deleteMany({ where: { userId } });
      return null;
    default:
      throw new Error(`Acción no soportada: ${action}`);
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  let body: { action?: string; args?: unknown[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const action = body.action;
  const args = Array.isArray(body.args) ? body.args : [];
  if (!action) return NextResponse.json({ error: "Falta action." }, { status: 400 });

  try {
    const result = await handleAction(user.id, action, args);
    return NextResponse.json({ result });
  } catch (error) {
    console.error("[api/db]", action, error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Error interno." }, { status: 400 });
  }
}
