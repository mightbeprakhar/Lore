import { deviceTimeZone, todayIn } from "./dates";
import { ifNotOpen } from "./docLock";
import { AppError, toAppError } from "./errors";
import { newId } from "./ids";
import { blankDoc, readDoc, writeDoc } from "./localDocs";
import { addPending, listPending, type PendingPhoto, removePending } from "./pendingPhotos";
import { resizePhoto } from "./resizePhoto";
import { supabase } from "./supabase";

export const MAX_PHOTOS = 4;
const LINK_LASTS_SECONDS = 5 * 60;

export interface Photo {
  id: string;
  path: string;
  width: number;
  height: number;
}

const files = () => supabase().storage.from("photos");

export async function listPhotos(entryId: string): Promise<Photo[]> {
  const { data, error, status } = await supabase()
    .from("photos")
    .select("id, path, width, height")
    .eq("entry_id", entryId)
    .order("created_at");
  if (error) throw toAppError(error, status);
  return data;
}

/** Links that stop working after 5 minutes. A photo still on another device has no link yet. */
export async function getPhotoLinks(paths: string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data, error } = await files().createSignedUrls(paths, LINK_LASTS_SECONDS);
  if (error) throw new AppError("offline", true);
  return new Map(data.flatMap(({ path, signedUrl }) => (path && signedUrl ? [[path, signedUrl] as const] : [])));
}

/** Shrinks a photo and keeps it on this device. uploadPending sends it. */
export async function keepPhoto(userId: string, entryId: string, file: File): Promise<void> {
  const resized = await resizePhoto(file);
  try {
    await addPending({ id: newId(), userId, entryId, addedAt: Date.now(), ...resized });
  } catch {
    throw new AppError("device_full");
  }
}

/**
 * Uploads what is waiting. Each photo stays on the device until the server has
 * the whole file. Safe to repeat: the id was made on the device.
 */
export async function uploadPending(userId: string, entryId?: string): Promise<void> {
  let problem: unknown = null;
  for (const photo of await listPending(userId, entryId)) {
    try {
      await ifNotOpen(photo.id, () => upload(photo));
    } catch (error) {
      if (error instanceof AppError && error.code === "entry_not_found") saveEntryFor(photo);
      else problem ??= error;
    }
  }
  if (problem) throw problem;
}

/**
 * The entry isn't on the server: the tab closed before it was saved, or it was
 * deleted on another device. Marks it to be saved, and the photo follows next time.
 */
function saveEntryFor(photo: PendingPhoto): void {
  const entryDate = todayIn(deviceTimeZone(), new Date(photo.addedAt));
  const doc =
    readDoc(photo.userId, "entry", photo.entryId) ??
    blankDoc({ userId: photo.userId, kind: "entry", id: photo.entryId, entryDate });
  writeDoc({ ...doc, hasPhotos: true, dirty: true, revision: newId() });
}

async function upload(photo: PendingPhoto): Promise<void> {
  const row = { id: photo.id, entry_id: photo.entryId, width: photo.width, height: photo.height };
  const { error, status } = await supabase().from("photos").insert(row);
  const isRepeat = error?.code === "23505";
  if (error && !isRepeat) throw toAppError(error, status);

  const path = `${photo.userId}/${photo.id}.jpg`;
  const result = await files().upload(path, photo.blob, { contentType: "image/jpeg" });
  const isAlreadyThere = result.error && "statusCode" in result.error && String(result.error.statusCode) === "409";
  if (result.error && !isAlreadyThere) throw new AppError("offline", true);
  await removePending(photo.id);
}

export async function deletePhoto(photo: Photo): Promise<void> {
  const { error, status } = await supabase().from("photos").delete().eq("id", photo.id);
  if (error) throw toAppError(error, status);
  // If this fails, the scheduled job on the server deletes the file.
  await files().remove([photo.path]);
}

/** Call this before deleting an entry. Its rows go with it, but files have to be deleted here. */
export async function deletePhotoFilesOf(entryId: string): Promise<void> {
  const photos = await listPhotos(entryId);
  if (photos.length > 0) await files().remove(photos.map((photo) => photo.path));
}

export async function forgetPendingOf(userId: string, entryId: string): Promise<void> {
  for (const photo of await listPending(userId, entryId)) await removePending(photo.id);
}
