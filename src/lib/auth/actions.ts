"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { authenticateUser, createUserSession, deleteCurrentSession } from "@/lib/auth/auth";
import {
  buildLoginAttemptKey,
  clearLoginAttempts,
  getLoginBlock,
  recordLoginFailure,
} from "@/lib/auth/login-rate-limit.server";

const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Introduce tu usuario o email."),
  password: z.string().min(1, "Introduce tu contraseña."),
});

export type LoginState = {
  error?: string;
};

export async function loginAction(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos de acceso inválidos." };
  }

  const attemptKey = await buildLoginAttemptKey(parsed.data.identifier);
  const block = await getLoginBlock(attemptKey);
  if (block.blocked) {
    const minutes = Math.max(1, Math.ceil(block.retryAfterSeconds / 60));
    return {
      error: `Demasiados intentos fallidos. Vuelve a intentarlo en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`,
    };
  }

  const user = await authenticateUser(parsed.data.identifier, parsed.data.password);
  if (!user) {
    await recordLoginFailure(attemptKey);
    return { error: "Usuario, email o contraseña incorrectos." };
  }

  await clearLoginAttempts(attemptKey);
  await createUserSession(user.id);

  const requestedNext = formData.get("next");
  const next =
    typeof requestedNext === "string" && requestedNext.startsWith("/") && !requestedNext.startsWith("//")
      ? requestedNext
      : "/";

  redirect(next);
}

export async function logoutAction() {
  await deleteCurrentSession();
  redirect("/login");
}
