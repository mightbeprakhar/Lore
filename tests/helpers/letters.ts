import { randomUUID } from "node:crypto";
import type { TestAccount } from "./accounts";
import { sql } from "./database";

export async function saveDraft(account: TestAccount, body = "Dear me") {
  const id = randomUUID();
  const revision = randomUUID();
  const { data, error } = await account.api.rpc("save_letter", {
    p_id: id,
    p_body: body,
    p_revision: revision,
    p_base_revisions: [],
  });
  if (error || data !== "saved") throw new Error(`Draft not saved: ${error?.message ?? data}`);
  return { id, revision };
}

export async function lockNew(account: TestAccount, choice: Record<string, unknown>, body?: string): Promise<string> {
  const { id, revision } = await saveDraft(account, body);
  const { error } = await account.api.rpc("lock_letter", { p_id: id, p_revision: revision, ...choice });
  if (error) throw new Error(error.message);
  return id;
}

/** Pretends the open date has come, by moving it into the past. */
export async function openNow(id: string): Promise<void> {
  await sql("update letter_contents set open_at = now() - interval '1 second' where letter_id = $1", [id]);
}
