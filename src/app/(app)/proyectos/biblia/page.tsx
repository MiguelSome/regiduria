"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { ProductionBible } from "@/components/projects/production-bible";
import { orderCues } from "@/lib/cue-order";
import {
  getCuesByProduction,
  getDanceTracks,
  getProduction,
  getScriptDocumentMetadata,
  getScriptLabels,
} from "@/lib/data-service";
import { buildSchedule } from "@/lib/dance/schedule";
import type { Cue, DanceTrack, Production, ScriptDocument, ScriptLabel } from "@/lib/types";

type State =
  | { id: string; status: "ready"; production: Production; cues: Cue[]; tracks: DanceTrack[]; labels: ScriptLabel[]; document: Omit<ScriptDocument, "pdfData"> | null; generatedAt: string }
  | { id: string; status: "error"; message: string };

function MessageSheet({ message }: { message: string }) {
  return (
    <div id="print-sheet" data-paper className="bg-white p-6 text-slate-900">
      <p className="text-sm">{message}</p>
    </div>
  );
}

function BibliaContent() {
  const searchParams = useSearchParams();
  const productionId = searchParams.get("production");
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    if (!productionId) return;
    let cancelled = false;
    void (async () => {
      try {
        const production = await getProduction(productionId);
        if (!production) {
          if (!cancelled) setState({ id: productionId, status: "error", message: "No se encontró la producción solicitada." });
          return;
        }
        const [cues, tracks, document] = await Promise.all([
          getCuesByProduction(productionId),
          getDanceTracks(productionId),
          getScriptDocumentMetadata(productionId),
        ]);
        const labels = document ? await getScriptLabels(document.id) : [];
        if (production.access?.role !== "owner") {
          if (!cancelled) {
            setState({
              id: productionId,
              status: "error",
              message: "Solo el regidor (propietario) puede exportar la biblia de esta producción.",
            });
          }
          return;
        }
        const ordered = orderCues(cues, labels, production);
        if (!cancelled) {
          setState({
            id: productionId,
            status: "ready",
            production,
            cues: ordered,
            tracks,
            labels,
            document,
            generatedAt: new Date().toISOString(),
          });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        const denied = message.toLowerCase().includes("permiso") || message.toLowerCase().includes("propietario");
        if (!cancelled) {
          setState({
            id: productionId,
            status: "error",
            message: denied
              ? "Solo el regidor (propietario) puede exportar la biblia de esta producción."
              : "No se pudo cargar la biblia. Comprueba tu conexión e inténtalo de nuevo.",
          });
        }
      }
    })();
    return () => { cancelled = true; };
  }, [productionId]);

  if (!productionId) return <MessageSheet message="No se indicó la producción que se quiere exportar." />;
  if (!state || state.id !== productionId) return <MessageSheet message="Cargando biblia de producción…" />;
  if (state.status === "error") return <MessageSheet message={state.message} />;

  const schedule = state.production.mode === "dance"
    ? buildSchedule({ tracks: state.tracks, cues: state.cues, now: Date.parse(state.generatedAt) })
    : null;

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
        <div>
          <p className="text-sm font-medium text-white">Biblia de producción</p>
          <p className="text-xs text-slate-400">Revisa el contenido y usa Imprimir / Guardar como PDF. No incluye incidencias ni reportes.</p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-500/20"
        >
          Imprimir / Guardar PDF
        </button>
      </div>
      <ProductionBible
        production={state.production}
        cues={state.cues}
        tracks={state.tracks}
        labels={state.labels}
        document={state.document}
        schedule={schedule}
        generatedAt={state.generatedAt}
        print
      />
    </div>
  );
}

export default function BibliaPage() {
  return (
    <Suspense fallback={<MessageSheet message="Cargando biblia de producción…" />}>
      <BibliaContent />
    </Suspense>
  );
}
