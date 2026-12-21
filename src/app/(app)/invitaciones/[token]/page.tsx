import Link from "next/link";

import { acceptInvitationAction } from "@/app/(app)/invitaciones/[token]/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/auth";
import { hashInvitationToken } from "@/lib/invitations";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const statusMessages: Record<string, string> = {
  invalida: "Este enlace de invitación no es válido o ya fue revocado.",
  caducada: "Esta invitación ha caducado. Pide al regidor que te envíe otra.",
  "otra-cuenta": "Has iniciado sesión con una cuenta distinta a la invitada. Cierra sesión y entra con el email correcto.",
};

export default async function InvitationPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { token } = await params;
  const { estado } = await searchParams;
  const user = await getCurrentUser();
  const status = typeof estado === "string" ? estado : undefined;

  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash: hashInvitationToken(token) },
    include: { production: { select: { title: true, owner: { select: { username: true } } } } },
  });

  const expired = invitation ? invitation.expiresAt <= new Date() : false;
  const alreadyAccepted = Boolean(invitation?.acceptedAt);
  const emailMatches =
    Boolean(invitation && user) && invitation!.email.toLowerCase() === user!.email.toLowerCase();

  const problem = status
    ? statusMessages[status] ?? "No se pudo aceptar la invitación."
    : !invitation
      ? statusMessages.invalida
      : expired
        ? statusMessages.caducada
        : !emailMatches
          ? statusMessages["otra-cuenta"]
          : null;

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Invitación</p>
        <h1 className="mt-2 text-3xl font-semibold text-white">Acceso a un proyecto</h1>
      </div>

      <Card className="border-slate-800 bg-slate-900/80">
        {problem ? (
          <div className="space-y-4">
            <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {problem}
            </p>
            {invitation && !emailMatches ? (
              <p className="text-sm text-slate-400">
                La invitación es para <span className="text-slate-200">{invitation.email}</span>.
              </p>
            ) : null}
            <Link href="/proyectos" className="inline-flex text-sm text-cyan-300 underline underline-offset-4">
              Volver a proyectos
            </Link>
          </div>
        ) : alreadyAccepted ? (
          <div className="space-y-4">
            <p className="text-sm text-emerald-200">Esta invitación ya fue aceptada.</p>
            <Link
              href="/proyectos"
              className="inline-flex items-center justify-center rounded-md border border-cyan-400/40 bg-cyan-500/10 px-3 py-2 text-sm font-medium text-cyan-100"
            >
              Ir a proyectos
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-sm text-slate-300">
                <span className="font-semibold text-white">{invitation!.production.owner.username}</span> te ha
                dado acceso a <span className="font-semibold text-white">«{invitation!.production.title}»</span>.
              </p>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-cyan-100">
                  Departamento: {invitation!.department}
                </span>
                <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-300">
                  {invitation!.canEdit ? "Puede editar sus cues" : "Solo lectura"}
                </span>
              </div>
            </div>

            <form action={acceptInvitationAction}>
              <input type="hidden" name="token" value={token} />
              <Button type="submit" className="border-cyan-400/40 bg-cyan-400 text-slate-950 hover:border-cyan-300 hover:bg-cyan-300">
                Aceptar acceso
              </Button>
            </form>
          </div>
        )}
      </Card>
    </div>
  );
}
