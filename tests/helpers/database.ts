// A direct line to the local database, for setting up and checking tests.
import { Pool } from "pg";

const pool = new Pool({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  max: 3,
  allowExitOnIdle: true,
});

export async function sql<Row = Record<string, unknown>>(text: string, values: unknown[] = []): Promise<Row[]> {
  return (await pool.query(text, values)).rows as Row[];
}
