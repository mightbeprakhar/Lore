import { toAppError } from "./errors";
import type { ServerDoc } from "./docSession";
import type { PlainDate } from "./dates";
import { deletePhotoFilesOf } from "./photos";
import { supabase } from "./supabase";

export interface Entry {
  id: string;
  entry_date: PlainDate;
  body: string;
  written_at: string;
  updated_at: string;
  revision: string;
  photos: { id: string }[];
}

const COLUMNS = "id, entry_date, body, written_at, updated_at, revision, photos(id)";

export async function getEntry(id: string): Promise<Entry | null> {
  const { data, error, status } = await supabase()
    .from("entries")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle<Entry>();
  if (error) throw toAppError(error, status);
  return data;
}

export const PAGE_SIZE = 20;

/** One page, newest day first. Pass the last entry already shown to get the next page. */
export async function listEntries(after?: Entry): Promise<Entry[]> {
  const { data, error, status } = await supabase()
    .rpc("list_entries", {
      p_limit: PAGE_SIZE,
      p_after_date: after?.entry_date,
      p_after_written_at: after?.written_at,
      p_after_id: after?.id,
    })
    .select(COLUMNS);
  if (error) throw toAppError(error, status);
  return data as Entry[];
}

export async function listPastYears(day: PlainDate): Promise<Entry[]> {
  const { data, error, status } = await supabase().rpc("list_past_years", { p_day: day }).select(COLUMNS);
  if (error) throw toAppError(error, status);
  return data as Entry[];
}

export async function deleteEntry(id: string): Promise<void> {
  await deletePhotoFilesOf(id);
  const { error, status } = await supabase().from("entries").delete().eq("id", id);
  if (error) throw toAppError(error, status);
}

/** The entry in the shape the editor works with. */
export async function loadEntryDoc(id: string): Promise<ServerDoc | null> {
  const entry = await getEntry(id);
  return (
    entry && {
      body: entry.body,
      entryDate: entry.entry_date,
      writtenAt: entry.written_at,
      revision: entry.revision,
    }
  );
}
