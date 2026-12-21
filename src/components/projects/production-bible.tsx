import type {
  Cue,
  DanceTrack,
  Production,
  Schedule,
  ScriptDocument,
  ScriptLabel,
} from "@/lib/types";
import { formatClock } from "@/lib/dance/schedule";
import { cn } from "@/lib/utils";

export interface ProductionBibleProps {
  production: Production;
  cues: Cue[];
  tracks: DanceTrack[];
  labels: ScriptLabel[];
  document: Omit<ScriptDocument, "pdfData"> | null;
  schedule: Schedule | null;
  generatedAt: string;
  print?: boolean;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso || "—";
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function text(value: string | undefined | null): string {
  const trimmed = (value ?? "").trim();
  return trimmed || "—";
}

function joinScene(cue: Cue): string {
  const act = cue.act?.trim();
  const scene = cue.scene?.trim();
  if (act && scene) return `${act} / ${scene}`;
  return act || scene || "—";
}

function cueTimingText(cue: Cue, trackTitleById: Map<string, string>): string {
  const timing = cue.timing;
  if (!timing) return "—";
  const parts: string[] = [];
  if (timing.trackId && typeof timing.trackOffsetMs === "number") {
    const track = trackTitleById.get(timing.trackId) ?? "Pista";
    const sign = timing.trackOffsetMs < 0 ? "-" : "+";
    parts.push(`${track} ${sign}${formatClock(Math.abs(timing.trackOffsetMs))}`);
  } else if (typeof timing.atMs === "number") {
    parts.push(`Absoluto ${formatClock(timing.atMs)}`);
  }
  if (typeof timing.alertBeforeMs === "number" && timing.alertBeforeMs > 0) {
    parts.push(`aviso ${formatClock(timing.alertBeforeMs)}`);
  }
  if (timing.startsTrackId) {
    parts.push(`inicia ${trackTitleById.get(timing.startsTrackId) ?? "pista"}`);
  }
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function Section({
  id,
  title,
  children,
  print,
  className,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
  print: boolean;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        print ? "border-0 p-0" : "rounded-2xl border border-slate-800 bg-slate-950/70 p-5",
        className,
      )}
    >
      <h2 id={id} className={cn("mb-3 text-base font-semibold", print ? "text-slate-900" : "text-white")}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Muted({ print, children, className }: { print: boolean; children: React.ReactNode; className?: string }) {
  return <p className={cn("text-sm", print ? "text-slate-600" : "text-slate-400", className)}>{children}</p>;
}

export function ProductionBible({
  production,
  cues,
  tracks,
  labels,
  document,
  schedule,
  generatedAt,
  print = false,
}: ProductionBibleProps) {
  const muted = print ? "text-slate-600" : "text-slate-400";
  const heading = print ? "text-slate-900" : "text-white";
  const panel = print ? "border-0 p-0" : "rounded-2xl border border-slate-800 bg-slate-950/70 p-5";
  const tableClass = cn("w-full border-collapse text-left text-xs", print ? "min-w-0" : "min-w-[52rem]");
  const th = "px-2 py-2 font-semibold align-bottom";
  const td = "px-2 py-2 align-top";
  const trackTitleById = new Map(tracks.map((track) => [track.id, track.title]));
  const isDance = production.mode === "dance";

  const technical = (production.team?.technical ?? []).filter(
    (dept) => dept.head.trim() || dept.technicians.length > 0 || production.departments.some((d) => d.name === dept.department),
  );
  const departmentsByName = new Map(production.departments.map((d) => [d.name, d]));
  const artistic = production.team?.artistic ?? [];
  const scenes = [...production.scenes].sort((a, b) => {
    const act = a.act.localeCompare(b.act, "es");
    if (act !== 0) return act;
    const na = Number(a.number), nb = Number(b.number);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return a.number.localeCompare(b.number, "es");
  });
  const actLabels = labels.filter((l) => l.category === "act");
  const sceneLabels = labels.filter((l) => l.category === "scene");
  const cueLabels = labels.filter((l) => l.category === "cue");

  return (
    <div
      id={print ? "print-sheet" : undefined}
      data-paper={print ? "" : undefined}
      className={print ? "space-y-5 bg-white p-6 text-slate-900" : "space-y-5"}
    >
      <section aria-labelledby="bible-title" className={panel}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1">
            <p className={cn("text-xs uppercase tracking-[0.2em]", muted)}>Biblia de producción</p>
            <h1 id="bible-title" className={cn("text-2xl font-semibold", heading)}>
              {production.title || "Producción sin título"}
            </h1>
            {production.subtitle ? <p className={cn("text-sm", muted)}>{production.subtitle}</p> : null}
            <p className={cn("text-sm", muted)}>
              {text(production.venue)} · {isDance ? "Danza / musical" : "Estándar"} · {production.status}
            </p>
          </div>
          <div className={cn("text-sm", muted)}>
            <p>Generada: {formatDateTime(generatedAt)}</p>
            <p>Última actualización: {formatDateTime(production.lastUpdated)}</p>
          </div>
        </div>
        {production.summary?.trim() ? (
          <div className="mt-4">
            <p className={cn("text-xs uppercase tracking-wider", muted)}>Resumen</p>
            <p className={cn("mt-1 whitespace-pre-wrap text-sm", heading)}>{production.summary}</p>
          </div>
        ) : null}
      </section>

      <Section id="bible-artistic" title="Equipo artístico" print={print}>
        {artistic.length === 0 ? (
          <Muted print={print}>No hay integrantes artísticos registrados.</Muted>
        ) : (
          <div className={cn("overflow-x-auto", print && "overflow-visible")}>
            <table className={tableClass}>
              <thead>
                <tr className={cn("border-b", print ? "border-slate-400" : "border-slate-700")}>
                  <th scope="col" className={th}>Nombre</th>
                  <th scope="col" className={th}>Rol / función</th>
                  <th scope="col" className={th}>Personaje</th>
                </tr>
              </thead>
              <tbody>
                {artistic.map((member) => (
                  <tr key={member.id} className={cn("border-b", print ? "border-slate-300" : "border-slate-800/70")}>
                    <td className={td}>{text(member.name)}</td>
                    <td className={td}>{text(member.role)}</td>
                    <td className={td}>{text(member.character)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section id="bible-technical" title="Equipo técnico y departamentos" print={print}>
        {technical.length === 0 && production.departments.length === 0 ? (
          <Muted print={print}>No hay departamentos ni equipo técnico registrados.</Muted>
        ) : (
          <div className="space-y-4">
            {(technical.length > 0 ? technical : production.departments.map((d) => ({ department: d.name, head: d.responsable, technicians: [] }))).map((dept) => {
              const info = departmentsByName.get(dept.department);
              const notes = info?.notes?.filter((n) => n.trim()) ?? [];
              return (
                <div key={dept.department} className={cn("border-b pb-3 last:border-0 last:pb-0", print ? "border-slate-300" : "border-slate-800")}>
                  <h3 className={cn("text-sm font-semibold", heading)}>{dept.department}</h3>
                  <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className={cn("text-xs uppercase tracking-wider", muted)}>Responsable / jefe</dt>
                      <dd className={heading}>{text(dept.head || info?.responsable)}</dd>
                    </div>
                    <div>
                      <dt className={cn("text-xs uppercase tracking-wider", muted)}>Técnicos</dt>
                      <dd className={heading}>
                        {dept.technicians.length === 0
                          ? "—"
                          : dept.technicians.map((t) => (t.tag ? `${t.name} (${t.tag})` : t.name)).join(", ")}
                      </dd>
                    </div>
                  </dl>
                  {notes.length > 0 && (
                    <div className="mt-2">
                      <p className={cn("text-xs uppercase tracking-wider", muted)}>Notas del departamento</p>
                      <ul className={cn("mt-1 list-disc pl-5 text-sm", heading)}>
                        {notes.map((note, i) => <li key={i} className="whitespace-pre-wrap">{note}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section id="bible-scenes" title="Estructura de escenas" print={print}>
        {scenes.length === 0 ? (
          <Muted print={print}>No hay escenas registradas.</Muted>
        ) : (
          <div className={cn("overflow-x-auto", print && "overflow-visible")}>
            <table className={tableClass}>
              <thead>
                <tr className={cn("border-b", print ? "border-slate-400" : "border-slate-700")}>
                  <th scope="col" className={th}>Acto</th>
                  <th scope="col" className={th}>Escena</th>
                  <th scope="col" className={th}>Título</th>
                  <th scope="col" className={th}>Resumen</th>
                </tr>
              </thead>
              <tbody>
                {scenes.map((scene) => (
                  <tr key={scene.id} className={cn("border-b", print ? "border-slate-300" : "border-slate-800/70")}>
                    <td className={td}>{text(scene.act)}</td>
                    <td className={td}>{text(scene.number)}</td>
                    <td className={td}>{text(scene.title)}</td>
                    <td className={cn(td, "whitespace-pre-wrap")}>{text(scene.summary)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section id="bible-script" title="Libreto y marcas" print={print}>
        {!document ? (
          <Muted print={print}>No hay libreto PDF vinculado.</Muted>
        ) : (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className={cn("text-xs uppercase tracking-wider", muted)}>Archivo</dt>
              <dd className={heading}>{document.displayName || document.fileName}</dd>
            </div>
            <div>
              <dt className={cn("text-xs uppercase tracking-wider", muted)}>Actualizado</dt>
              <dd className={heading}>{formatDateTime(document.updatedAt)}</dd>
            </div>
            <div>
              <dt className={cn("text-xs uppercase tracking-wider", muted)}>Marcas en libreto</dt>
              <dd className={heading}>
                {labels.length === 0
                  ? "Sin marcas"
                  : `${actLabels.length} actos · ${sceneLabels.length} escenas · ${cueLabels.length} cues`}
              </dd>
            </div>
            <div>
              <dt className={cn("text-xs uppercase tracking-wider", muted)}>Almacenamiento</dt>
              <dd className={heading}>{document.storage === "blob" ? "Blob privado" : document.storage === "database" ? "Base de datos" : "—"}</dd>
            </div>
          </dl>
        )}
        {(actLabels.length > 0 || sceneLabels.length > 0) && (
          <div className="mt-3">
            <p className={cn("text-xs uppercase tracking-wider", muted)}>Estructura marcada</p>
            <p className={cn("mt-1 text-sm whitespace-pre-wrap", heading)}>
              {[...actLabels, ...sceneLabels]
                .sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)
                .map((l) => `${l.category === "act" ? "Acto" : "Escena"}: ${l.title} (p. ${l.page})`)
                .join(" · ")}
            </p>
          </div>
        )}
      </Section>

      <Section id="bible-cues" title={`Cues (${cues.length})`} print={print}>
        {cues.length === 0 ? (
          <Muted print={print}>No hay cues registrados.</Muted>
        ) : (
          <div className={cn("overflow-x-auto", print && "overflow-visible")}>
            <table className={tableClass}>
              <thead>
                <tr className={cn("border-b", print ? "border-slate-400" : "border-slate-700")}>
                  <th scope="col" className={th}>#</th>
                  <th scope="col" className={th}>ID</th>
                  <th scope="col" className={th}>Tipo</th>
                  <th scope="col" className={th}>Departamento</th>
                  <th scope="col" className={th}>Acto / escena</th>
                  {isDance && <th scope="col" className={th}>Timing</th>}
                  <th scope="col" className={th}>Descripción / pie</th>
                  <th scope="col" className={th}>Observaciones</th>
                  <th scope="col" className={th}>Estado</th>
                </tr>
              </thead>
              <tbody>
                {cues.map((cue, index) => (
                  <tr key={cue.id} className={cn("border-b align-top", print ? "border-slate-300" : "border-slate-800/70")}>
                    <td className={cn(td, "font-mono text-[11px]")}>{index + 1}</td>
                    <td className={cn(td, "font-mono font-semibold whitespace-nowrap")}>{cue.identifier || "—"}</td>
                    <td className={cn(td, "whitespace-nowrap")}>
                      <span className="font-semibold">{cue.type}</span>
                      {cue.type === "SIM" && cue.includedTypes?.length ? (
                        <span className={cn("block text-[11px]", muted)}>({cue.includedTypes.join(", ")})</span>
                      ) : null}
                    </td>
                    <td className={td}>{text(cue.department)}</td>
                    <td className={cn(td, "whitespace-nowrap")}>{joinScene(cue)}</td>
                    {isDance && <td className={cn(td, "whitespace-nowrap font-mono text-[11px]")}>{cueTimingText(cue, trackTitleById)}</td>}
                    <td className={td}>
                      <span className="whitespace-pre-wrap break-words">{text(cue.description)}</span>
                      {cue.pie?.trim() ? (
                        <span className={cn("mt-1 block whitespace-pre-wrap break-words text-[11px]", muted)}>
                          <span className="font-semibold">Pie: </span>{cue.pie}
                        </span>
                      ) : null}
                    </td>
                    <td className={cn(td, "whitespace-pre-wrap break-words")}>{text(cue.observations)}</td>
                    <td className={cn(td, "whitespace-nowrap")}>{cue.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {isDance && (
        <Section id="bible-tracks" title={`Pistas / tracks (${tracks.length})`} print={print}>
          {tracks.length === 0 ? (
            <Muted print={print}>No hay pistas registradas.</Muted>
          ) : (
            <div className={cn("overflow-x-auto", print && "overflow-visible")}>
              <table className={tableClass}>
                <thead>
                  <tr className={cn("border-b", print ? "border-slate-400" : "border-slate-700")}>
                    <th scope="col" className={th}>Orden</th>
                    <th scope="col" className={th}>Pista</th>
                    <th scope="col" className={th}>Inicio</th>
                    <th scope="col" className={th}>Duración</th>
                    <th scope="col" className={th}>Notas</th>
                  </tr>
                </thead>
                <tbody>
                  {[...tracks].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "es")).map((track) => (
                    <tr key={track.id} className={cn("border-b", print ? "border-slate-300" : "border-slate-800/70")}>
                      <td className={cn(td, "font-mono")}>{track.order}</td>
                      <td className={td}>{text(track.title)}</td>
                      <td className={cn(td, "font-mono whitespace-nowrap")}>
                        {typeof track.startAtMs === "number" ? formatClock(track.startAtMs) : "—"}
                      </td>
                      <td className={cn(td, "font-mono whitespace-nowrap")}>
                        {typeof track.durationMs === "number" ? formatClock(track.durationMs) : "—"}
                      </td>
                      <td className={cn(td, "whitespace-pre-wrap")}>{text(track.notes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {schedule && (
            <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
              <div>
                <dt className={cn("text-xs uppercase tracking-wider", muted)}>Duración total calculada</dt>
                <dd className={cn("font-mono font-semibold", heading)}>{formatClock(schedule.totals.totalMs)}</dd>
              </div>
              <div>
                <dt className={cn("text-xs uppercase tracking-wider", muted)}>Cues con tiempo</dt>
                <dd className={heading}>{schedule.timedCues.length}</dd>
              </div>
              <div>
                <dt className={cn("text-xs uppercase tracking-wider", muted)}>Cues sin tiempo</dt>
                <dd className={heading}>{schedule.untimedCues.length}</dd>
              </div>
            </dl>
          )}
        </Section>
      )}

      <Section id="bible-notes" title="Notas para montaje / traslado" print={print}>
        {(() => {
          const notes = (production.departments ?? [])
            .flatMap((dept) => (dept.notes ?? []).filter((n) => n.trim()).map((note) => ({ dept: dept.name, note })));
          if (notes.length === 0) {
            return <Muted print={print}>No hay notas de departamentos. Añade notas en la ficha del proyecto si hay indicaciones de montaje, traslado o reposición.</Muted>;
          }
          return (
            <ul className="space-y-2">
              {notes.map((item, i) => (
                <li key={`${item.dept}-${i}`} className={cn("text-sm", heading)}>
                  <span className={cn("font-semibold", muted)}>{item.dept}: </span>
                  <span className="whitespace-pre-wrap">{item.note}</span>
                </li>
              ))}
            </ul>
          );
        })()}
      </Section>

      <footer className={cn("border-t pt-3 text-[11px]", print ? "border-slate-300 text-slate-500" : "border-slate-800 text-slate-500")}>
        Biblia de producción · {production.title || "Sin título"} · generada el {formatDateTime(generatedAt)} · no incluye incidencias ni reportes de función.
      </footer>
    </div>
  );
}
