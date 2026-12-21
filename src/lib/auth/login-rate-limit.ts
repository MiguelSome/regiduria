/**
 * Reglas puras del limitador de intentos de login. Se aíslan del acceso a
 * datos para poder probarlas sin Postgres ni cabeceras HTTP.
 */
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export type LoginAttemptState = {
  count: number;
  windowStart: Date;
  lockedUntil: Date | null;
};

export function isLoginLocked(
  state: Pick<LoginAttemptState, "lockedUntil"> | null,
  now: Date,
): boolean {
  return Boolean(state?.lockedUntil && state.lockedUntil.getTime() > now.getTime());
}

/** Calcula el estado después de un fallo, reiniciando la ventana si expiró. */
export function evaluateFailedAttempt(
  existing: LoginAttemptState | null,
  now: Date,
): LoginAttemptState {
  const windowExpired = !existing
    || now.getTime() - existing.windowStart.getTime() >= LOGIN_WINDOW_MS;

  if (windowExpired) {
    return { count: 1, windowStart: now, lockedUntil: null };
  }

  const count = existing.count + 1;
  return {
    count,
    windowStart: existing.windowStart,
    lockedUntil: count >= LOGIN_MAX_ATTEMPTS
      ? new Date(now.getTime() + LOGIN_WINDOW_MS)
      : null,
  };
}
