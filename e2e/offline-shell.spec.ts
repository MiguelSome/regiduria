import { expect, test } from "@playwright/test";

test("la PWA sirve el shell offline y registra el service worker", async ({ page }) => {
  await page.goto("/offline");
  await expect(page.getByRole("heading", { name: "No hay red disponible" })).toBeVisible();

  const manifest = await page.request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  expect(await manifest.text()).toContain("Regiduría");

  const serviceWorker = await page.request.get("/serwist/sw.js");
  expect(serviceWorker.ok()).toBe(true);
  const source = await serviceWorker.text();
  expect(source).toContain("/offline");

  const registered = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return Boolean(registration);
  });
  expect(registered).toBe(true);
});
