import { describe, expect, it } from "vitest";

import {
  LOGIN_MAX_ATTEMPTS,
  LOGIN_WINDOW_MS,
  evaluateFailedAttempt,
  isLoginLocked,
} from "@/lib/auth/login-rate-limit";

const now = new Date("2026-12-10T12:00:00.000Z");

describe("limitador de intentos de login", () => {
  it("el primer fallo abre la ventana sin bloquear", () => {
    expect(evaluateFailedAttempt(null, now)).toEqual({
      count: 1,
      windowStart: now,
      lockedUntil: null,
    });
  });

  it("acumula fallos dentro de la ventana", () => {
    const state = evaluateFailedAttempt(
      { count: 2, windowStart: now, lockedUntil: null },
      new Date(now.getTime() + 60_000),
    );
    expect(state.count).toBe(3);
    expect(state.windowStart).toEqual(now);
    expect(state.lockedUntil).toBeNull();
  });

  it("bloquea al alcanzar el máximo de fallos", () => {
    const state = evaluateFailedAttempt(
      { count: LOGIN_MAX_ATTEMPTS - 1, windowStart: now, lockedUntil: null },
      now,
    );
    expect(state.count).toBe(LOGIN_MAX_ATTEMPTS);
    expect(state.lockedUntil).toEqual(new Date(now.getTime() + LOGIN_WINDOW_MS));
  });

  it("reinicia la ventana cuando ha expirado", () => {
    const previous = {
      count: LOGIN_MAX_ATTEMPTS,
      windowStart: new Date(now.getTime() - LOGIN_WINDOW_MS),
      lockedUntil: new Date(now.getTime() - 1),
    };
    expect(evaluateFailedAttempt(previous, now)).toEqual({
      count: 1,
      windowStart: now,
      lockedUntil: null,
    });
  });

  it("detecta si sigue bloqueado", () => {
    expect(isLoginLocked({ lockedUntil: new Date(now.getTime() + 1) }, now)).toBe(true);
    expect(isLoginLocked({ lockedUntil: now }, now)).toBe(false);
    expect(isLoginLocked({ lockedUntil: null }, now)).toBe(false);
    expect(isLoginLocked(null, now)).toBe(false);
  });
});
