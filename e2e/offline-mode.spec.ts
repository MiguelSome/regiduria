import { expect, test, type BrowserContext } from "@playwright/test";
import { SignJWT } from "jose";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Client } from "pg";

const databaseUrl =
  process.env.E2E_DATABASE_URL ??
  process.env.LOCAL_DATABASE_URL ??
  "postgresql://regiduria:regiduria@localhost:5433/regiduria?schema=public";
const authSecret = process.env.AUTH_SECRET ?? "e2e-regiduria-secret-do-not-use-in-production";
const baseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${process.env.E2E_PORT ?? 3100}`;
const userEmail = "offline-e2e@regiduria.local";
const productionTitle = "Offline E2E";

let db: Client | null = null;
let setupError: Error | null = null;
let sessionToken = "";
let userId = "";
let productionId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  try {
    db = new Client({ connectionString: databaseUrl });
    await db.connect();

    const user = await db.query<{ id: string }>(
      `INSERT INTO "User" (id, email, username, "passwordHash", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, now(), now())
       ON CONFLICT (email) DO UPDATE SET "updatedAt" = now()
       RETURNING id`,
      [randomUUID(), userEmail, "offline-e2e", "not-used"],
    );
    userId = user.rows[0].id;

    // A clean production per run keeps the recovery panel deterministic.
    await db.query(
      `DELETE FROM "Production" WHERE "ownerId" = $1 AND title = $2`,
      [userId, productionTitle],
    );
    productionId = randomUUID();
    await db.query(
      `INSERT INTO "Production" (id, "ownerId", title, mode, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, 'standard', now(), now())`,
      [productionId, userId, productionTitle],
    );
    for (const order of [1, 2, 3]) {
      await db.query(
        `INSERT INTO "Cue"
           (id, "productionId", identifier, type, description, department, status,
            "executionState", "order", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 'SIM', $4, 'Regiduría', 'Preparado', 'Preparacion', $5, now(), now())`,
        [randomUUID(), productionId, `Q${order}`, `Cue de prueba ${order}`, order],
      );
    }

    const token = randomBytes(32).toString("hex");
    await db.query(
      `INSERT INTO "Session" (id, "tokenHash", "userId", "expiresAt", "createdAt")
       VALUES ($1, $2, $3, now() + interval '2 hours', now())`,
      [randomUUID(), createHash("sha256").update(token).digest("hex"), userId],
    );
    sessionToken = await new SignJWT({ token })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("2h")
      .sign(new TextEncoder().encode(authSecret));
  } catch (error) {
    setupError = error as Error;
  }
});

test.afterAll(async () => {
  if (!db) return;
  try {
    if (userId) {
      await db.query(
        `DELETE FROM "Production" WHERE "ownerId" = $1 AND title = $2`,
        [userId, productionTitle],
      );
      await db.query(`DELETE FROM "Session" WHERE "userId" = $1`, [userId]);
      await db.query(`DELETE FROM "User" WHERE id = $1`, [userId]);
    }
  } finally {
    await db.end();
  }
});

async function authenticate(context: BrowserContext) {
  await context.addCookies([
    {
      name: "regiduria_session",
      value: sessionToken,
      url: baseURL,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}

/**
 * Waits until the service worker controls the page and the current document
 * was fetched through it. The first load happens before the worker exists, so
 * the navigation has to be repeated once for the SW to cache the shell.
 */
async function waitForServiceWorker(page: import("@playwright/test").Page) {
  const isControlled = () =>
    page.evaluate(() => Boolean(navigator.serviceWorker?.controller));

  if (!(await isControlled())) {
    await page.waitForFunction(
      () => Boolean(navigator.serviceWorker?.controller),
      undefined,
      { timeout: 10_000 },
    ).catch(() => undefined);
  }
  if (!(await isControlled())) {
    await page.reload();
    await page.waitForFunction(
      () => Boolean(navigator.serviceWorker?.controller),
      undefined,
      { timeout: 15_000 },
    );
  }

  // Controlled navigation: this stores `/modo-funcion` in the SW cache.
  await page.reload();
  await page.waitForLoadState("load");
}

test("prepara la función, opera sin red, recarga y sincroniza al reconectar", async ({
  context,
  page,
}) => {
  test.skip(Boolean(setupError), `Postgres local no disponible: ${setupError?.message ?? ""}`);
  test.setTimeout(240_000);

  await authenticate(context);
  await page.goto("/modo-funcion");

  await expect(page.getByRole("heading", { name: productionTitle })).toBeVisible();
  await waitForServiceWorker(page);

  // 1. Preparar la función sin conexión.
  await page.getByRole("button", { name: /Preparar sin conexión|Actualizar descarga/ }).click();
  await expect(page.getByText(/Preparada el/)).toBeVisible();

  // 2. Iniciar y lanzar la primera cue con red.
  await page.getByRole("button", { name: "Iniciar función" }).click();
  await expect(page.getByText("En curso").first()).toBeVisible();
  await page.getByRole("button", { name: /cue Q1/i }).first().click();

  // 3. Cortar la red y seguir operando: cue, incidencia y pausa.
  await context.setOffline(true);
  await expect(page.getByRole("status").filter({ hasText: "Sin conexión" }).first()).toBeVisible();
  await page.getByRole("button", { name: /cue Q2/i }).first().click();
  await expect(page.getByText(/se guarda en este dispositivo/)).toBeVisible();

  await page.getByRole("button", { name: "Incidencia rápida" }).click();
  await page
    .getByPlaceholder("Describe brevemente lo ocurrido")
    .fill("Pausa de luces fuera de tiempo");
  await page.getByRole("button", { name: "Guardar incidencia" }).click();
  await expect(page.getByText("Incidencia guardada para el reporte.")).toBeVisible();

  await page.getByRole("button", { name: "Pausar función" }).click();
  await expect(page.getByText("En pausa", { exact: true })).toBeVisible();

  // 4. Recargar en offline: el service worker sirve el shell y la sesión local
  //    permite reanudar la función preparada.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Función sin cerrar" })).toBeVisible();
  await page.getByRole("button", { name: "Reanudar" }).first().click();
  await expect(page.getByText("En pausa", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reanudar función" }).click();
  await expect(page.getByText("En curso").first()).toBeVisible();

  // 5. Cerrar la función sin red: queda en la cola de sincronización.
  await page.getByRole("button", { name: "Finalizar función" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: /se guarda en este dispositivo/ }),
  ).toBeVisible();

  // 6. Reconectar: la cola se envía sola y el registro llega a la base.
  await context.setOffline(false);
  await expect(page.getByText("Todo sincronizado con el servidor.")).toBeVisible({
    timeout: 45_000,
  });

  // 7. El registro sincronizado aparece en /reportes como función finalizada.
  await page.goto("/reportes");
  await expect(
    page.getByRole("listitem")
      .filter({ hasText: productionTitle })
      .filter({ hasText: "Finalizada" })
      .first(),
  ).toBeVisible();

  await expect
    .poll(async () => {
      if (!db) return 0;
      const result = await db.query<{ runReport: { endedAt?: string } | null }>(
        `SELECT "runReport" FROM "Performance" WHERE "productionId" = $1`,
        [productionId],
      );
      return result.rows.filter((item) => Boolean(item.runReport?.endedAt)).length;
    }, { timeout: 30_000 })
    .toBeGreaterThan(0);
});

test("sin preparación previa, offline muestra un mensaje claro", async ({ context, page }) => {
  test.skip(Boolean(setupError), `Postgres local no disponible: ${setupError?.message ?? ""}`);

  await authenticate(context);
  await page.goto("/modo-funcion");
  await expect(page.getByRole("heading", { name: productionTitle })).toBeVisible();
  await waitForServiceWorker(page);

  // Este test usa un contexto nuevo: no hay paquete preparado en IndexedDB.
  await context.setOffline(true);
  await page.reload();

  await expect(
    page.getByText(/Sin conexión y sin preparación previa|No hay red disponible/),
  ).toBeVisible({ timeout: 20_000 });
});
