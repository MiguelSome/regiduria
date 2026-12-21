import type {
  Cue,
  CueType,
  DancePreferences,
  DanceTrack,
  Incident,
  InvitationInfo,
  InviteProductionMemberResult,
  Performance,
  Production,
  ProductionMemberInfo,
  ResendInvitationResult,
  ScheduleTemplate,
  ScriptDocument,
  ScriptLabel,
  ScriptLabelDraft,
} from "@/lib/types";

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeDataChanges(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emitDataChange() {
  for (const listener of listeners) listener();
}

async function api<T>(action: string, ...args: unknown[]): Promise<T> {
  const response = await fetch("/api/db", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  const json = (await response.json().catch(() => null)) as { result?: T; error?: string } | null;
  if (!response.ok) {
    throw new Error(json?.error || `Error en ${action}`);
  }
  return json?.result as T;
}

function base64ToBlob(base64: string, type = "application/pdf") {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

export async function getProductions(): Promise<Production[]> { return api("getProductions"); }
export async function getProduction(id: string): Promise<Production | undefined> { return api("getProduction", id); }
export async function getCuesByProduction(productionId: string): Promise<Cue[]> { return api("getCuesByProduction", productionId); }
export async function getCueById(id: string): Promise<Cue | undefined> { return api("getCueById", id); }
export async function getAllCues(): Promise<Cue[]> { return api("getAllCues"); }

export async function saveProduction(production: Production, expectedLastUpdated?: string): Promise<void> {
  await api("saveProduction", production, expectedLastUpdated);
  emitDataChange();
}

export async function createProductionWithPdf(production: Production, fileName: string, pdfData: Blob): Promise<void> {
  await api("createProductionWithoutPdf", production);
  const file = pdfData instanceof File ? pdfData : new File([pdfData], fileName, { type: "application/pdf" });
  const form = new FormData();
  form.set("productionId", production.id);
  form.set("file", file);
  const response = await fetch("/api/documents", { method: "POST", body: form });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.error || "No se pudo guardar el PDF del proyecto.");
  emitDataChange();
}

export async function createProductionWithoutPdf(production: Production): Promise<void> {
  await api("createProductionWithoutPdf", production);
  emitDataChange();
}

export async function deleteProduction(id: string): Promise<void> { await api("deleteProduction", id); emitDataChange(); }
export async function deleteAllProductions(): Promise<void> { await api("deleteAllProductions"); emitDataChange(); }

export async function getProductionMembers(productionId: string): Promise<ProductionMemberInfo[]> {
  return api("getProductionMembers", productionId);
}

export async function inviteProductionMember(input: {
  productionId: string;
  email: string;
  department: ProductionMemberInfo["department"];
  canEdit: boolean;
}): Promise<InviteProductionMemberResult> {
  const result = await api<InviteProductionMemberResult>("inviteProductionMember", input);
  emitDataChange();
  return result;
}

export async function updateProductionMember(input: {
  productionId: string;
  memberId: string;
  department?: ProductionMemberInfo["department"];
  canEdit?: boolean;
}): Promise<{ id: string; department: ProductionMemberInfo["department"]; canEdit: boolean }> {
  const result = await api<{ id: string; department: ProductionMemberInfo["department"]; canEdit: boolean }>("updateProductionMember", input);
  emitDataChange();
  return result;
}

export async function removeProductionMember(productionId: string, memberId: string): Promise<void> {
  await api("removeProductionMember", { productionId, memberId });
  emitDataChange();
}

export async function getInvitations(productionId: string): Promise<InvitationInfo[]> {
  return api("getInvitations", productionId);
}

export async function revokeInvitation(productionId: string, invitationId: string): Promise<void> {
  await api("revokeInvitation", { productionId, invitationId });
  emitDataChange();
}

export async function resendInvitation(productionId: string, invitationId: string): Promise<ResendInvitationResult> {
  const result = await api<ResendInvitationResult>("resendInvitation", { productionId, invitationId });
  emitDataChange();
  return result;
}
export async function saveCue(cue: Cue): Promise<void> { await api("saveCue", cue); emitDataChange(); }
export async function saveCueNote(id: string, observations: string): Promise<void> {
  await api("saveCueNote", { id, observations });
  emitDataChange();
}
export async function deleteCue(id: string): Promise<void> { await api("deleteCue", id); emitDataChange(); }

interface ScriptDocumentResponse {
  id: string;
  productionId: string;
  fileName: string;
  displayName?: string;
  updatedAt: string;
  pdfBase64?: string;
  pdfUrl?: string;
  mimeType?: string;
  size?: number;
  storage?: "blob" | "database";
}

function scriptDocumentFromResponse(doc: ScriptDocumentResponse, pdfData: Blob): ScriptDocument {
  return {
    id: doc.id,
    productionId: doc.productionId,
    fileName: doc.fileName,
    displayName: doc.displayName,
    pdfData,
    updatedAt: doc.updatedAt,
    storage: doc.storage,
    size: doc.size,
  };
}

/**
 * Metadatos del libreto sin descargar el PDF. La preparación offline lo usa
 * para no bajar el archivo cuando el operador decide no incluirlo.
 */
export async function getScriptDocumentMetadata(
  productionId: string,
): Promise<Omit<ScriptDocument, "pdfData"> | null> {
  const response = await fetch(
    `/api/documents?productionId=${encodeURIComponent(productionId)}`,
    { cache: "no-store" },
  );
  const json = (await response.json().catch(() => null)) as { document?: ScriptDocumentResponse; error?: string } | null;
  if (!response.ok) throw new Error(json?.error || "No se pudo cargar el documento.");
  const doc = json?.document;
  if (!doc) return null;
  return {
    id: doc.id,
    productionId: doc.productionId,
    fileName: doc.fileName,
    displayName: doc.displayName,
    updatedAt: doc.updatedAt,
    storage: doc.storage,
    size: doc.size,
  };
}

export async function getScriptDocument(productionId: string): Promise<ScriptDocument | undefined> {  const response = await fetch(`/api/documents?productionId=${encodeURIComponent(productionId)}`, { cache: "no-store" });
  const json = (await response.json().catch(() => null)) as { document?: ScriptDocumentResponse; error?: string } | null;
  if (!response.ok) throw new Error(json?.error || "No se pudo cargar el documento.");
  const doc = json?.document;
  if (!doc) return undefined;

  if (doc.pdfUrl) {
    const pdfResponse = await fetch(doc.pdfUrl);
    if (!pdfResponse.ok) throw new Error("No se pudo descargar el PDF.");
    const pdfData = await pdfResponse.blob();
    return scriptDocumentFromResponse(doc, pdfData);
  }

  if (!doc.pdfBase64) throw new Error("El documento no tiene contenido.");
  return scriptDocumentFromResponse(doc, base64ToBlob(doc.pdfBase64));
}

export async function getScriptLabels(documentId: string): Promise<ScriptLabel[]> { return api("getScriptLabels", documentId); }

export async function saveScriptDocument(productionId: string, fileName: string, pdfData: Blob): Promise<ScriptDocument> {
  const file = pdfData instanceof File ? pdfData : new File([pdfData], fileName, { type: "application/pdf" });

  const configResponse = await fetch("/api/documents/config", { cache: "no-store" });
  const config = (await configResponse.json().catch(() => null)) as { blob?: boolean; maxBytes?: number } | null;
  if (!configResponse.ok) throw new Error("No se pudo comprobar el almacenamiento de PDFs.");

  if (config?.blob) {
    if (config.maxBytes && file.size > config.maxBytes) {
      throw new Error("El PDF supera el límite de 50 MB.");
    }
    const { upload } = await import("@vercel/blob/client");
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "libreto.pdf";
    const pathname = `pdfs/${productionId}/${crypto.randomUUID()}-${safeName.endsWith(".pdf") ? safeName : `${safeName}.pdf`}`;
    const blob = await upload(pathname, file, {
      access: "private",
      contentType: "application/pdf",
      multipart: true,
      handleUploadUrl: "/api/documents/upload",
      clientPayload: JSON.stringify({ productionId, size: file.size }),
    });
    const completeResponse = await fetch("/api/documents/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productionId, fileName, storageKey: blob.pathname }),
    });
    const completeJson = (await completeResponse.json().catch(() => null)) as { document?: ScriptDocumentResponse; error?: string } | null;
    if (!completeResponse.ok || !completeJson?.document) {
      throw new Error(completeJson?.error || "No se pudo registrar el PDF subido.");
    }
    emitDataChange();
    return scriptDocumentFromResponse(completeJson.document, file);
  }

  const form = new FormData();
  form.set("productionId", productionId);
  form.set("file", file);
  const response = await fetch("/api/documents", { method: "POST", body: form });
  const json = (await response.json().catch(() => null)) as { document?: ScriptDocumentResponse; error?: string } | null;
  if (!response.ok || !json?.document) throw new Error(json?.error || "No se pudo guardar el PDF.");
  emitDataChange();
  return scriptDocumentFromResponse(json.document, file);
}

export async function renameScriptDocument(documentId: string, displayName: string): Promise<ScriptDocument> {
  const response = await fetch("/api/documents/rename", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ documentId, displayName }),
  });
  const json = (await response.json().catch(() => null)) as { document?: { id: string; productionId: string; fileName: string; displayName?: string; updatedAt: string }; error?: string } | null;
  if (!response.ok || !json?.document) throw new Error(json?.error || "No se pudo renombrar el PDF.");
  emitDataChange();
  const doc = json.document;
  return { id: doc.id, productionId: doc.productionId, fileName: doc.fileName, displayName: doc.displayName, pdfData: new Blob(), updatedAt: doc.updatedAt };
}

export async function deleteScriptDocument(productionId: string): Promise<void> {
  const response = await fetch(`/api/documents?productionId=${encodeURIComponent(productionId)}`, { method: "DELETE" });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.error || "No se pudo eliminar el PDF.");
  emitDataChange();
}

export async function saveScriptLabel(draft: ScriptLabelDraft): Promise<ScriptLabel> { const r = await api<ScriptLabel>("saveScriptLabel", draft); emitDataChange(); return r; }
export async function deleteScriptLabel(id: string): Promise<void> { await api("deleteScriptLabel", id); emitDataChange(); }
export async function moveScriptLabel(id: string, page: number, x: number, y: number): Promise<ScriptLabel> { const r = await api<ScriptLabel>("moveScriptLabel", { id, page, x, y }); emitDataChange(); return r; }
export async function getNextScriptCueIdentifier(documentId: string, productionId: string, page: number, x: number, y: number, cueType: CueType): Promise<string> {
  return api("getNextScriptCueIdentifier", documentId, productionId, page, x, y, cueType);
}

export async function getIncidents(): Promise<Incident[]> { return api("getIncidents"); }
export async function saveIncident(incident: Incident): Promise<void> { await api("saveIncident", incident); emitDataChange(); }
export async function getPerformances(): Promise<Performance[]> { return api("getPerformances"); }
export async function savePerformance(performance: Performance): Promise<void> { await api("savePerformance", performance); emitDataChange(); }
export async function deletePerformance(id: string): Promise<void> { await api("deletePerformance", id); emitDataChange(); }
export async function getDanceTracks(productionId: string): Promise<DanceTrack[]> { return api("getDanceTracks", productionId); }
export async function getDanceTrack(id: string): Promise<DanceTrack | undefined> { return api("getDanceTrack", id); }
export async function saveDanceTrack(track: DanceTrack): Promise<void> { await api("saveDanceTrack", track); emitDataChange(); }
export async function deleteDanceTrack(id: string): Promise<number> { const r = await api<number>("deleteDanceTrack", id); emitDataChange(); return r; }
export async function getScheduleTemplates(): Promise<ScheduleTemplate[]> { return api("getScheduleTemplates"); }
export async function getScheduleTemplate(id: string): Promise<ScheduleTemplate | undefined> { return api("getScheduleTemplate", id); }
export async function saveScheduleTemplate(template: ScheduleTemplate): Promise<void> { await api("saveScheduleTemplate", template); emitDataChange(); }
export async function deleteScheduleTemplate(id: string): Promise<void> { await api("deleteScheduleTemplate", id); emitDataChange(); }
export async function getDancePreferences(): Promise<DancePreferences | undefined> { return api("getDancePreferences"); }
export async function saveDancePreferences(preferences: DancePreferences): Promise<void> { await api("saveDancePreferences", preferences); emitDataChange(); }
export async function deleteDancePreferences(): Promise<void> { await api("deleteDancePreferences"); emitDataChange(); }
