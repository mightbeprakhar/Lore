import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Deletes the files of photos whose rows are gone. Files already deleted are no problem. */
export async function removeLeftoverFiles(database: SupabaseClient): Promise<number> {
  const { data, error } = await database.rpc("list_files_to_remove");
  if (error) throw new Error(`list_files_to_remove failed: ${error.code}`);
  const paths = data as string[];
  if (paths.length === 0) return 0;
  const removal = await database.storage.from("photos").remove(paths);
  if (removal.error) throw new Error("Could not remove photo files");
  await database.rpc("forget_removed_files", { p_paths: paths });
  return paths.length;
}
