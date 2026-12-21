import "server-only";

import { createHash, randomBytes } from "node:crypto";

export const INVITATION_TTL_DAYS = 14;

export function createInvitationToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function getInvitationExpiry(from = new Date()): Date {
  return new Date(from.getTime() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export function getAppOrigin(request: Request): string {
  return process.env.APP_URL?.replace(/\/$/, "") ?? new URL(request.url).origin;
}

export function buildInvitationUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/invitaciones/${token}`;
}
