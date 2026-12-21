const pulse = "animate-pulse rounded bg-slate-800";

function Block({ className }: { className?: string }) {
  return <div className={className ? `${pulse} ${className}` : pulse} />;
}

/**
 * Esqueleto de carga compartido por las rutas principales. No conoce datos:
 * solo dibuja la forma aproximada de la pantalla para evitar saltos visuales.
 */
export function PageSkeleton({ variant = "cards" }: { variant?: "cards" | "list" | "show" }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <span className="sr-only">Cargando la sección…</span>
      <div className="space-y-3">
        <Block className="h-3 w-24" />
        <Block className="h-8 w-64 max-w-full" />
        <Block className="h-4 w-80 max-w-full" />
      </div>

      {variant === "cards" && (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <Block className="h-10 w-10 rounded-xl" />
              <Block className="mt-4 h-4 w-2/3" />
              <Block className="mt-3 h-3 w-full" />
              <Block className="mt-2 h-3 w-5/6" />
            </div>
          ))}
        </div>
      )}

      {variant === "list" && (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5">
          <Block className="h-5 w-48" />
          <div className="mt-4 space-y-3">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-3">
                <Block className="h-4 w-1/3" />
                <Block className="mt-2 h-3 w-2/3" />
              </div>
            ))}
          </div>
        </div>
      )}

      {variant === "show" && (
        <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5">
            <Block className="h-12 w-48" />
            <Block className="mt-4 h-4 w-3/4" />
            <Block className="mt-2 h-4 w-2/3" />
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                  <Block className="h-4 w-1/2" />
                  <Block className="mt-2 h-3 w-2/3" />
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5">
            <Block className="h-6 w-32" />
            <Block className="mt-4 h-10 w-full" />
            <Block className="mt-3 h-10 w-full" />
            <Block className="mt-3 h-24 w-full" />
          </div>
        </div>
      )}
    </div>
  );
}
