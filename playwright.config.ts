import { defineConfig } from "@playwright/test";

// Humo sobre la build de producción: que arranque sin errores y que el menú y
// el selector de zona estén donde se espera. No sustituye a mirar la app.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: false,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1280, height: 760 },
    locale: "es-ES",
    timezoneId: "UTC",
    trace: "off",
  },
  webServer: {
    command: "pnpm build && pnpm preview --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    timeout: 120_000,
    reuseExistingServer: true,
  },
});
