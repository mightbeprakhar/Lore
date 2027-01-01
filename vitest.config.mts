import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const alias = { "@": import.meta.dirname };

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "happy-dom" },
      },
      {
        resolve: { alias },
        test: { name: "database", include: ["tests/database/**/*.test.ts"], testTimeout: 20_000, hookTimeout: 30_000 },
      },
      {
        resolve: { alias },
        test: { name: "wait", include: ["tests/wait/**/*.test.ts"] },
      },
    ],
  },
});
