import Link from "next/link";

import { LoginForm } from "@/components/auth/login-form";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getCurrentUser();

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl shadow-black/30">
        <div className="mb-6 space-y-2">
          <p className="text-xs uppercase tracking-[0.2em] text-cyan-300">Regiduría</p>
          <h1 className="text-2xl font-semibold text-white">Iniciar sesión</h1>
          <p className="text-sm text-slate-400">
            Accede con tu usuario o email para ver tus proyectos.
          </p>
        </div>

        {user ? (
          <div className="mb-6 space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
            <p className="text-sm text-emerald-100">
              Sesión activa como <span className="font-semibold">{user.username}</span>.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/"
                className="inline-flex items-center justify-center rounded-md border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-sm font-medium text-emerald-50 transition hover:bg-emerald-500/25"
              >
                Ir al programa
              </Link>
              <form action={logoutAction}>
                <Button type="submit" className="border-emerald-400/40 bg-emerald-500/15 text-emerald-50 hover:bg-emerald-500/25">
                  Cerrar sesión
                </Button>
              </form>
            </div>
          </div>
        ) : null}

        <LoginForm />
      </div>
    </div>
  );
}
