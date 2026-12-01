import type { Incident, Performance, Production } from "@/lib/types";

export type ReportFieldSource = "auto" | "manual" | "mixed";

export interface ReportFieldDefinition {
  key: string;
  label: string;
  source: ReportFieldSource;
  multiline?: boolean;
}

export const REPORT_SECTIONS = [
  { id: "cabecera", label: "Cabecera" },
  { id: "tiempos", label: "Tiempos de representación" },
  { id: "equipos", label: "Equipos y personal" },
  { id: "desarrollo", label: "Desarrollo e incidencias" },
  { id: "seguimiento", label: "Seguimiento y observaciones" },
  { id: "cierre", label: "Cierre y validación" },
] as const;

export const REPORT_FIELDS: Array<ReportFieldDefinition & { section: string }> = [
  { key: "titulo_funcion", label: "Espectáculo / producción", section: "cabecera", source: "auto" },
  { key: "espacio", label: "Teatro / espacio", section: "cabecera", source: "auto" },
  { key: "ciudad", label: "Ciudad", section: "cabecera", source: "manual" },
  { key: "fecha", label: "Fecha", section: "cabecera", source: "auto" },
  { key: "numero_funcion", label: "N.º de reporte / función", section: "cabecera", source: "auto" },
  { key: "responsable_reporte", label: "Responsable del reporte", section: "cabecera", source: "manual" },
  { key: "tipo_produccion", label: "Tipo de producción", section: "cabecera", source: "manual" },
  { key: "citaciones_tecnico", label: "Citaciones · equipo técnico", section: "cabecera", source: "manual", multiline: true },
  { key: "citaciones_artistico", label: "Citaciones · equipo artístico", section: "cabecera", source: "manual", multiline: true },

  { key: "inicio_show", label: "Inicio de show", section: "tiempos", source: "auto" },
  { key: "fin_primera_parte", label: "Fin de 1.ª parte", section: "tiempos", source: "auto" },
  { key: "duracion_primera_parte", label: "Duración 1.ª parte", section: "tiempos", source: "auto" },
  { key: "descanso", label: "Descanso", section: "tiempos", source: "auto" },
  { key: "inicio_segunda_parte", label: "Inicio de 2.ª parte", section: "tiempos", source: "auto" },
  { key: "fin_show", label: "Fin de show", section: "tiempos", source: "auto" },
  { key: "duracion_segunda_parte", label: "Duración 2.ª parte", section: "tiempos", source: "auto" },
  { key: "duracion_sin_descanso", label: "Duración total (sin descanso)", section: "tiempos", source: "auto" },
  { key: "duracion_con_descanso", label: "Duración total (con descanso)", section: "tiempos", source: "auto" },

  { key: "equipo_tecnico", label: "Equipo técnico", section: "equipos", source: "auto", multiline: true },
  { key: "equipo_artistico", label: "Equipo artístico", section: "equipos", source: "auto", multiline: true },

  { key: "ausencias_permisos_rotaciones", label: "Ausencias / permisos / rotaciones", section: "desarrollo", source: "manual", multiline: true },
  { key: "ensayos_ajustes", label: "Ensayos y ajustes", section: "desarrollo", source: "manual", multiline: true },
  { key: "notas_tecnicas", label: "Notas técnicas de función", section: "desarrollo", source: "auto", multiline: true },
  { key: "incidencias_funcion", label: "Incidencias de función", section: "desarrollo", source: "mixed", multiline: true },

  { key: "notas_artisticas", label: "Notas artísticas de función", section: "seguimiento", source: "manual", multiline: true },
  { key: "notas_retrasos", label: "Notas / retrasos / amonestaciones", section: "seguimiento", source: "manual", multiline: true },

  { key: "incidencias_pendientes", label: "Incidencias pendientes de seguimiento", section: "cierre", source: "auto", multiline: true },
  { key: "responsable_seguimiento", label: "Persona responsable del seguimiento", section: "cierre", source: "manual" },
  { key: "fecha_objetivo", label: "Fecha objetivo", section: "cierre", source: "manual" },
  { key: "elaborado_por", label: "Reporte elaborado por", section: "cierre", source: "manual" },
  { key: "hora_cierre", label: "Hora de cierre", section: "cierre", source: "auto" },
  { key: "firma", label: "Validación / firma", section: "cierre", source: "manual", multiline: true },
];

function formatClock(value: string | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatDuration(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value < 0) return "";
  const totalSeconds = Math.floor(value / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

function technicalTeamText(production: Production | undefined): string {
  const teams = production?.team?.technical ?? [];
  return teams.map((team) => {
    const head = team.head.trim() || "Sin registrar";
    const technicians = team.technicians
      .map((technician) => {
        const name = technician.name.trim();
        if (!name) return "";
        const tag = technician.tag.trim();
        return tag ? `${name} (${tag})` : name;
      })
      .filter(Boolean)
      .join(", ");
    return `${team.department}: ${head}${technicians ? ` · ${technicians}` : ""}`;
  }).join("\n");
}

function artisticTeamText(production: Production | undefined): string {
  const members = production?.team?.artistic ?? [];
  return members.map((member) => {
    const name = member.name.trim() || "Sin nombre";
    const role = member.role.trim() || "Sin rol";
    const character = member.character?.trim();
    return `${name} — ${role}${character ? ` (${character})` : ""}`;
  }).join("\n");
}

function incidentText(incident: Incident): string {
  return `${incident.date} · ${incident.title}${incident.description ? ` — ${incident.description}` : ""}`;
}

export interface BuildReportFieldsInput {
  performance: Performance;
  production?: Production;
  performances: Performance[];
  incidents: Incident[];
}

/** Values derived from stored data. Every one of them is still editable in the form. */
export function buildAutomaticReportFields({
  performance,
  production,
  performances,
  incidents,
}: BuildReportFieldsInput): Record<string, string> {
  const runReport = performance.runReport;
  const breaks = runReport?.breaks ?? [];
  const startedIso = runReport?.timerStartedAt ?? runReport?.startedAt;
  const startedMs = startedIso ? Date.parse(startedIso) : Number.NaN;
  const endedMs = runReport?.endedAt ? Date.parse(runReport.endedAt) : Number.NaN;
  const firstBreak = breaks.find((item) => item.endedAt) ?? breaks[0];
  const breakStartMs = firstBreak ? Date.parse(firstBreak.startedAt) : Number.NaN;
  const breakEndMs = firstBreak?.endedAt ? Date.parse(firstBreak.endedAt) : Number.NaN;
  const totalBreakMs = breaks.reduce((total, item) => total + (item.durationMs || 0), 0);
  const withBreaksMs = Number.isFinite(endedMs) && Number.isFinite(startedMs)
    ? endedMs - startedMs
    : (runReport?.durationMs ?? 0) + totalBreakMs;

  const sameDay = performances
    .filter((item) => item.productionId === performance.productionId && item.date === performance.date)
    .sort((first, second) => first.time.localeCompare(second.time) || first.id.localeCompare(second.id));
  const functionIndex = sameDay.findIndex((item) => item.id === performance.id);

  const quickIncidents = (runReport?.quickIncidents ?? []).map(
    (item) => `[${formatDuration(item.elapsedMs)}] ${item.description}`,
  );
  const datedIncidents = incidents
    .filter((incident) => incident.productionId === performance.productionId && incident.date === performance.date)
    .map(incidentText);
  const pendingIncidents = incidents
    .filter((incident) => incident.productionId === performance.productionId
      && (incident.status === "Abierta" || incident.status === "Seguimiento"))
    .map(incidentText);

  return {
    titulo_funcion: performance.title || production?.title || "",
    espacio: production?.venue ?? "",
    fecha: performance.date,
    numero_funcion: `FUNCIÓN ${functionIndex >= 0 ? functionIndex + 1 : sameDay.length + 1}`,
    inicio_show: formatClock(startedIso),
    fin_primera_parte: formatClock(firstBreak?.startedAt),
    duracion_primera_parte: Number.isFinite(breakStartMs) && Number.isFinite(startedMs)
      ? formatDuration(breakStartMs - startedMs)
      : "",
    descanso: formatDuration(totalBreakMs),
    inicio_segunda_parte: formatClock(firstBreak?.endedAt),
    fin_show: formatClock(runReport?.endedAt),
    duracion_segunda_parte: Number.isFinite(breakEndMs) && Number.isFinite(endedMs)
      ? formatDuration(endedMs - breakEndMs)
      : "",
    duracion_sin_descanso: formatDuration(runReport?.durationMs),
    duracion_con_descanso: formatDuration(withBreaksMs),
    equipo_tecnico: technicalTeamText(production),
    equipo_artistico: artisticTeamText(production),
    notas_tecnicas: performance.notes.join("\n"),
    incidencias_funcion: [...quickIncidents, ...datedIncidents].join("\n"),
    incidencias_pendientes: pendingIncidents.join("\n"),
    hora_cierre: formatClock(runReport?.endedAt),
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Injects the form values into the HTML converted from the marked `.docx`. */
export function fillReportTemplate(html: string, values: Record<string, string>): string {
  return html.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g, (_match, key: string) => {
    const value = values[key] ?? "";
    return escapeHtml(value).replace(/\r?\n/g, "<br />");
  });
}
