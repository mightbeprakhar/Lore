import { randomUUID } from "node:crypto";

/** The values the app sends when it saves an entry. */
export function entryValues(change: Record<string, unknown> = {}) {
  return {
    p_id: randomUUID(),
    p_entry_date: "2026-01-05",
    p_body: "Test text",
    p_written_at: "2026-01-05T10:00:00Z",
    p_revision: randomUUID(),
    p_base_revisions: [] as string[],
    ...change,
  };
}
