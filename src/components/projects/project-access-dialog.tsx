"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Mail, ShieldCheck, Trash2, UserPlus, Users, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  getInvitations,
  getProductionMembers,
  inviteProductionMember,
  removeProductionMember,
  resendInvitation,
  revokeInvitation,
  updateProductionMember,
} from "@/lib/data-service";
import { DEPARTMENT_NAMES } from "@/lib/types";
import { useDialogFocus } from "@/lib/use-dialog-focus";
import type {
  DepartmentName,
  InvitationInfo,
  Production,
  ProductionMemberInfo,
} from "@/lib/types";

interface ProjectAccessDialogProps {
  production: Production;
  onClose: () => void;
}

export function ProjectAccessDialog({ production, onClose }: ProjectAccessDialogProps) {
  const [members, setMembers] = useState<ProductionMemberInfo[]>([]);
  const [invitations, setInvitations] = useState<InvitationInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [invitationUrl, setInvitationUrl] = useState<string | null>(null);
  const [isInviting, setIsInviting] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<
    | { kind: "member"; member: ProductionMemberInfo }
    | { kind: "invitation"; invitation: InvitationInfo }
    | null
  >(null);
  const panelRef = useDialogFocus<HTMLElement>();
  const [draft, setDraft] = useState<{ email: string; department: DepartmentName; canEdit: boolean }>({
    email: "",
    department: "Iluminación",
    canEdit: true,
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const load = useCallback(async () => {
    try {
      const [nextMembers, nextInvitations] = await Promise.all([
        getProductionMembers(production.id),
        getInvitations(production.id),
      ]);
      setMembers(nextMembers);
      setInvitations(nextInvitations);
      setError(null);
    } catch (loadError) {
      console.error(loadError);
      setError("No se pudieron cargar los accesos de la obra.");
    } finally {
      setIsLoading(false);
    }
  }, [production.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const handleInvite = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setInvitationUrl(null);
    setIsInviting(true);
    try {
      const result = await inviteProductionMember({
        productionId: production.id,
        email: draft.email.trim(),
        department: draft.department,
        canEdit: draft.canEdit,
      });
      setMembers((current) => [
        ...current.filter((member) => member.id !== result.member.id),
        result.member,
      ]);
      setDraft((current) => ({ ...current, email: "" }));
      if (result.emailSent) {
        setNotice(`Invitación enviada a ${result.member.email}.`);
      } else if (result.emailSkipped) {
        setNotice(`Sin proveedor de correo configurado. Acceso concedido a ${result.member.email}; comparte el enlace de abajo.`);
        setInvitationUrl(result.invitationUrl ?? null);
      } else {
        setNotice(`Acceso concedido a ${result.member.email}, pero el correo no se pudo enviar.`);
        setInvitationUrl(result.invitationUrl ?? null);
      }
      const nextInvitations = await getInvitations(production.id);
      setInvitations(nextInvitations);
    } catch (inviteError) {
      console.error(inviteError);
      setError(inviteError instanceof Error ? inviteError.message : "No se pudo invitar al usuario.");
    } finally {
      setIsInviting(false);
    }
  };

  const handleUpdate = async (
    member: ProductionMemberInfo,
    patch: { department?: DepartmentName; canEdit?: boolean },
  ) => {
    setError(null);
    try {
      const updated = await updateProductionMember({
        productionId: production.id,
        memberId: member.id,
        ...patch,
      });
      setMembers((current) => current.map((item) =>
        item.id === member.id
          ? { ...item, department: updated.department, canEdit: updated.canEdit }
          : item,
      ));
    } catch (updateError) {
      console.error(updateError);
      setError(updateError instanceof Error ? updateError.message : "No se pudo actualizar el acceso.");
    }
  };

  const handleRemove = async (member: ProductionMemberInfo) => {
    setPendingRemoval({ kind: "member", member });
  };

  const executeRemove = async (member: ProductionMemberInfo) => {
    setError(null);
    try {
      await removeProductionMember(production.id, member.id);
      setMembers((current) => current.filter((item) => item.id !== member.id));
      setPendingRemoval(null);
    } catch (removeError) {
      console.error(removeError);
      setError(removeError instanceof Error ? removeError.message : "No se pudo quitar el acceso.");
    }
  };

  const handleRevoke = async (invitation: InvitationInfo) => {
    setPendingRemoval({ kind: "invitation", invitation });
  };

  const executeRevoke = async (invitation: InvitationInfo) => {
    setError(null);
    try {
      await revokeInvitation(production.id, invitation.id);
      setInvitations((current) => current.filter((item) => item.id !== invitation.id));
      // Revocar una invitación pendiente también retira el acceso concedido.
      setMembers((current) => current.filter((member) => member.email !== invitation.email));
      setPendingRemoval(null);
    } catch (revokeError) {
      console.error(revokeError);
      setError(revokeError instanceof Error ? revokeError.message : "No se pudo revocar la invitación.");
    }
  };

  const handleResend = async (invitation: InvitationInfo) => {
    setError(null);
    setNotice(null);
    setInvitationUrl(null);
    try {
      const result = await resendInvitation(production.id, invitation.id);
      if (result.emailSent) {
        setNotice(`Invitación reenviada a ${invitation.email}.`);
      } else if (result.emailSkipped) {
        setNotice(`Sin proveedor de correo configurado. Comparte el nuevo enlace con ${invitation.email}.`);
        setInvitationUrl(result.invitationUrl ?? null);
      } else {
        setNotice(`No se pudo enviar el correo a ${invitation.email}. Comparte el enlace manualmente.`);
        setInvitationUrl(result.invitationUrl ?? null);
      }
      setInvitations(await getInvitations(production.id));
    } catch (resendError) {
      console.error(resendError);
      setError(resendError instanceof Error ? resendError.message : "No se pudo reenviar la invitación.");
    }
  };

  const copyInvitationUrl = async () => {
    if (!invitationUrl) return;
    try {
      await navigator.clipboard.writeText(invitationUrl);
      setNotice("Enlace copiado al portapapeles.");
    } catch {
      setError("No se pudo copiar el enlace. Cópialo manualmente.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-access-title"
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/50"
      >
        <header className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-cyan-500/10 p-2 text-cyan-300">
              <Users className="h-5 w-5" />
            </span>
            <div>
              <h2 id="project-access-title" className="font-semibold text-white">Accesos de la obra</h2>
              <p className="text-xs text-slate-400">{production.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar accesos"
            className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="space-y-6 overflow-y-auto px-5 py-4">
          {error ? (
            <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
              {notice}
            </p>
          ) : null}
          {invitationUrl ? (
            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
              <p className="text-xs text-amber-100">
                Enlace de invitación (caduca en 14 días). Compártelo solo con la persona invitada.
              </p>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={invitationUrl}
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
                />
                <Button type="button" onClick={() => void copyInvitationUrl()} className="border-slate-700 bg-slate-900">
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copiar
                </Button>
              </div>
            </div>
          ) : null}

          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-medium text-white">
              <UserPlus className="h-4 w-4 text-cyan-300" />
              Invitar a un usuario existente
            </h3>
            <p className="text-xs leading-5 text-slate-400">
              La cuenta debe estar creada desde terminal. Si el email no existe, la invitación se rechaza.
            </p>
            <form onSubmit={handleInvite} className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
              <label className="space-y-1.5 text-sm text-slate-300">
                <span className="sr-only">Email</span>
                <input
                  type="email"
                  required
                  value={draft.email}
                  onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))}
                  placeholder="persona@teatro.com"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-cyan-400"
                />
              </label>
              <label className="space-y-1.5 text-sm text-slate-300">
                <span className="sr-only">Departamento</span>
                <select
                  value={draft.department}
                  onChange={(event) => setDraft((current) => ({ ...current, department: event.target.value as DepartmentName }))}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-cyan-400"
                >
                  {DEPARTMENT_NAMES.map((department) => (
                    <option key={department} value={department}>{department}</option>
                  ))}
                </select>
              </label>
              <Button type="submit" disabled={isInviting} className="border-cyan-400/40 bg-cyan-400 text-slate-950 hover:border-cyan-300 hover:bg-cyan-300">
                <Mail className="mr-1.5 h-4 w-4" />
                {isInviting ? "Invitando…" : "Invitar"}
              </Button>
              <label className="flex items-center gap-2 text-xs text-slate-300 sm:col-span-3">
                <input
                  type="checkbox"
                  checked={draft.canEdit}
                  onChange={(event) => setDraft((current) => ({ ...current, canEdit: event.target.checked }))}
                  className="h-4 w-4 accent-cyan-400"
                />
                Puede editar los cues de su departamento
              </label>
            </form>
          </section>

          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-medium text-white">
              <ShieldCheck className="h-4 w-4 text-cyan-300" />
              Miembros con acceso
            </h3>
            {isLoading ? (
              <p className="text-sm text-slate-400">Cargando accesos…</p>
            ) : members.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-700 bg-slate-950/60 px-4 py-3 text-sm text-slate-400">
                Todavía no has compartido esta obra con nadie.
              </p>
            ) : (
              <ul className="space-y-2">
                {members.map((member) => (
                  <li key={member.id} className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-white">{member.username}</p>
                        <p className="truncate text-xs text-slate-400">{member.email}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRemove(member)}
                        aria-label={`Quitar acceso a ${member.username}`}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-200"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-2 text-xs text-slate-400">
                        Departamento
                        <select
                          value={member.department}
                          onChange={(event) => void handleUpdate(member, { department: event.target.value as DepartmentName })}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                        >
                          {DEPARTMENT_NAMES.map((department) => (
                            <option key={department} value={department}>{department}</option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-2 text-xs text-slate-400">
                        <input
                          type="checkbox"
                          checked={member.canEdit}
                          onChange={(event) => void handleUpdate(member, { canEdit: event.target.checked })}
                          className="h-4 w-4 accent-cyan-400"
                        />
                        Puede editar
                      </label>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {invitations.length > 0 ? (
            <section className="space-y-3">
              <h3 className="text-sm font-medium text-white">Invitaciones registradas</h3>
              <ul className="space-y-2">
                {invitations.map((invitation) => (
                  <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs">
                    <span className="min-w-0">
                      <span className="block truncate text-slate-200">{invitation.email}</span>
                      <span className="text-slate-500">
                        {invitation.department} · {invitation.acceptedAt ? "aceptada" : "pendiente"}
                      </span>
                    </span>
                    {invitation.acceptedAt ? (
                      <Check className="h-4 w-4 text-emerald-300" />
                    ) : (
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleResend(invitation)}
                          className="rounded-md px-2 py-1 text-cyan-200 hover:bg-cyan-500/10"
                        >
                          Reenviar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRevoke(invitation)}
                          className="rounded-md px-2 py-1 text-rose-200 hover:bg-rose-500/10"
                        >
                          Revocar
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </section>

      <ConfirmDialog
        open={pendingRemoval !== null}
        title={pendingRemoval?.kind === "invitation" ? "Revocar invitación" : "Quitar acceso"}
        description={
          pendingRemoval?.kind === "invitation"
            ? `Se revocará la invitación de ${pendingRemoval.invitation.email} y se retirará su acceso a esta obra.`
            : pendingRemoval?.kind === "member"
              ? `Se retirará el acceso de ${pendingRemoval.member.username} a esta obra. Sus cues no se borran.`
              : ""
        }
        confirmLabel={pendingRemoval?.kind === "invitation" ? "Revocar" : "Quitar acceso"}
        onCancel={() => setPendingRemoval(null)}
        onConfirm={() => {
          if (pendingRemoval?.kind === "member") void executeRemove(pendingRemoval.member);
          else if (pendingRemoval?.kind === "invitation") void executeRevoke(pendingRemoval.invitation);
        }}
      />
    </div>
  );
}
