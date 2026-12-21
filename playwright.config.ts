import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

// Reuse the project env for AUTH_SECRET and any optional overrides, but force
// the E2E server against the local Postgres so tests never touch production.
loadEnvConfig(process.cwd());

const localDatabaseUrl =
  process.env.E2E_DATABASE_URL ??
  process.env.LOCAL_DATABASE_URL ??
  "postgresql://regiduria:regiduria@localhost:5433/regiduria?schema=public";

const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    // The whole point of Fase 6 is the service worker; never block it.
    serviceWorkers: "allow",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `npm run build && npm run start -- --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 420_000,
    env: {
      NODE_ENV: "production",
      DATABASE_URL: localDatabaseUrl,
      DIRECT_URL: localDatabaseUrl,
      E2E_DATABASE_URL: localDatabaseUrl,
      AUTH_SECRET: process.env.AUTH_SECRET ?? "e2e-regiduria-secret-do-not-use-in-production",
    },
  },
});
