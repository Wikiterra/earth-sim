import { expect, test } from "@playwright/test";

test("arranca sin errores y el selector de zona no ofrece desfases fijos", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto("/");
  await expect(page.locator("#boot")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator("#canvas-host canvas").first()).toBeVisible();

  await page.goto("/?lang=en");
  await expect(page.locator("#boot")).toHaveCount(0, { timeout: 15_000 });
  const options = await page.locator("select.date-zone option").evaluateAll((els) => els.map((el) => (el as HTMLOptionElement).value));
  expect(options).toContain("UTC");
  expect(options).toContain("local");
  expect(options).toContain("Europe/Madrid");
  expect(options.filter((value) => /^UTC[+-]/.test(value))).toEqual([]);
  expect(errors).toEqual([]);
});

test("si falla la carga, el aviso lo dice en vez de quedarse girando", async ({ page }) => {
  await page.route("**/assets/*.json", (route) => route.abort());
  await page.goto("/?lang=en");
  const boot = page.locator("#boot");
  await expect(boot).toHaveClass(/error/, { timeout: 15_000 });
  await expect(boot).toContainText(/load/i);
});

test("en móvil el menú abre la hoja", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?lang=es");
  await expect(page.locator("#boot")).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("button", { name: "Menú" }).click();
  const menu = page.locator(".compact-menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByText("Capas", { exact: true }).first()).toBeVisible();
});
