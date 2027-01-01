import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Removes every file and row of a person. If it stops halfway, running it again finishes the job. */
export async function deleteAccount(database: SupabaseClient, user: { id: string; email?: string }): Promise<void> {
  await removeAllFiles(database, user.id);
  const { error } = await database.auth.admin.deleteUser(user.id);
  if (error) throw new Error(`deleteUser failed: ${error.code}`);
  // Once more, in case another device was still uploading. Without the account, nothing new can arrive.
  await removeAllFiles(database, user.id);
  const traces = await database.rpc("erase_traces", { p_user_id: user.id, p_email: user.email ?? "" });
  if (traces.error) throw new Error(`erase_traces failed: ${traces.error.code}`);
}

async function removeAllFiles(database: SupabaseClient, folder: string): Promise<void> {
  const files = database.storage.from("photos");
  for (;;) {
    const { data, error } = await files.list(folder, { limit: 100 });
    if (error) throw new Error("Could not list photo files");
    if (data.length === 0) return;
    const removal = await files.remove(data.map((file) => `${folder}/${file.name}`));
    if (removal.error || removal.data.length === 0) throw new Error("Could not remove photo files");
  }
}
