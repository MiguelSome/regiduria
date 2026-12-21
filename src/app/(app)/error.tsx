"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";

export default function AppSectionError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="rounded-2xl border border-rose-500/30 bg-slate-900/80 p-8 text-center">
      <AlertTriangle className="mx-auto h-10 w-10 text-rose-300" aria-hidden="true" />
      <h1 className="mt-4 text-xl font-semibold text-white">Esta pantalla no ha podido cargarse</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-300">
        El resto de la aplicación sigue disponible. Reintenta o vuelve a Inicio; no se ha borrado nada.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-sm font-medium text-cyan-100 hover:bg-cyan-500/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Reintentar
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          Inicio
        </Link>
      </div>
    </div>
  );
}
