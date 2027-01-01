import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// Tests run on the built app, because that is what people will use.
// Run "npm run build" first.
export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  // The full browser, because the smaller headless one can't show notifications.
  use: { baseURL: "http://localhost:3000", ...devices["Pixel 7"], channel: "chromium" },
  webServer: {
    command: "npm start",
    url: "http://localhost:3000",
    reuseExistingServer: true,
  },
});
