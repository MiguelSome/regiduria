"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { authenticateUser, createUserSession, deleteCurrentSession } from "@/lib/auth/auth";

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

  const user = await authenticateUser(parsed.data.identifier, parsed.data.password);
  if (!user) {
    return { error: "Usuario, email o contraseña incorrectos." };
  }

  await createUserSession(user.id);
  redirect("/");
}

export async function logoutAction() {
  await deleteCurrentSession();
  redirect("/login");
}
