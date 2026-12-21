import Link from "next/link";

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-amber-300">Sin conexión</p>
        <h1 className="mt-3 text-2xl font-semibold text-white">No hay red disponible</h1>
        <p className="mt-3 text-sm leading-6 text-slate-300">
          Esta pantalla no estaba preparada para funcionar sin conexión. Vuelve a Inicio o abre el
          modo función si ya lo habías preparado antes de perder la red.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800"
          >
            Ir a Inicio
          </Link>
          {/* Una navegación completa deja que el service worker sirva el
              documento cacheado de /modo-funcion; el router de Next haría una
              petición RSC que falla sin red. */}
          <a
            href="/modo-funcion"
            className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-sm font-medium text-cyan-100 hover:bg-cyan-500/20"
          >
            Modo función
          </a>
        </div>
      </div>
    </main>
  );
}
