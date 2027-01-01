import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test("no secret ends up in the files sent to browsers", () => {
  const secrets = ["SUPABASE_SECRET_KEY", "VAPID_PRIVATE_KEY", "JOB_SECRET"];
  const files = readdirSync(".next/static", { recursive: true, withFileTypes: true }).filter((file) => file.isFile());
  expect(files.length).toBeGreaterThan(5);
  for (const file of files) {
    const text = readFileSync(join(file.parentPath, file.name), "utf8");
    for (const name of secrets) {
      expect(text.includes(process.env[name]!), `${name} in ${file.name}`).toBe(false);
      expect(text.includes(name), `the name ${name} in ${file.name}`).toBe(false);
    }
  }
});
