import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";

import { getCurrentUser } from "@/lib/auth/auth";
import {
  AccessError,
  accessibleProductionsWhere,
  canCreateCue,
  canEditCue,
  canEditProductionData,
  canLaunchCues,
  describeProductionAccess,
  isDepartmentName,
  requireOwner,
  requireProductionRole,
} from "@/lib/auth/access";
import type { ProductionRole } from "@/lib/auth/access";
import { prisma } from "@/lib/prisma";
import {
  cueSchema,
  cueNoteSchema,
  dancePreferencesSchema,
  danceTrackSchema,
  incidentSchema,
  invitationIdSchema,
  inviteProductionMemberSchema,
  moveScriptLabelSchema,
  performanceSchema,
  productionSchema,
  removeProductionMemberSchema,
  scheduleTemplateSchema,
  scriptLabelSchema,
  updateProductionMemberSchema,
} from "@/lib/schemas";
import { buildSchedule, materializeAtMs } from "@/lib/dance/schedule";
import { deletePdfBlob } from "@/lib/pdf-storage";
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
import { buildInvitationUrl, createInvitationToken, getAppOrigin, getInvitationExpiry, hashInvitationToken } from "@/lib/invitations";
import { sendEmail } from "@/lib/email";
import type { Cue, CueType, Production, ScriptLabel } from "@/lib/types";

function compareLabels(first: ScriptLabel, second: ScriptLabel): number {
  return first.page - second.page || first.y - second.y || first.x - second.x;
}

function roleFromRow(
  row: { ownerId: string; members: { department: string; canEdit: boolean }[] },
  userId: string,
): ProductionRole | null {
  if (row.ownerId === userId) return { kind: "owner" };
  const member = row.members[0];
  if (!member || !isDepartmentName(member.department)) return null;
  return { kind: "department", department: member.department, canEdit: member.canEdit };
}

function withAccess(production: Production, role: ProductionRole | null): Production {
  return { ...production, access: describeProductionAccess(role) };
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

async function updateDocumentCues(userId: string, documentId: string, role: ProductionRole) {
  if (!canEditProductionData(role)) return;

  const document = await prisma.scriptDocument.findFirst({
    where: { id: documentId, production: accessibleProductionsWhere(userId) },
  });
  if (!document) return;
  const [labelsRows, cueRows] = await Promise.all([
    prisma.scriptLabel.findMany({ where: { documentId, production: accessibleProductionsWhere(userId) } }),
    prisma.cue.findMany({ where: { productionId: document.productionId, production: accessibleProductionsWhere(userId) } }),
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
      where: { id: label.cueId, production: accessibleProductionsWhere(userId) },
      data: { identifier, act, scene },
    });
    await prisma.scriptLabel.updateMany({
      where: { id: label.id, production: accessibleProductionsWhere(userId) },
      data: { cueIdentifier: identifier },
    });
  }
}

async function getAccessibleProduction(userId: string, productionId: string) {
  return prisma.production.findFirst({
    where: { id: productionId, ...accessibleProductionsWhere(userId) },
    include: { members: { where: { userId }, select: { department: true, canEdit: true } } },
  });
}

async function sendInvitationEmail(input: {
  request: Request;
  token: string;
  email: string;
  username: string;
  productionTitle: string;
  department: string;
  canEdit: boolean;
}) {
  const invitationUrl = buildInvitationUrl(getAppOrigin(input.request), input.token);
  const mail = await sendEmail({
    to: input.email,
    subject: `Acceso a «${input.productionTitle}» en Regiduría`,
    text: [
      `Hola ${input.username}:`,
      "",
      `El regidor te ha dado acceso a «${input.productionTitle}» como ${input.department}.`,
      input.canEdit
        ? "Podrás editar los cues de tu departamento."
        : "Tendrás acceso de solo lectura.",
      "",
      `Entra aquí para aceptar el acceso: ${invitationUrl}`,
      "",
      "Si no esperabas este correo, puedes ignorarlo.",
    ].join("\n"),
  });
  return { mail, invitationUrl };
}

async function handleAction(userId: string, action: string, args: unknown[], request: Request) {
  switch (action) {
    case "getProductions": {
      const rows = await prisma.production.findMany({
        where: accessibleProductionsWhere(userId),
        orderBy: { title: "asc" },
        include: { members: { where: { userId }, select: { department: true, canEdit: true } } },
      });
      return rows.map((row) => withAccess(mapProduction(row), roleFromRow(row, userId)));
    }
    case "getProduction": {
      const row = await getAccessibleProduction(userId, String(args[0]));
      if (!row) return undefined;
      return withAccess(mapProduction(row), roleFromRow(row, userId));
    }
    case "getCuesByProduction": {
      const rows = await prisma.cue.findMany({
        where: { productionId: String(args[0]), production: accessibleProductionsWhere(userId) },
      });
      return rows.map(mapCue);
    }
    case "getCueById": {
      const row = await prisma.cue.findFirst({
        where: { id: String(args[0]), production: accessibleProductionsWhere(userId) },
      });
      return row ? mapCue(row) : undefined;
    }
    case "getAllCues": {
      const rows = await prisma.cue.findMany({
        where: { production: accessibleProductionsWhere(userId) },
        orderBy: { identifier: "asc" },
      });
      return rows.map(mapCue);
    }
    case "getProductionMembers": {
      const productionId = String(args[0]);
      await requireOwner(userId, productionId);
      const rows = await prisma.productionMember.findMany({
        where: { productionId },
        include: { user: { select: { id: true, email: true, username: true } } },
        orderBy: { createdAt: "asc" },
      });
      return rows.map((member) => ({
        id: member.id,
        userId: member.userId,
        username: member.user.username,
        email: member.user.email,
        department: member.department,
        canEdit: member.canEdit,
        createdAt: member.createdAt.toISOString(),
      }));
    }
    case "inviteProductionMember": {
      const input = inviteProductionMemberSchema.parse(args[0]);
      const production = await prisma.production.findFirst({
        where: { id: input.productionId, ownerId: userId },
        select: { id: true, title: true, ownerId: true },
      });
      if (!production) {
        throw new AccessError("Solo el regidor de la obra puede invitar a otros usuarios.");
      }

      const target = await prisma.user.findFirst({
        where: { email: input.email },
        select: { id: true, email: true, username: true },
      });
      if (!target) {
        throw new Error(
          `No existe ninguna cuenta con el email ${input.email}. Créala primero desde terminal con user:create.`,
        );
      }
      if (target.id === production.ownerId) {
        throw new Error("Ese usuario ya es el regidor de la obra.");
      }

      const member = await prisma.productionMember.upsert({
        where: { productionId_userId: { productionId: production.id, userId: target.id } },
        create: {
          productionId: production.id,
          userId: target.id,
          department: input.department,
          canEdit: input.canEdit,
        },
        update: { department: input.department, canEdit: input.canEdit },
      });

      const token = createInvitationToken();
      const invitation = await prisma.invitation.create({
        data: {
          productionId: production.id,
          email: target.email,
          department: input.department,
          canEdit: input.canEdit,
          tokenHash: hashInvitationToken(token),
          expiresAt: getInvitationExpiry(),
        },
      });

      const { mail, invitationUrl } = await sendInvitationEmail({
        request,
        token,
        email: target.email,
        username: target.username,
        productionTitle: production.title,
        department: input.department,
        canEdit: input.canEdit,
      });

      return {
        member: {
          id: member.id,
          userId: target.id,
          username: target.username,
          email: target.email,
          department: member.department,
          canEdit: member.canEdit,
          createdAt: member.createdAt.toISOString(),
        },
        invitation: {
          id: invitation.id,
          email: invitation.email,
          expiresAt: invitation.expiresAt.toISOString(),
        },
        emailSent: mail.ok,
        emailSkipped: mail.skipped === true,
        invitationUrl: mail.ok ? undefined : invitationUrl,
      };
    }
    case "updateProductionMember": {
      const input = updateProductionMemberSchema.parse(args[0]);
      await requireOwner(userId, input.productionId);
      const member = await prisma.productionMember.findFirst({
        where: { id: input.memberId, productionId: input.productionId },
      });
      if (!member) throw new Error("No se encontró ese miembro en la obra.");
      const updated = await prisma.productionMember.update({
        where: { id: member.id },
        data: {
          ...(input.department ? { department: input.department } : {}),
          ...(input.canEdit !== undefined ? { canEdit: input.canEdit } : {}),
        },
      });
      return { id: updated.id, department: updated.department, canEdit: updated.canEdit };
    }
    case "removeProductionMember": {
      const input = removeProductionMemberSchema.parse(args[0]);
      await requireOwner(userId, input.productionId);
      const member = await prisma.productionMember.findFirst({
        where: { id: input.memberId, productionId: input.productionId },
        include: { user: { select: { email: true } } },
      });
      await prisma.$transaction([
        prisma.productionMember.deleteMany({
          where: { id: input.memberId, productionId: input.productionId },
        }),
        // Quitar el acceso invalida también cualquier invitación pendiente de
        // ese email, para que no pueda recuperarlo con un enlace antiguo.
        ...(member
          ? [prisma.invitation.deleteMany({
              where: {
                productionId: input.productionId,
                email: member.user.email,
                acceptedAt: null,
              },
            })]
          : []),
      ]);
      return null;
    }
    case "getInvitations": {
      const productionId = String(args[0]);
      await requireOwner(userId, productionId);
      const rows = await prisma.invitation.findMany({
        where: { productionId },
        orderBy: { createdAt: "desc" },
      });
      return rows.map((row) => ({
        id: row.id,
        email: row.email,
        department: row.department,
        canEdit: row.canEdit,
        expiresAt: row.expiresAt.toISOString(),
        acceptedAt: row.acceptedAt?.toISOString(),
        createdAt: row.createdAt.toISOString(),
      }));
    }
    case "revokeInvitation": {
      const input = invitationIdSchema.parse(args[0]);
      await requireOwner(userId, input.productionId);
      const invitation = await prisma.invitation.findFirst({
        where: { id: input.invitationId, productionId: input.productionId },
      });
      if (!invitation) return null;
      await prisma.$transaction([
        prisma.invitation.delete({ where: { id: invitation.id } }),
        // La pertenencia se crea al invitar; si aún no se aceptó, revocar el
        // enlace también retira el acceso concedido.
        ...(invitation.acceptedAt
          ? []
          : [prisma.productionMember.deleteMany({
              where: {
                productionId: input.productionId,
                user: { email: invitation.email },
              },
            })]),
      ]);
      return null;
    }
    case "resendInvitation": {
      const input = invitationIdSchema.parse(args[0]);
      const production = await prisma.production.findFirst({
        where: { id: input.productionId, ownerId: userId },
        select: { id: true, title: true },
      });
      if (!production) {
        throw new AccessError("Solo el regidor de la obra puede reenviar invitaciones.");
      }
      const invitation = await prisma.invitation.findFirst({
        where: { id: input.invitationId, productionId: production.id },
      });
      if (!invitation) throw new Error("No se encontró esa invitación.");
      if (invitation.acceptedAt) throw new Error("Esa invitación ya fue aceptada.");

      const target = await prisma.user.findFirst({
        where: { email: invitation.email },
        select: { email: true, username: true },
      });
      if (!target) {
        throw new Error(
          `No existe ninguna cuenta con el email ${invitation.email}. Créala primero desde terminal con user:create.`,
        );
      }

      const token = createInvitationToken();
      const updated = await prisma.invitation.update({
        where: { id: invitation.id },
        data: { tokenHash: hashInvitationToken(token), expiresAt: getInvitationExpiry() },
      });
      const { mail, invitationUrl } = await sendInvitationEmail({
        request,
        token,
        email: target.email,
        username: target.username,
        productionTitle: production.title,
        department: invitation.department,
        canEdit: invitation.canEdit,
      });

      return {
        invitation: {
          id: updated.id,
          email: updated.email,
          expiresAt: updated.expiresAt.toISOString(),
        },
        emailSent: mail.ok,
        emailSkipped: mail.skipped === true,
        invitationUrl: mail.ok ? undefined : invitationUrl,
      };
    }
    case "saveProduction": {
      const validated = productionSchema.parse(args[0]);
      const expectedLastUpdated = typeof args[1] === "string" ? args[1] : null;
      const existing = await prisma.production.findUnique({
        where: { id: validated.id },
        select: { ownerId: true, lastUpdated: true },
      });
      if (existing && existing.ownerId !== userId) {
        throw new AccessError("Solo el regidor puede editar los datos de esta obra.");
      }
      if (
        existing
        && expectedLastUpdated
        && existing.lastUpdated.toISOString() !== expectedLastUpdated
      ) {
        throw new Error(
          "Esta obra se ha modificado desde otro dispositivo. Recarga el proyecto antes de seguir editando.",
        );
      }

      if (existing) {
        await prisma.production.update({
          where: { id: validated.id },
          data: {
            title: validated.title, subtitle: validated.subtitle, venue: validated.venue, status: validated.status,
            syncStatus: validated.syncStatus, lastUpdated: new Date(validated.lastUpdated || Date.now()),
            summary: validated.summary, departments: validated.departments as unknown as Prisma.InputJsonValue,
            scenes: validated.scenes as unknown as Prisma.InputJsonValue, team: validated.team as unknown as Prisma.InputJsonValue,
            mode: validated.mode, templateOrigin: validated.templateOrigin as unknown as Prisma.InputJsonValue,
          },
        });
      } else {
        await prisma.production.create({
          data: {
            id: validated.id, ownerId: userId, title: validated.title, subtitle: validated.subtitle, venue: validated.venue,
            status: validated.status, syncStatus: validated.syncStatus, lastUpdated: new Date(validated.lastUpdated || Date.now()),
            summary: validated.summary, departments: validated.departments as unknown as Prisma.InputJsonValue,
            scenes: validated.scenes as unknown as Prisma.InputJsonValue, team: validated.team as unknown as Prisma.InputJsonValue,
            mode: validated.mode, templateOrigin: validated.templateOrigin as unknown as Prisma.InputJsonValue,
          },
        });
      }
      return null;
    }
    case "createProductionWithPdf":
      throw new Error("Usa el endpoint de documentos para crear un proyecto con PDF.");
    case "createProductionWithoutPdf": {
      const validated = productionSchema.parse(args[0]);
      const duplicate = await prisma.production.findUnique({ where: { id: validated.id }, select: { id: true } });
      if (duplicate) throw new Error("Ya existe un proyecto con ese identificador.");
      await prisma.production.create({
        data: {
          id: validated.id, ownerId: userId, title: validated.title, subtitle: validated.subtitle, venue: validated.venue,
          status: validated.status, syncStatus: validated.syncStatus, lastUpdated: new Date(validated.lastUpdated || Date.now()),
          summary: validated.summary, departments: validated.departments as unknown as Prisma.InputJsonValue,
          scenes: validated.scenes as unknown as Prisma.InputJsonValue, team: validated.team as unknown as Prisma.InputJsonValue,
          mode: validated.mode, templateOrigin: validated.templateOrigin as unknown as Prisma.InputJsonValue,
        },
      });
      return null;
    }
    case "deleteProduction": {
      const productionId = String(args[0]);
      await requireOwner(userId, productionId);
      const documents = await prisma.scriptDocument.findMany({
        where: { productionId },
        select: { storageKey: true },
      });
      await prisma.production.delete({ where: { id: productionId } });
      await Promise.all(
        documents
          .map((document) => document.storageKey)
          .filter((storageKey): storageKey is string => Boolean(storageKey))
          .map((storageKey) => deletePdfBlob(storageKey)),
      );
      return null;
    }
    case "deleteAllProductions": {
      const documents = await prisma.scriptDocument.findMany({
        where: { production: { ownerId: userId } },
        select: { storageKey: true },
      });
      await prisma.production.deleteMany({ where: { ownerId: userId } });
      await Promise.all(
        documents
          .map((document) => document.storageKey)
          .filter((storageKey): storageKey is string => Boolean(storageKey))
          .map((storageKey) => deletePdfBlob(storageKey)),
      );
      return null;
    }
    case "saveCue": {
      const validated = cueSchema.parse(args[0]);
      const role = await requireProductionRole(userId, validated.productionId);
      const existing = await prisma.cue.findUnique({ where: { id: validated.id } });

      if (!existing) {
        if (!canCreateCue(role, validated.department)) {
          throw new AccessError("Solo puedes crear cues de tu departamento.");
        }
        await prisma.cue.create({
          data: {
            id: validated.id, productionId: validated.productionId, identifier: validated.identifier, type: validated.type,
            description: validated.description, pie: validated.pie ?? null, act: validated.act, scene: validated.scene,
            department: validated.department, observations: validated.observations, status: validated.status,
            executionState: toDbExecutionState(validated.executionState) as "Preparacion" | "Funcion",
            order: validated.order ?? null, scriptDocumentId: validated.scriptDocumentId ?? null,
            scriptLabelId: validated.scriptLabelId ?? null,
            includedTypes: (validated.includedTypes ?? null) as unknown as Prisma.InputJsonValue,
            timing: (validated.timing ?? null) as unknown as Prisma.InputJsonValue,
          },
        });
        return null;
      }

      if (existing.productionId !== validated.productionId) {
        throw new AccessError("No puedes mover un cue a otra producción.");
      }
      const existingCue = mapCue(existing);
      if (!canEditCue(role, existingCue)) {
        throw new AccessError("Solo puedes editar los cues de tu departamento.");
      }
      if (
        validated.department !== existingCue.department &&
        !canCreateCue(role, validated.department)
      ) {
        throw new AccessError("No puedes cambiar el cue a un departamento ajeno.");
      }

      if (!existing.scriptDocumentId) {
        await prisma.cue.update({
          where: { id: existing.id },
          data: {
            identifier: validated.identifier, type: validated.type, description: validated.description, pie: validated.pie ?? null,
            act: validated.act, scene: validated.scene, department: validated.department, observations: validated.observations,
            status: validated.status, executionState: toDbExecutionState(validated.executionState) as "Preparacion" | "Funcion",
            order: validated.order ?? null,
            includedTypes: (validated.includedTypes ?? null) as unknown as Prisma.InputJsonValue,
            timing: ((validated.timing ?? existing.timing) ?? null) as unknown as Prisma.InputJsonValue,
          },
        });
        return null;
      }

      const timing = (validated.timing ?? (existing.timing as unknown as Prisma.InputJsonValue)) ?? null;
      await prisma.cue.update({
        where: { id: existing.id },
        data: {
          identifier: validated.identifier, description: validated.description, pie: validated.pie ?? null, observations: validated.observations,
          status: validated.status, executionState: toDbExecutionState(validated.executionState) as "Preparacion" | "Funcion",
          order: validated.order ?? null,
          includedTypes: (validated.includedTypes ?? null) as unknown as Prisma.InputJsonValue,
          timing: timing as unknown as Prisma.InputJsonValue,
        },
      });
      if (existing.scriptLabelId) {
        await prisma.scriptLabel.updateMany({
          where: { id: existing.scriptLabelId, production: accessibleProductionsWhere(userId) },
          data: {
            title: validated.description, pie: validated.pie?.trim() ?? "",
            includedTypes: (validated.includedTypes ?? null) as unknown as Prisma.InputJsonValue,
            ...(validated.identifier !== existing.identifier ? { cueIdentifierOverride: validated.identifier.trim() } : {}),
          },
        });
      }
      await updateDocumentCues(userId, existing.scriptDocumentId, role);
      return null;
    }
    case "saveCueNote": {
      const input = cueNoteSchema.parse(args[0]);
      const cue = await prisma.cue.findFirst({
        where: { id: input.id, production: accessibleProductionsWhere(userId) },
        select: { id: true, productionId: true },
      });
      if (!cue) return null;
      const role = await requireProductionRole(userId, cue.productionId);
      if (!canLaunchCues(role)) throw new AccessError("No tienes acceso a esta obra.");
      // Durante la función cualquier miembro puede anotar un cue, pero solo
      // se actualizan las observaciones: no se tocan tipo, tiempos ni orden.
      await prisma.cue.update({
        where: { id: cue.id },
        data: { observations: input.observations },
      });
      return null;
    }
    case "deleteCue": {
      const cue = await prisma.cue.findFirst({
        where: { id: String(args[0]), production: accessibleProductionsWhere(userId) },
      });
      if (!cue) return null;
      const role = await requireProductionRole(userId, cue.productionId);
      if (!canEditCue(role, mapCue(cue))) {
        throw new AccessError("Solo puedes borrar los cues de tu departamento.");
      }
      await prisma.cue.delete({ where: { id: cue.id } });
      if (cue.scriptLabelId) {
        await prisma.scriptLabel.deleteMany({ where: { id: cue.scriptLabelId, production: accessibleProductionsWhere(userId) } });
      }
      if (cue.scriptDocumentId) await updateDocumentCues(userId, cue.scriptDocumentId, role);
      return null;
    }
    case "getScriptLabels": {
      const rows = await prisma.scriptLabel.findMany({
        where: { documentId: String(args[0]), production: accessibleProductionsWhere(userId) },
      });
      return rows.map(mapScriptLabel).sort(compareLabels);
    }
    case "saveScriptLabel": {
      const draft = scriptLabelSchema.parse(args[0]);
      const role = await requireProductionRole(userId, draft.productionId);
      if (!canEditProductionData(role)) {
        throw new AccessError("Solo el regidor puede editar el libreto.");
      }
      const document = await prisma.scriptDocument.findFirst({
        where: { id: draft.documentId, production: accessibleProductionsWhere(userId) },
      });
      if (!document || document.productionId !== draft.productionId) throw new Error("No se encontró el PDF asociado a esta etiqueta.");
      const id = crypto.randomUUID();
      const cueId = draft.category === "cue" && draft.cueType ? crypto.randomUUID() : undefined;
      await prisma.$transaction(async (tx) => {
        if (cueId && draft.cueType) {
          await tx.cue.create({
            data: {
              id: cueId, productionId: draft.productionId, identifier: "", type: draft.cueType,
              includedTypes: (draft.includedTypes ?? null) as unknown as Prisma.InputJsonValue,
              description: draft.title, pie: draft.pie ?? "", act: "Acto I", scene: "1",
              department: cueDepartmentByType[draft.cueType], observations: "", status: "Borrador",
              executionState: "Preparacion", scriptDocumentId: draft.documentId, scriptLabelId: id,
            },
          });
        }
        await tx.scriptLabel.create({
          data: {
            id, documentId: draft.documentId, productionId: draft.productionId, category: draft.category,
            title: draft.title, pie: draft.pie ?? null, page: draft.page, x: draft.x, y: draft.y,
            cueType: draft.cueType ?? null, includedTypes: (draft.includedTypes ?? null) as unknown as Prisma.InputJsonValue,
            cueId: cueId ?? null, cueIdentifier: null, cueIdentifierOverride: draft.cueIdentifierOverride ?? null,
          },
        });
      });
      await updateDocumentCues(userId, draft.documentId, role);
      const row = await prisma.scriptLabel.findFirst({ where: { id, production: accessibleProductionsWhere(userId) } });
      return row ? mapScriptLabel(row) : null;
    }
    case "deleteScriptLabel": {
      const label = await prisma.scriptLabel.findFirst({
        where: { id: String(args[0]), production: accessibleProductionsWhere(userId) },
      });
      if (!label) return null;
      const role = await requireProductionRole(userId, label.productionId);
      if (!canEditProductionData(role)) {
        throw new AccessError("Solo el regidor puede editar el libreto.");
      }
      if (label.cueId) await prisma.cue.deleteMany({ where: { id: label.cueId, production: accessibleProductionsWhere(userId) } });
      await prisma.scriptLabel.delete({ where: { id: label.id } });
      await updateDocumentCues(userId, label.documentId, role);
      return null;
    }
    case "moveScriptLabel": {
      const draft = moveScriptLabelSchema.parse(args[0]);
      const label = await prisma.scriptLabel.findFirst({
        where: { id: draft.id, production: accessibleProductionsWhere(userId) },
      });
      if (!label) throw new Error("No se encontró la etiqueta.");
      const role = await requireProductionRole(userId, label.productionId);
      if (!canEditProductionData(role)) {
        throw new AccessError("Solo el regidor puede editar el libreto.");
      }
      await prisma.scriptLabel.update({ where: { id: label.id }, data: { page: draft.page, x: draft.x, y: draft.y } });
      await updateDocumentCues(userId, label.documentId, role);
      const row = await prisma.scriptLabel.findFirst({ where: { id: label.id, production: accessibleProductionsWhere(userId) } });
      return row ? mapScriptLabel(row) : null;
    }
    case "getNextScriptCueIdentifier": {
      const [documentId, productionId, page, x, y, cueType] = args as [string, string, number, number, number, CueType];
      const role = await requireProductionRole(userId, productionId);
      if (!canEditProductionData(role)) {
        throw new AccessError("Solo el regidor puede editar el libreto.");
      }
      const document = await prisma.scriptDocument.findFirst({
        where: { id: documentId, production: accessibleProductionsWhere(userId) },
      });
      if (!document || document.productionId !== productionId) throw new Error("No se encontró el PDF asociado a esta etiqueta.");
      const [labelsRows, cueRows] = await Promise.all([
        prisma.scriptLabel.findMany({ where: { documentId, production: accessibleProductionsWhere(userId) } }),
        prisma.cue.findMany({ where: { productionId, production: accessibleProductionsWhere(userId) } }),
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
      const document = await prisma.scriptDocument.findFirst({
        where: { id: documentId, production: accessibleProductionsWhere(userId) },
      });
      if (!document) throw new Error("No se encontró el PDF que quieres renombrar.");
      const role = await requireProductionRole(userId, document.productionId);
      if (!canEditProductionData(role)) {
        throw new AccessError("Solo el regidor puede renombrar el libreto.");
      }
      const updated = await prisma.scriptDocument.update({ where: { id: document.id }, data: { displayName: normalizedName } });
      return { id: updated.id, productionId: updated.productionId, fileName: updated.fileName, displayName: updated.displayName ?? undefined, updatedAt: updated.updatedAt.toISOString() };
    }
    case "deleteScriptDocument": {
      const productionId = String(args[0]);
      const role = await requireProductionRole(userId, productionId);
      if (!canEditProductionData(role)) {
        throw new AccessError("Solo el regidor puede eliminar el libreto.");
      }
      await prisma.scriptDocument.deleteMany({ where: { productionId, production: accessibleProductionsWhere(userId) } });
      return null;
    }
    case "getIncidents":
      return (await prisma.incident.findMany({
        where: { production: accessibleProductionsWhere(userId) },
        orderBy: { date: "desc" },
      })).map(mapIncident);
    case "saveIncident": {
      const validated = incidentSchema.parse(args[0]);
      await requireProductionRole(userId, validated.productionId);
      const existing = await prisma.incident.findUnique({ where: { id: validated.id }, select: { productionId: true } });
      if (existing && existing.productionId !== validated.productionId) {
        throw new AccessError("No puedes mover una incidencia a otra producción.");
      }
      if (existing) {
        await prisma.incident.update({
          where: { id: validated.id },
          data: {
            title: validated.title, description: validated.description, date: validated.date,
            departments: (validated.departments ?? null) as unknown as Prisma.InputJsonValue,
            status: validated.status,
          },
        });
      } else {
        await prisma.incident.create({
          data: {
            id: validated.id, productionId: validated.productionId, title: validated.title,
            description: validated.description, date: validated.date,
            createdAt: validated.createdAt ? new Date(validated.createdAt) : undefined,
            departments: (validated.departments ?? null) as unknown as Prisma.InputJsonValue,
            status: validated.status,
          },
        });
      }
      return null;
    }
    case "getPerformances":
      return (await prisma.performance.findMany({
        where: { production: accessibleProductionsWhere(userId) },
        orderBy: { date: "asc" },
      })).map(mapPerformance);
    case "savePerformance": {
      const validated = performanceSchema.parse(args[0]);
      await requireProductionRole(userId, validated.productionId);
      const existing = await prisma.performance.findUnique({ where: { id: validated.id }, select: { productionId: true } });
      if (existing && existing.productionId !== validated.productionId) {
        throw new AccessError("No puedes mover una función a otra producción.");
      }
      if (existing) {
        await prisma.performance.update({
          where: { id: validated.id },
          data: {
            title: validated.title, date: validated.date, time: validated.time,
            prepared: validated.prepared, total: validated.total,
            notes: validated.notes as unknown as Prisma.InputJsonValue,
            runReport: (validated.runReport ?? null) as unknown as Prisma.InputJsonValue,
            reportFields: (validated.reportFields ?? null) as unknown as Prisma.InputJsonValue,
          },
        });
      } else {
        await prisma.performance.create({
          data: {
            id: validated.id, productionId: validated.productionId, title: validated.title,
            date: validated.date, time: validated.time, prepared: validated.prepared, total: validated.total,
            notes: validated.notes as unknown as Prisma.InputJsonValue,
            runReport: (validated.runReport ?? null) as unknown as Prisma.InputJsonValue,
            reportFields: (validated.reportFields ?? null) as unknown as Prisma.InputJsonValue,
          },
        });
      }
      return null;
    }
    case "deletePerformance": {
      const performance = await prisma.performance.findFirst({
        where: { id: String(args[0]), production: accessibleProductionsWhere(userId) },
        select: { id: true, productionId: true },
      });
      if (!performance) return null;
      await requireProductionRole(userId, performance.productionId);
      await prisma.performance.delete({ where: { id: performance.id } });
      return null;
    }
    case "getDanceTracks":
      return (await prisma.danceTrack.findMany({
        where: { productionId: String(args[0]), production: accessibleProductionsWhere(userId) },
      })).map(mapTrack);
    case "getDanceTrack": {
      const row = await prisma.danceTrack.findFirst({
        where: { id: String(args[0]), production: accessibleProductionsWhere(userId) },
      });
      return row ? mapTrack(row) : undefined;
    }
    case "saveDanceTrack": {
      const validated = danceTrackSchema.parse(args[0]);
      await requireOwner(userId, validated.productionId);
      const existing = await prisma.danceTrack.findUnique({ where: { id: validated.id }, select: { productionId: true } });
      if (existing && existing.productionId !== validated.productionId) {
        throw new AccessError("No puedes mover un track a otra producción.");
      }
      const data = {
        title: validated.title,
        durationMs: validated.durationMs ?? null,
        order: validated.order,
        startAtMs: validated.startAtMs ?? null,
        notes: validated.notes ?? "",
      };
      if (existing) {
        await prisma.danceTrack.update({ where: { id: validated.id }, data });
      } else {
        await prisma.danceTrack.create({
          data: { id: validated.id, productionId: validated.productionId, ...data },
        });
      }
      return null;
    }
    case "deleteDanceTrack": {
      const id = args[0] as string;
      const track = await prisma.danceTrack.findFirst({
        where: { id, production: accessibleProductionsWhere(userId) },
        select: { id: true, productionId: true },
      });
      if (!track) return 0;
      await requireOwner(userId, track.productionId);
      return prisma.$transaction(async (tx) => {
        const [tracks, cues] = await Promise.all([
          tx.danceTrack.findMany({ where: { productionId: track.productionId, production: accessibleProductionsWhere(userId) } }),
          tx.cue.findMany({ where: { productionId: track.productionId, production: accessibleProductionsWhere(userId) } }),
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
      const id = validated.id ?? (typeof args[0] === "object" && args[0] && "id" in args[0] ? String((args[0] as { id?: unknown }).id) : undefined);
      if (!id) throw new Error("La plantilla necesita un identificador.");
      const existing = await prisma.scheduleTemplate.findUnique({ where: { id }, select: { ownerId: true } });
      if (existing && existing.ownerId !== userId) {
        throw new AccessError("No puedes modificar una plantilla de otro usuario.");
      }
      const data = {
        name: validated.name,
        description: validated.description ?? "",
        version: validated.version ?? 1,
        updatedAt: validated.updatedAt ? new Date(validated.updatedAt) : new Date(),
        sourceTemplateId: validated.sourceTemplateId ?? null,
        tracks: validated.tracks as unknown as Prisma.InputJsonValue,
        cues: validated.cues as unknown as Prisma.InputJsonValue,
      };
      if (existing) {
        await prisma.scheduleTemplate.update({ where: { id }, data });
      } else {
        await prisma.scheduleTemplate.create({
          data: {
            id, ownerId: userId, ...data,
            createdAt: validated.createdAt ? new Date(validated.createdAt) : undefined,
          },
        });
      }
      return null;
    }
    case "deleteScheduleTemplate":
      await prisma.scheduleTemplate.deleteMany({ where: { id: String(args[0]), ownerId: userId } });
      return null;
    case "getDancePreferences": {
      const row = await prisma.dancePreferences.findUnique({ where: { userId } });
      if (!row) return undefined;
      return {
        id: "dance",
        countdownBands: row.countdownBands as unknown as Prisma.InputJsonValue,
        fontScale: row.fontScale,
        highContrast: row.highContrast,
        soundFeedback: row.soundFeedback,
        defaultAlertBeforeMs: row.defaultAlertBeforeMs,
        updatedAt: row.updatedAt.toISOString(),
      };
    }
    case "saveDancePreferences": {
      const validated = dancePreferencesSchema.parse(args[0]);
      await prisma.dancePreferences.upsert({
        where: { userId },
        create: {
          id: "dance", userId, countdownBands: validated.countdownBands as unknown as Prisma.InputJsonValue,
          fontScale: validated.fontScale, highContrast: validated.highContrast,
          soundFeedback: validated.soundFeedback, defaultAlertBeforeMs: validated.defaultAlertBeforeMs,
        },
        update: {
          countdownBands: validated.countdownBands as unknown as Prisma.InputJsonValue,
          fontScale: validated.fontScale, highContrast: validated.highContrast,
          soundFeedback: validated.soundFeedback, defaultAlertBeforeMs: validated.defaultAlertBeforeMs,
        },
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
    const result = await handleAction(user.id, action, args, request);
    return NextResponse.json({ result });
  } catch (error) {
    console.error("[api/db]", action, error);
    const status = error instanceof AccessError ? error.status : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error interno." },
      { status },
    );
  }
}
