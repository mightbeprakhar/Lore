// Builds the export on the person's own device. The server never puts the
// diary together in one place, which also keeps this working if the text is
// encrypted later.

import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { app } from "@/config/app";
import { formatDate, formatMoment } from "./dates";
import { AppError, toAppError } from "./errors";
import { supabase } from "./supabase";

interface EntryRow {
  id: string;
  entry_date: string;
  body: string;
  written_at: string;
  updated_at: string;
}
interface PhotoRow {
  id: string;
  entry_id: string;
  path: string;
  width: number;
  height: number;
  created_at: string;
}
interface LetterRow {
  id: string;
  is_locked: boolean;
  is_surprise: boolean;
  shown_open_at: string | null;
  every_year: boolean;
  locked_at: string | null;
  read_at: string | null;
  created_at: string;
  letter_contents: { body: string; updated_at: string; open_at: string | null; planned_on: string | null } | null;
  letter_replies: { body: string; written_at: string; updated_at: string } | null;
}

export interface ExportResult {
  blob: Blob;
  entryCount: number;
  photoCount: number;
  letterCount: number;
  sealedCount: number;
  /** Photos that haven't finished uploading from another device. */
  missingPhotoCount: number;
}

export async function exportData(email: string, onProgress: (message: string) => void): Promise<ExportResult> {
  onProgress("Collecting your writing…");
  const [profiles, entries, photos, letters, reminders, devices, deliveries] = await Promise.all([
    fetchAll<{ user_id: string; time_zone: string }>("profiles", "*", "user_id"),
    fetchAll<EntryRow>("entries", "id, entry_date, body, written_at, updated_at"),
    fetchAll<PhotoRow>("photos", "id, entry_id, path, width, height, created_at"),
    fetchAll<LetterRow>(
      "letters",
      "id, is_locked, is_surprise, shown_open_at, every_year, locked_at, read_at, created_at, " +
        "letter_contents(body, updated_at, open_at, planned_on), letter_replies(body, written_at, updated_at)",
    ),
    fetchAll<{ user_id: string }>("reminders", "*", "user_id"),
    fetchAll<{ id: string }>("push_subscriptions", "id, created_at"),
    fetchAll<{ id: string }>("deliveries", "*"),
  ]);
  const timeZone = profiles[0].time_zone;
  entries.sort((a, b) => order(a.entry_date + a.written_at, b.entry_date + b.written_at));
  photos.sort((a, b) => order(a.created_at, b.created_at));
  letters.sort((a, b) => order(a.created_at, b.created_at));

  const zip = new ZipBuilder();
  const photoFiles = new Map<string, string>();
  for (const [index, photo] of photos.entries()) {
    onProgress(`Adding photo ${index + 1} of ${photos.length}…`);
    const bytes = await downloadPhoto(photo.path);
    if (!bytes) continue;
    const day = entries.find((entry) => entry.id === photo.entry_id)?.entry_date ?? "photo";
    const name = `photos/${day}-${shortId(photo.id)}.jpg`;
    zip.add(name, bytes, false);
    photoFiles.set(photo.id, name);
  }

  onProgress("Putting the file together…");
  const photosOf = (entry: EntryRow) => photos.filter((photo) => photo.entry_id === entry.id);
  for (const entry of entries) {
    const pictures = photosOf(entry).flatMap((photo) => photoFiles.get(photo.id) ?? []);
    zip.addText(`entries/${entry.entry_date}-${shortId(entry.id)}.md`, entryMarkdown(entry, pictures, timeZone));
  }
  for (const letter of letters) {
    zip.addText(`letters/${letter.created_at.slice(0, 10)}-${shortId(letter.id)}.md`, letterMarkdown(letter, timeZone));
  }

  const everything = {
    app: app.name,
    exported_at: new Date().toISOString(),
    note: "Letters with the status \"sealed\" are listed without their text, because they haven't opened yet.",
    account: { email, ...profiles[0] },
    entries: entries.map((entry) => ({
      ...entry,
      photos: photosOf(entry).map((photo) => ({ ...photo, file: photoFiles.get(photo.id) ?? null })),
    })),
    letters: letters.map(letterJson),
    writing_reminder: reminders[0] ?? null,
    devices_with_notifications: devices,
    notification_history: deliveries,
  };
  zip.addText("everything.json", JSON.stringify(everything, null, 2));

  return {
    blob: zip.finish(),
    entryCount: entries.length,
    photoCount: photoFiles.size,
    letterCount: letters.length,
    sealedCount: letters.filter(isSealed).length,
    missingPhotoCount: photos.length - photoFiles.size,
  };
}

const isSealed = (letter: LetterRow) => letter.is_locked && !letter.letter_contents;
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const shortId = (id: string) => id.slice(0, 8);

function letterJson({ letter_contents: contents, letter_replies: reply, is_locked, ...letter }: LetterRow) {
  return {
    ...letter,
    status: !is_locked ? "draft" : contents ? "unlocked" : "sealed",
    text: contents?.body ?? null,
    opened_at: is_locked ? (contents?.open_at ?? null) : null,
    planned_on: contents?.planned_on ?? null,
    reply,
  };
}

function entryMarkdown(entry: EntryRow, pictures: string[], timeZone: string): string {
  return [
    `# ${formatDate(entry.entry_date)}`,
    `*Written ${formatMoment(entry.written_at, timeZone)}*`,
    entry.body,
    ...pictures.map((file, index) => `![Photo ${index + 1}](../${file})`),
    "",
  ].join("\n\n");
}

function letterMarkdown(letter: LetterRow, timeZone: string): string {
  const started = `*Started ${formatMoment(letter.created_at, timeZone)}*`;
  if (isSealed(letter)) {
    const opens = letter.is_surprise
      ? "It opens on a surprise date."
      : `It opens ${formatMoment(letter.shown_open_at!, timeZone)}.`;
    return `# Locked letter\n\n${started}\n\nThis letter is still sealed, so its text isn't included. ${opens}\n`;
  }
  const { body, open_at: openAt } = letter.letter_contents!;
  const title = openAt ? `# Letter opened ${formatMoment(openAt, timeZone)}` : "# Letter draft";
  const reply = letter.letter_replies ? ["## My reply", letter.letter_replies.body] : [];
  return [title, started, body, ...reply, ""].join("\n\n");
}

/** Supabase hands over at most 1000 rows at a time, so this keeps asking until there are none left. */
async function fetchAll<Row>(table: string, columns: string, key = "id"): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    let query = supabase().from(table).select(columns).order(key).limit(500);
    const last = rows.at(-1) as Record<string, string> | undefined;
    if (last) query = query.gt(key, last[key]);
    const { data, error, status } = await query;
    if (error) throw toAppError(error, status);
    rows.push(...(data as Row[]));
    if (data.length < 500) return rows;
  }
}

/** Null if the file isn't there. Anything else that goes wrong stops the export. */
async function downloadPhoto(path: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const files = supabase().storage.from("photos");
  const { data } = await files.download(path);
  if (data) return new Uint8Array(await data.arrayBuffer());
  const { data: isThere, error } = await files.exists(path);
  if (isThere || (error && !navigator.onLine)) throw new AppError("offline", true);
  return null;
}

class ZipBuilder {
  private pieces: Uint8Array<ArrayBuffer>[] = [];
  private zip = new Zip((error, piece) => {
    if (error) throw error;
    this.pieces.push(piece as Uint8Array<ArrayBuffer>);
  });

  add(name: string, bytes: Uint8Array, compress: boolean): void {
    const file = compress ? new ZipDeflate(name) : new ZipPassThrough(name);
    this.zip.add(file);
    file.push(bytes, true);
  }

  addText(name: string, text: string): void {
    this.add(name, strToU8(text), true);
  }

  finish(): Blob {
    this.zip.end();
    return new Blob(this.pieces, { type: "application/zip" });
  }
}
