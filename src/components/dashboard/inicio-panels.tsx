"use client";

import Link from "next/link";
import { ChevronDown, ClipboardList, FileText, FolderKanban, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";

import type { Cue, Performance, Production, ProjectTeam } from "@/lib/types";
import { cn } from "@/lib/utils";

type PanelId = "proyectos" | "cues" | "funciones" | "documentacion";

export interface InicioPanelsProps {
  productions: Production[];
  cues: Cue[];
  performances: Performance[];
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-slate-700 px-3 py-5 text-sm text-slate-400">
      {children}
    </p>
  );
}

function countTeamMembers(team: ProjectTeam | undefined): number {
  if (!team) return 0;
  const technical = team.technical.reduce(
    (total, department) => total
      + (department.head.trim() ? 1 : 0)
      + department.technicians.filter((technician) => technician.name.trim()).length,
    0,
  );
  return technical + team.artistic.filter((member) => member.name.trim()).length;
}

function hasTeamData(team: ProjectTeam | undefined): boolean {
  return countTeamMembers(team) > 0;
}

interface InicioPanelProps {
  id: PanelId;
  title: string;
  description: string;
  count: number;
  countLabel: string;
  icon: LucideIcon;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

function InicioPanel({
  id,
  title,
  description,
  count,
  countLabel,
  icon: Icon,
  open,
  onToggle,
  children,
}: InicioPanelProps) {
  const titleId = `inicio-titulo-${id}`;
  const detailId = `inicio-detalle-${id}`;

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
      <button
        type="button"
        id={titleId}
        aria-expanded={open}
        aria-controls={detailId}
        onClick={onToggle}
        className="flex w-full items-center gap-4 px-5 py-5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-300"
      >
        <span className={cn(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors",
          open
            ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-200"
            : "border-slate-700 bg-slate-950 text-cyan-300",
        )}
        >
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-white">{title}</span>
          <span className="mt-1 block text-sm text-slate-400">{description}</span>
        </span>
        <span className="shrink-0 rounded-full border border-slate-700 bg-slate-950 px-3 py-1 font-mono text-sm tabular-nums text-cyan-200">
          {count}
          <span className="sr-only"> {countLabel}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn("h-4 w-4 shrink-0 text-slate-500 transition-transform", open && "rotate-180 text-cyan-300")}
        />
      </button>
      <div
        id={detailId}
        role="region"
        aria-labelledby={titleId}
        hidden={!open}
        className="max-h-[26rem] overflow-y-auto border-t border-slate-800 px-5 py-4"
      >
        {children}
      </div>
    </section>
  );
}

export function InicioPanels({ productions, cues, performances }: InicioPanelsProps) {
  const [openPanel, setOpenPanel] = useState<PanelId | null>(null);
  const [openCueProjectId, setOpenCueProjectId] = useState<string | null>(null);
  const toggle = (id: PanelId) => setOpenPanel((current) => (current === id ? null : id));

  const activeProductions = useMemo(
    () => productions.filter((production) => production.status === "Activa"),
    [productions],
  );

  const cueGroups = useMemo(
    () => productions
      .map((production) => ({
        production,
        cues: cues.filter((cue) => cue.productionId === production.id),
      }))
      .filter((group) => group.cues.length > 0),
    [productions, cues],
  );

  const performanceGroups = useMemo(
    () => productions
      .map((production) => ({
        production,
        performances: performances.filter((performance) => performance.productionId === production.id),
      }))
      .filter((group) => group.performances.length > 0),
    [productions, performances],
  );

  const teamGroups = useMemo(
    () => productions
      .map((production) => ({ production, team: production.team }))
      .filter((group) => hasTeamData(group.team)),
    [productions],
  );

  const teamCount = useMemo(
    () => productions.reduce((total, production) => total + countTeamMembers(production.team), 0),
    [productions],
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <InicioPanel
        id="proyectos"
        title="Proyectos activos"
        description="Producciones en estado operativo"
        count={activeProductions.length}
        countLabel="proyectos activos"
        icon={FolderKanban}
        open={openPanel === "proyectos"}
        onToggle={() => toggle("proyectos")}
      >
        {activeProductions.length === 0 ? (
          <EmptyState>
            No hay proyectos activos.{" "}
            <Link href="/proyectos" className="text-cyan-300 underline underline-offset-2">
              Crea o activa uno
            </Link>
            .
          </EmptyState>
        ) : (
          <ul className="space-y-2">
            {activeProductions.map((production) => (
              <li key={production.id} className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-3">
                <p className="font-medium text-white">{production.title}</p>
                <p className="mt-1 text-xs text-slate-400">
                  <span>{production.mode === "dance" ? "Danza" : "Estándar"}</span>
                  <span className="ml-2">Estado {production.status.toLowerCase()}</span>
                </p>
                {production.summary && (
                  <p className="mt-2 text-sm text-slate-400">{production.summary}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </InicioPanel>

      <InicioPanel
        id="cues"
        title="Cues guardadas"
        description="Agrupadas por proyecto"
        count={cues.length}
        countLabel="cues guardadas"
        icon={ClipboardList}
        open={openPanel === "cues"}
        onToggle={() => toggle("cues")}
      >
        {cueGroups.length === 0 ? (
          <EmptyState>
            Aún no hay cues guardadas.{" "}
            <Link href="/cues" className="text-cyan-300 underline underline-offset-2">
              Añadir la primera cue
            </Link>
            .
          </EmptyState>
        ) : (
          <div className="space-y-2">
            {cueGroups.map(({ production, cues: groupCues }) => {
              const projectTitleId = `inicio-cues-proyecto-${production.id}`;
              const projectDetailId = `inicio-cues-detalle-${production.id}`;
              const isOpen = openCueProjectId === production.id;

              return (
                <section
                  key={production.id}
                  className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950/60"
                >
                  <button
                    type="button"
                    id={projectTitleId}
                    aria-expanded={isOpen}
                    aria-controls={projectDetailId}
                    onClick={() =>
                      setOpenCueProjectId((current) => (current === production.id ? null : production.id))
                    }
                    className="flex w-full items-center gap-3 px-3 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-300"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-100">{production.title}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {production.mode === "dance" ? "Danza" : "Estándar"} · {production.status}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs tabular-nums text-cyan-200">
                      {groupCues.length}
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn("h-4 w-4 shrink-0 text-slate-500 transition-transform", isOpen && "rotate-180 text-cyan-300")}
                    />
                  </button>
                  <div
                    id={projectDetailId}
                    role="region"
                    aria-labelledby={projectTitleId}
                    hidden={!isOpen}
                    className="max-h-64 overflow-y-auto border-t border-slate-800 px-3 py-3"
                  >
                    <ul className="space-y-2">
                      {groupCues.map((cue) => (
                        <li
                          key={cue.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="font-mono text-sm text-cyan-200">{cue.identifier}</p>
                            <p className="mt-0.5 truncate text-sm text-slate-300">
                              {cue.description || "Sin descripción"}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2 text-xs text-slate-400">
                            <span>{cue.type}</span>
                            <span>{cue.status}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </InicioPanel>

      <InicioPanel
        id="funciones"
        title="Funciones registradas"
        description="Historial de funciones de cada proyecto"
        count={performances.length}
        countLabel="funciones registradas"
        icon={FileText}
        open={openPanel === "funciones"}
        onToggle={() => toggle("funciones")}
      >
        {performanceGroups.length === 0 ? (
          <EmptyState>
            No hay funciones registradas. Se crearán al lanzar la primera cue en modo función.
          </EmptyState>
        ) : (
          <div className="space-y-5">
            {performanceGroups.map(({ production, performances: groupPerformances }) => (
              <section key={production.id} className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-200">{production.title}</h3>
                <ul className="space-y-2">
                  {groupPerformances.map((performance) => (
                    <li
                      key={performance.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium text-white">{performance.title}</p>
                        <p className="font-mono text-xs text-slate-400">
                          <span>{performance.date}</span>
                          <span className="ml-2">{performance.time}</span>
                        </p>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        {performance.prepared} de {performance.total} cues preparadas
                      </p>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                        <p className="text-xs text-slate-500">
                          Tablillas y reportes de esta función estarán disponibles aquí.
                        </p>
                        <button
                          type="button"
                          disabled
                          title="El archivo de documentos de función se activará en una próxima fase"
                          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-500"
                        >
                          Abrir documentos
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </InicioPanel>

      <InicioPanel
        id="documentacion"
        title="Documentación"
        description="Equipos y contactos registrados"
        count={teamCount}
        countLabel="personas registradas"
        icon={Users}
        open={openPanel === "documentacion"}
        onToggle={() => toggle("documentacion")}
      >
        {teamGroups.length === 0 ? (
          <EmptyState>
            No hay equipo registrado.{" "}
            <Link href="/proyectos" className="text-cyan-300 underline underline-offset-2">
              Editar un proyecto
            </Link>
            {" "}para añadir responsables, técnicos e intérpretes.
          </EmptyState>
        ) : (
          <div className="space-y-6">
            {teamGroups.map(({ production, team }) => (
              <section key={production.id} className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-200">{production.title}</h3>

                {team?.technical.map((department) => (
                  <div key={department.department} className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-3">
                    <p className="text-sm font-medium text-cyan-200">{department.department}</p>
                    <p className="mt-1 text-sm text-slate-300">
                      Responsable: {department.head.trim() || "Sin registrar"}
                    </p>
                    {department.technicians.length > 0 ? (
                      <ul className="mt-2 space-y-1">
                        {department.technicians.map((technician) => (
                          <li key={technician.id} className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-slate-400">
                            <span>{technician.name.trim() || "Sin nombre"}</span>
                            <span className="text-xs text-slate-500">
                              {technician.tag.trim() ? `Etiqueta ${technician.tag}` : "Sin teléfono registrado"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-slate-500">Sin técnicos registrados.</p>
                    )}
                  </div>
                ))}

                {team && team.artistic.length > 0 && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-3">
                    <p className="text-sm font-medium text-cyan-200">Equipo artístico</p>
                    <ul className="mt-2 space-y-1">
                      {team.artistic.map((member) => (
                        <li key={member.id} className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-slate-400">
                          <span>{member.name.trim() || "Sin nombre"}</span>
                          <span className="text-xs text-slate-500">
                            {member.role}
                            {member.character?.trim() ? ` · ${member.character}` : ""}
                            {" · Sin teléfono registrado"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </InicioPanel>
    </div>
  );
}

export default InicioPanels;
