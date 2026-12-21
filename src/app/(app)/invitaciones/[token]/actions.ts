"use server";

import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";
import { hashInvitationToken } from "@/lib/invitations";

export async function acceptInvitationAction(formData: FormData) {
  const token = String(formData.get("token") ?? "").trim();
  const back = `/invitaciones/${encodeURIComponent(token)}`;

  if (!token) redirect("/proyectos");

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(back)}`);

  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash: hashInvitationToken(token) },
  });

  if (!invitation) redirect(`${back}?estado=invalida`);
  if (invitation.acceptedAt) {
    // Ya fue aceptada: basta con entrar al proyecto si la pertenencia sigue viva.
    redirect("/proyectos");
  }
  if (invitation.expiresAt <= new Date()) {
    redirect(`${back}?estado=caducada`);
  }

  const account = await prisma.user.findUnique({
    where: { id: user.id },
    select: { email: true },
  });

  if (!account || account.email.toLowerCase() !== invitation.email.toLowerCase()) {
    redirect(`${back}?estado=otra-cuenta`);
  }

  await prisma.$transaction([
    prisma.productionMember.upsert({
      where: {
        productionId_userId: {
          productionId: invitation.productionId,
          userId: user.id,
        },
      },
      create: {
        productionId: invitation.productionId,
        userId: user.id,
        department: invitation.department,
        canEdit: invitation.canEdit,
      },
      update: {
        department: invitation.department,
        canEdit: invitation.canEdit,
      },
    }),
    prisma.invitation.update({
      where: { id: invitation.id },
      data: { acceptedAt: new Date() },
    }),
  ]);

  redirect("/proyectos");
}
