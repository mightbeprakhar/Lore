import { execFileSync } from "node:child_process";
import { sql } from "./database";

/** Every table in the whole database, and every stored file, that mentions any of these texts. */
export async function findTraces(...texts: string[]): Promise<string[]> {
  const tables = await sql<{ name: string }>(
    `select format('%I.%I', n.nspname, c.relname) as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg_toast%'`,
  );
  const found: string[] = [];
  for (const { name } of tables) {
    const rows = await sql(`select 1 from ${name} t where exists (select 1 from unnest($1::text[]) x where strpos(t::text, x) > 0) limit 1`, [
      texts,
    ]);
    if (rows.length > 0) found.push(name);
  }
  for (const text of texts) {
    const files = execFileSync("docker", ["exec", "supabase_storage_lore", "find", "/", "-path", "/proc", "-prune", "-o", "-path", `*${text}*`, "-print"], {
      encoding: "utf8",
    });
    found.push(...files.split("\n").filter(Boolean));
  }
  return found;
}
