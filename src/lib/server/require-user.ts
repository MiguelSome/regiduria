import "server-only";

import { getCurrentUser } from "@/lib/auth/auth";

export async function requireCurrentUser() {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("No autenticado.");
  }
  return user;
}
