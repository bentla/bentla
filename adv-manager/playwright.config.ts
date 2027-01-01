import { defineConfig, devices } from "@playwright/test";

/** Parcours sur l'application compilée et la démonstration : npm run build && npm run seed && npm run test:e2e */
export default defineConfig({
  testDir: "tests/e2e", workers: 1, timeout: 30_000, expect: { timeout: 6_000 }, reporter: "list",
  use: { actionTimeout: 6_000, baseURL: "http://localhost:3000", locale: "fr-FR", timezoneId: "Europe/Paris", ...devices["Desktop Chrome"] },
  webServer: { command: "npm run start", url: "http://localhost:3000/api/health", reuseExistingServer: true, timeout: 60_000 },
});
