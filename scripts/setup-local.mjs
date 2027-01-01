// Writes .env.local for local Supabase. Never overwrites a file that exists.
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { generateVAPIDKeys } from "web-push";

if (existsSync(".env.local")) {
  console.log(".env.local already exists, so nothing was changed.");
  process.exit(0);
}

let status;
try {
  const output = execFileSync("npx", ["supabase", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    shell: process.platform === "win32",
  });
  status = JSON.parse(output);
} catch {
  console.error("Local Supabase isn't running. Start it with: npx supabase start");
  process.exit(1);
}

const vapid = generateVAPIDKeys();
const lines = [
  "# Made by npm run setup:local. These values only work on this computer.",
  `NEXT_PUBLIC_SUPABASE_URL=${status.API_URL}`,
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${status.PUBLISHABLE_KEY}`,
  `SUPABASE_SECRET_KEY=${status.SECRET_KEY}`,
  "NEXT_PUBLIC_TWO_MINUTE_LETTERS=true",
  "APP_URL=http://localhost:3000",
  "JOB_SECRET=local-development-only", // The same value as in supabase/seed.sql.
  "SMTP_HOST=127.0.0.1",
  "SMTP_PORT=54325",
  "EMAIL_FROM=lore@example.com",
  `NEXT_PUBLIC_VAPID_PUBLIC_KEY=${vapid.publicKey}`,
  `VAPID_PRIVATE_KEY=${vapid.privateKey}`,
  "VAPID_SUBJECT=mailto:lore@example.com",
];
writeFileSync(".env.local", lines.join("\n") + "\n", { mode: 0o600 });
console.log("Wrote .env.local");
