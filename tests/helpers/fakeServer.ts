// Stands in for the saving functions in the database, with a connection that can be cut.
// tests/database/entries.test.ts checks the same rules on the real one.

interface Row {
  body: string;
  revision: string;
}

export class FakeServer {
  rows = new Map<string, Row>();
  connection: "up" | "down" | "answer-lost" = "up";
  calls = 0;
  /** Set this to answer something other than the usual, such as "locked". */
  forcedAnswer: string | null = null;
  reply: { body: string; revision: string; written_at: string } | null = null;

  rpc = async (_name: string, values: Record<string, unknown>) => {
    this.calls += 1;
    if (this.connection === "down") return offline;
    const data = this.forcedAnswer ?? this.save(values);
    return this.connection === "answer-lost" ? offline : { data, error: null, status: 200 };
  };

  // Just enough of a query for loading a reply.
  from = () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: this.reply, error: null, status: 200 }) }) }),
  });

  private save(values: Record<string, unknown>): string {
    const id = (values.p_id ?? values.p_letter_id) as string;
    const row = this.rows.get(id);
    const bases = [...(values.p_base_revisions as string[]), values.p_revision as string];
    if (row && !bases.includes(row.revision)) return "conflict";
    this.rows.set(id, { body: values.p_body as string, revision: values.p_revision as string });
    return "saved";
  }
}

const offline = { data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 };
