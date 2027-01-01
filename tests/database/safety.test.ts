// Rules that must hold for every table, including ones added later.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { sql } from "../helpers/database";
import { entryValues } from "../helpers/entries";

let ana: TestAccount;
beforeAll(async () => {
  ana = await createAccount();
});
afterAll(() => removeAccounts(ana));

test("row level security is on for every table", async () => {
  const open = await sql(
    `select relname from pg_class join pg_namespace n on n.oid = relnamespace
     where nspname in ('public', 'private') and relkind in ('r', 'p') and not relrowsecurity`,
  );
  expect(open).toEqual([]);
});

test("visitors who aren't logged in can't use any table or function", async () => {
  const tables = await sql(
    `select relname from pg_class join pg_namespace n on n.oid = relnamespace
     where nspname = 'public' and relkind in ('r', 'p', 'v')
       and has_table_privilege('anon', pg_class.oid, 'select, insert, update, delete')`,
  );
  const functions = await sql(
    `select proname from pg_proc join pg_namespace n on n.oid = pronamespace
     where nspname in ('public', 'private') and has_function_privilege('anon', pg_proc.oid, 'execute')`,
  );
  expect(tables).toEqual([]);
  expect(functions).toEqual([]);
});

test("text never reaches the server logs, even when saving fails", async () => {
  const secret = `canary-${randomUUID()}`;
  await ana.api.rpc("save_entry", entryValues({ p_body: secret }));
  await ana.api.rpc("save_entry", entryValues({ p_body: secret, p_entry_date: "2999-01-01" }));
  await ana.api.rpc("save_entry", entryValues({ p_body: secret, p_entry_date: null }));
  await ana.api.rpc("save_entry", entryValues({ p_body: secret, p_revision: null }));
  await ana.api.rpc("save_entry", entryValues({ p_body: secret + "x".repeat(1_000_001) }));
  await ana.api.from("entries").insert({ id: randomUUID(), body: secret, entry_date: "2026-01-01", revision: null });
  const letter = { p_id: randomUUID(), p_body: secret, p_revision: randomUUID(), p_base_revisions: [] };
  await ana.api.rpc("save_letter", letter);
  await ana.api.rpc("save_letter", { ...letter, p_revision: null });
  await ana.api.rpc("lock_letter", { p_id: letter.p_id, p_revision: letter.p_revision, p_choice: "nonsense" });
  await ana.api.rpc("lock_letter", { p_id: letter.p_id, p_revision: letter.p_revision, p_choice: "week" });
  await ana.api.rpc("save_letter", { ...letter, p_revision: randomUUID() });
  const reply = { p_letter_id: letter.p_id, p_body: secret, p_written_at: null, p_revision: randomUUID() };
  await ana.api.rpc("save_reply", { ...reply, p_base_revisions: [] });
  await new Promise((done) => setTimeout(done, 500));
  expect(containersMentioning(secret)).toEqual([]);
});

function containersMentioning(text: string): string[] {
  const names = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" })
    .split("\n")
    .filter((name) => name.startsWith("supabase_") && name.endsWith("_lore"));
  expect(names.length).toBeGreaterThan(3);
  return names.filter((name) =>
    execFileSync("sh", ["-c", `docker logs --since 2m "$1" 2>&1`, "sh", name], {
      encoding: "utf8",
      maxBuffer: 200 * 1024 * 1024,
    }).includes(text),
  );
}
