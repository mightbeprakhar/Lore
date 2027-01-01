// Photos waiting on this device until they are uploaded. Pictures are too big
// for localStorage, so these use IndexedDB.
import { type DBSchema, type IDBPDatabase, openDB } from "idb";

export interface PendingPhoto {
  id: string;
  userId: string;
  entryId: string;
  blob: Blob;
  width: number;
  height: number;
  addedAt: number;
}

interface PhotoSchema extends DBSchema {
  photos: { key: string; value: PendingPhoto; indexes: { byUser: string } };
}

let opening: Promise<IDBPDatabase<PhotoSchema>> | undefined;

function database() {
  opening ??= openDB<PhotoSchema>("lore-photos", 1, {
    upgrade(db) {
      db.createObjectStore("photos", { keyPath: "id" }).createIndex("byUser", "userId");
    },
  });
  return opening;
}

export async function addPending(photo: PendingPhoto): Promise<void> {
  await (await database()).put("photos", photo);
}

export async function listPending(userId: string, entryId?: string): Promise<PendingPhoto[]> {
  const photos = await (await database()).getAllFromIndex("photos", "byUser", userId);
  return photos
    .filter((photo) => !entryId || photo.entryId === entryId)
    .sort((a, b) => a.addedAt - b.addedAt);
}

export async function removePending(id: string): Promise<void> {
  await (await database()).delete("photos", id);
}
