import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
      <main className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center">
        <p className="font-mono text-sm tracking-[0.3em] text-cyan-300">404</p>
        <h1 className="mt-3 text-2xl font-semibold text-white">Página no encontrada</h1>
        <p className="mt-2 text-sm text-slate-300">
          La dirección no existe o el enlace ha caducado.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-sm font-medium text-cyan-100 hover:bg-cyan-500/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
        >
          Volver al inicio
        </Link>
      </main>
    </div>
  );
}
