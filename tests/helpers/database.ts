// A direct line to the local database, for setting up and checking tests.
import { Pool } from "pg";

const pool = new Pool({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  max: 3,
  allowExitOnIdle: true,
});

/** Runs queries as a logged-in person, then undoes everything they did. */
export async function tryAs(userId: string, prepare: string, text: string, values: unknown[]): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(prepare);
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId })]);
    await client.query("set local role authenticated");
    await client.query(text, values);
  } finally {
    await client.query("rollback");
    client.release();
  }
}

export async function sql<Row = Record<string, unknown>>(text: string, values: unknown[] = []): Promise<Row[]> {
  return (await pool.query(text, values)).rows as Row[];
}
