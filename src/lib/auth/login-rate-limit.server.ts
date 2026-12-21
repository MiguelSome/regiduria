import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";

import {
  LOGIN_WINDOW_MS,
  evaluateFailedAttempt,
  isLoginLocked,
} from "@/lib/auth/login-rate-limit";
import { prisma } from "@/lib/prisma";

/** Ventana de limpieza de intentos antiguos: no necesitamos conservarlos más. */
const STALE_ATTEMPT_MS = 24 * 60 * 60 * 1000;

/** Clave opaca (ip + identifier) para no guardar datos personales en claro. */
export async function buildLoginAttemptKey(identifier: string): Promise<string> {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim()
    || requestHeaders.get("x-real-ip")?.trim()
    || "local";
  const normalized = identifier.trim().toLowerCase();

  return createHash("sha256").update(`${ip}|${normalized}`).digest("hex");
}

export async function getLoginBlock(key: string): Promise<{ blocked: boolean; retryAfterSeconds: number }> {
  const attempt = await prisma.loginAttempt.findUnique({ where: { key } });
  const now = new Date();

  if (!attempt || !isLoginLocked(attempt, now) || !attempt.lockedUntil) {
    return { blocked: false, retryAfterSeconds: 0 };
  }

  return {
    blocked: true,
    retryAfterSeconds: Math.max(1, Math.ceil((attempt.lockedUntil.getTime() - now.getTime()) / 1000)),
  };
}

export async function recordLoginFailure(key: string): Promise<void> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - STALE_ATTEMPT_MS);

  await prisma.$transaction(async (tx) => {
    await tx.loginAttempt.deleteMany({ where: { updatedAt: { lt: staleBefore } } });

    const existing = await tx.loginAttempt.findUnique({ where: { key } });
    const next = evaluateFailedAttempt(existing, now);

    if (!existing) {
      await tx.loginAttempt.create({
        data: {
          key,
          count: next.count,
          windowStart: next.windowStart,
          lockedUntil: next.lockedUntil,
        },
      });
      return;
    }

    await tx.loginAttempt.update({
      where: { key },
      data: {
        count: next.count,
        windowStart: next.windowStart,
        lockedUntil: next.lockedUntil,
      },
    });
  });
}

export async function clearLoginAttempts(key: string): Promise<void> {
  await prisma.loginAttempt.deleteMany({ where: { key } });
}

export { LOGIN_WINDOW_MS };
