import { AppError, toAppError } from "./errors";
import type { PlainDate } from "./dates";
import type { ServerDoc } from "./docSession";
import { newId } from "./ids";
import { supabase } from "./supabase";

export interface Letter {
  id: string;
  is_locked: boolean;
  is_surprise: boolean;
  shown_open_at: string | null;
  every_year: boolean;
  locked_at: string | null;
  read_at: string | null;
  created_at: string;
  /** Empty while the letter is sealed: the database won't hand it over. */
  letter_contents: { open_at: string | null; planned_on: PlainDate | null } | null;
}

export type OpenChoice =
  | { choice: "week" | "month" | "year_end" | "one_year" | "five_years" | "surprise" | "two_minutes" }
  | { choice: "custom"; date: PlainDate }
  | { choice: "birthday"; month: number; day: number };

const COLUMNS =
  "id, is_locked, is_surprise, shown_open_at, every_year, locked_at, read_at, created_at, letter_contents(open_at, planned_on)";

export const isDraft = (letter: Letter) => !letter.is_locked;
export const isSealed = (letter: Letter) => letter.is_locked && !letter.letter_contents;
export const isUnlocked = (letter: Letter) => letter.is_locked && letter.letter_contents !== null;

export async function listLetters(): Promise<Letter[]> {
  const { data, error, status } = await supabase()
    .from("letters")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .overrideTypes<Letter[], { merge: false }>();
  if (error) throw toAppError(error, status);
  return data;
}

export async function getLetter(id: string): Promise<Letter | null> {
  const { data, error, status } = await supabase()
    .from("letters")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<Letter, { merge: false }>();
  if (error) throw toAppError(error, status);
  return data;
}

/** The text of an unlocked letter, or null if it is sealed or gone. */
export async function readLetterText(id: string): Promise<string | null> {
  const { data, error, status } = await supabase()
    .from("letter_contents")
    .select("body")
    .eq("letter_id", id)
    .maybeSingle<{ body: string }>();
  if (error) throw toAppError(error, status);
  return data && data.body;
}

/** A draft in the shape the editor works with. Locked letters can't be loaded this way. */
export async function loadLetterDraft(id: string): Promise<ServerDoc | null> {
  const { data, error, status } = await supabase()
    .from("letter_contents")
    .select("body, revision, updated_at")
    .eq("letter_id", id)
    .is("open_at", null)
    .maybeSingle<{ body: string; revision: string; updated_at: string }>();
  if (error) throw toAppError(error, status);
  return data && { body: data.body, entryDate: null, writtenAt: data.updated_at, revision: data.revision };
}

export async function loadReply(letterId: string): Promise<ServerDoc | null> {
  const { data, error, status } = await supabase()
    .from("letter_replies")
    .select("body, revision, written_at")
    .eq("letter_id", letterId)
    .maybeSingle<{ body: string; revision: string; written_at: string }>();
  if (error) throw toAppError(error, status);
  return data && { body: data.body, entryDate: null, writtenAt: data.written_at, revision: data.revision };
}

/** Seals the letter. `revision` must be the text on screen, already saved. */
export async function lockLetter(
  id: string,
  revision: string,
  open: OpenChoice,
  everyYear: boolean,
): Promise<void> {
  const { error, status } = await supabase().rpc("lock_letter", {
    p_id: id,
    p_revision: revision,
    p_choice: open.choice,
    p_every_year: everyYear,
    p_custom_date: open.choice === "custom" ? open.date : null,
    p_birth_month: open.choice === "birthday" ? open.month : null,
    p_birth_day: open.choice === "birthday" ? open.day : null,
  });
  if (!error) return;
  const problem = toAppError(error, status);
  // If the answer to an earlier try got lost, the letter is already sealed as asked.
  if (problem.code === "already_locked") return;
  throw problem;
}

export async function deleteLetter(id: string): Promise<void> {
  const { error, status } = await supabase().from("letters").delete().eq("id", id);
  if (error) throw toAppError(error, status);
}

export async function markLetterRead(id: string): Promise<void> {
  const { error, status } = await supabase().rpc("mark_letter_read", { p_id: id });
  if (error) throw toAppError(error, status);
}

export async function getNextYearlyDate(id: string): Promise<PlainDate> {
  const { data, error, status } = await supabase().rpc("next_yearly_date", { p_letter_id: id });
  if (error) throw toAppError(error, status);
  return data as PlainDate;
}

/** Makes a blank draft dated next year and returns its id. */
export async function startNextYearlyLetter(id: string): Promise<string> {
  const nextId = newId();
  const { error, status } = await supabase().rpc("start_next_yearly_letter", { p_letter_id: id, p_new_id: nextId });
  if (error) throw toAppError(error, status);
  return nextId;
}

/** Which of these letters are locked now. Used to clear old drafts of them off this device. */
export async function findLocked(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase().from("letters").select("id").in("id", ids).eq("is_locked", true);
  if (error) throw new AppError("offline", true);
  return data.map((letter: { id: string }) => letter.id);
}
