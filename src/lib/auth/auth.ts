import "server-only";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { cache } from "react";

import { prisma } from "@/lib/prisma";
import {
  clearSessionCookie,
  createSessionCookie,
  createSessionToken,
  getSessionExpiry,
  hashSessionToken,
  readSessionToken,
} from "@/lib/auth/session";

export type AuthUser = {
  id: string;
  email: string;
  username: string;
};

export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  try {
    const token = await readSessionToken();
    if (!token) return null;

    const tokenHash = hashSessionToken(token);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, email: true, username: true } } },
    });

    if (!session) return null;
    if (session.expiresAt <= new Date()) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      return null;
    }

    return session.user;
  } catch (error) {
    console.error("[auth] getCurrentUser", error);
    return null;
  }
});

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function authenticateUser(identifier: string, password: string): Promise<AuthUser | null> {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized || !password) return null;

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: normalized }, { username: normalized }],
    },
    select: { id: true, email: true, username: true, passwordHash: true },
  });

  if (!user) return null;
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return null;

  return { id: user.id, email: user.email, username: user.username };
}

export async function createUserSession(userId: string) {
  const token = createSessionToken();
  const tokenHash = hashSessionToken(token);
  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt: getSessionExpiry(),
    },
  });
  await createSessionCookie(token);
}

export async function deleteCurrentSession() {
  const token = await readSessionToken();
  if (token) {
    const tokenHash = hashSessionToken(token);
    await prisma.session.deleteMany({ where: { tokenHash } });
  }
  await clearSessionCookie();
}
