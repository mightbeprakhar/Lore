// Writes .env.local for local Supabase. Never overwrites a file that exists.
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";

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

const lines = [
  "# Made by npm run setup:local. These values only work on this computer.",
  `NEXT_PUBLIC_SUPABASE_URL=${status.API_URL}`,
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${status.PUBLISHABLE_KEY}`,
  `SUPABASE_SECRET_KEY=${status.SECRET_KEY}`,
  "NEXT_PUBLIC_TWO_MINUTE_LETTERS=true",
];
writeFileSync(".env.local", lines.join("\n") + "\n", { mode: 0o600 });
console.log("Wrote .env.local");
