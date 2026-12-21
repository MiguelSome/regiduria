"use client";

import { FileDown, FileText, Printer, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { ReportCreator } from "@/components/reports/report-creator";
import { Card } from "@/components/ui/card";
import {
  deletePerformance,
  getIncidents,
  getPerformances,
  getProductions,
  subscribeDataChanges,
} from "@/lib/data-service";
import { clearPerformanceSessionFor } from "@/lib/performance-session";
import type { Incident, Performance, Production } from "@/lib/types";
import { useUiStore } from "@/store/ui-store";

export default function ReportesPage() {
  const [performances, setPerformances] = useState<Performance[]>([]);
  const [productions, setProductions] = useState<Production[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const setActiveProjectId = useUiStore((state) => state.setSelectedProjectId);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [nextPerformances, nextProductions, nextIncidents] = await Promise.all([
          getPerformances(), getProductions(), getIncidents(),
        ]);
        if (!active) return;
        setPerformances(nextPerformances);
        setProductions(nextProductions);
        setIncidents(nextIncidents);
        setIsLoading(false);
        setLoadError(false);
      } catch {
        if (!active) return;
        setIsLoading(false);
        setLoadError(true);
      }
    };
    void load();
    const unsubscribe = subscribeDataChanges(() => { void load(); });
    return () => { active = false; unsubscribe(); };
  }, []);

  const handleDelete = async (performance: Performance): Promise<void> => {
    const isOpen = Boolean(performance.runReport && !performance.runReport.endedAt);
    const message = isOpen
      ? `La función "${performance.title}" todavía está abierta. Si la eliminas `
        + "perderás todo su progreso y no podrá reanudarse. ¿Eliminar de todas formas?"
      : `¿Eliminar el reporte de "${performance.title}" del ${performance.date}? `
        + "Esta acción no se puede deshacer.";
    if (!window.confirm(message)) return;

    setDeletingId(performance.id);
    setDeleteError(null);
    try {
      await deletePerformance(performance.id);
      clearPerformanceSessionFor(performance.productionId, performance.id);
      setPerformances((current) => current.filter((item) => item.id !== performance.id));
      if (openReportId === performance.id) setOpenReportId(null);
    } catch (error) {
      console.error(error);
      setDeleteError(`No se pudo eliminar el reporte de "${performance.title}".`);
    } finally {
      setDeletingId(null);
    }
  };

  const handleContinue = (performance: Performance): void => {
    // The operation screen shows the recovery panel for this production.
    setActiveProjectId(performance.productionId);
  };

  const productionsById = new Map(productions.map((production) => [production.id, production]));
  const sortedPerformances = performances.slice().reverse();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Documentación</p>
        <h1 className="mt-2 text-3xl font-semibold text-white">Reportes y tablillas</h1>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-slate-800 bg-slate-900/80">
          <div className="flex items-center gap-2 text-cyan-300">
            <FileText className="h-4 w-4" />
            <span className="text-xs uppercase tracking-[0.15em]">Funciones</span>
          </div>
          <p className="mt-4 text-xl font-semibold text-white">{sortedPerformances.length}</p>
          <p className="mt-2 text-sm text-slate-300">
            {sortedPerformances.length === 1 ? "Función registrada" : "Funciones registradas"} en total.
          </p>
        </Card>

        <Card className="border-slate-800 bg-slate-900/80">
          <div className="flex items-center gap-2 text-cyan-300">
            <RotateCcw className="h-4 w-4" />
            <span className="text-xs uppercase tracking-[0.15em]">En curso</span>
          </div>
          <p className="mt-4 text-xl font-semibold text-white">
            {sortedPerformances.filter((performance) => performance.runReport && !performance.runReport.endedAt).length}
          </p>
          <p className="mt-2 text-sm text-slate-300">
            {sortedPerformances.some((performance) => performance.runReport && !performance.runReport.endedAt) ? (
              <Link href="/modo-funcion" className="text-cyan-300 underline underline-offset-2">
                Continuar en modo función
              </Link>
            ) : (
              "Ninguna función abierta ahora mismo."
            )}
          </p>
        </Card>

        <Card className="border-slate-800 bg-slate-900/80">
          <div className="flex items-center gap-2 text-cyan-300">
            <FileDown className="h-4 w-4" />
            <span className="text-xs uppercase tracking-[0.15em]">Producciones</span>
          </div>
          <p className="mt-4 text-xl font-semibold text-white">
            {new Set(sortedPerformances.map((performance) => performance.productionId)).size}
          </p>
          <p className="mt-2 text-sm text-slate-300">
            <Link href="/proyectos" className="text-cyan-300 underline underline-offset-2">
              Gestionar proyectos
            </Link>{" "}
            y sus libretos.
          </p>
        </Card>
      </div>

      <section
        aria-labelledby="reportes-funciones-title"
        className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5"
      >
        <h2 id="reportes-funciones-title" className="text-lg font-semibold text-white">
          Funciones registradas
        </h2>
        {isLoading ? (
          <p role="status" className="mt-3 text-sm text-slate-300">Cargando funciones…</p>
        ) : loadError ? (
          <p role="alert" className="mt-3 text-sm text-amber-300">
            No se pudieron cargar las funciones registradas.
          </p>
        ) : sortedPerformances.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">No hay funciones registradas.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-800">
            {sortedPerformances.map((performance) => {
              const isOpen = Boolean(performance.runReport && !performance.runReport.endedAt);
              const isDance = performance.runReport?.mode === "show";
              return (
                <li key={performance.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-medium text-white">{performance.title}</p>
                      <p className="text-xs text-slate-400">
                        {performance.date} · {performance.time} · {isDance ? "Danza" : "Estándar"} ·{" "}
                        {isOpen ? "Abierta" : "Finalizada"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {isOpen && (
                        <span className="rounded-full border border-amber-600/60 px-2 py-0.5 text-xs text-amber-300">
                          En curso
                        </span>
                      )}
                      {isOpen && (
                        <Link
                          href="/modo-funcion"
                          onClick={() => handleContinue(performance)}
                          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-emerald-600/50 bg-emerald-500/10 px-3 py-2 text-sm font-medium text-emerald-200 outline-none hover:bg-emerald-500/20 focus-visible:ring-2 focus-visible:ring-emerald-400"
                        >
                          <RotateCcw className="h-4 w-4" />
                          Continuar función
                        </Link>
                      )}
                      {isDance && (
                        <Link
                          href={`/reportes/imprimir?performance=${encodeURIComponent(performance.id)}`}
                          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 outline-none hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-cyan-400"
                        >
                          <Printer className="h-4 w-4" />
                          Ver informe
                        </Link>
                      )}
                      <ReportCreator
                        performance={performance}
                        production={productionsById.get(performance.productionId)}
                        performances={performances}
                        incidents={incidents}
                        isOpen={openReportId === performance.id}
                        onOpenChange={(open) => setOpenReportId(open ? performance.id : null)}
                      />
                      <button
                        type="button"
                        onClick={() => void handleDelete(performance)}
                        disabled={deletingId === performance.id}
                        aria-label={`Eliminar el reporte de ${performance.title}`}
                        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-200 outline-none hover:bg-rose-500/20 disabled:cursor-wait disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                        {deletingId === performance.id ? "Eliminando…" : "Eliminar"}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {deleteError && (
          <p role="alert" className="mt-3 text-sm text-rose-300">{deleteError}</p>
        )}
      </section>
    </div>
  );
}
