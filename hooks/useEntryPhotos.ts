"use client";

import { useCallback, useEffect, useState } from "react";
import { AppError, messageFor } from "@/lib/errors";
import { listPending, removePending } from "@/lib/pendingPhotos";
import { deletePhoto, getPhotoLinks, keepPhoto, listPhotos, MAX_PHOTOS, type Photo, uploadPending } from "@/lib/photos";

export interface ShownPhoto {
  id: string;
  /** Missing while the photo is still waiting on another device. */
  url: string | undefined;
  width: number;
  height: number;
  /** Empty while the photo is only on this device. */
  saved: Photo | null;
}

const RETRY_MS = 15_000;

/** The photos of one entry: those on the server, then those still waiting here. */
export function useEntryPhotos(userId: string, entryId: string, isOnServer: boolean) {
  const [photos, setPhotos] = useState<ShownPhoto[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const waiting = await listPending(userId, entryId);
    const saved = isOnServer ? await listPhotos(entryId) : [];
    const links = await getPhotoLinks(saved.map((photo) => photo.path));
    const waitingIds = new Set(waiting.map((photo) => photo.id));
    setPhotos([
      ...saved
        .filter((photo) => !waitingIds.has(photo.id))
        .map((photo) => ({ ...photo, url: links.get(photo.path), saved: photo })),
      ...waiting.map((photo) => ({ ...photo, url: URL.createObjectURL(photo.blob), saved: null })),
    ]);
    return waiting.length;
  }, [userId, entryId, isOnServer]);

  /** Uploads what is waiting, once the entry itself is on the server. */
  const sync = useCallback(async () => {
    try {
      if (isOnServer) await uploadPending(userId, entryId);
      setProblem(null);
    } catch (error) {
      if (!(error instanceof AppError && error.canRetry)) setProblem(messageFor(error));
    }
    await refresh().catch((error) => setProblem(messageFor(error)));
  }, [userId, entryId, isOnServer, refresh]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is only set after an await
    void sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [sync]);

  const isWaiting = photos.some((photo) => !photo.saved);
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(() => void sync(), RETRY_MS);
    return () => clearInterval(timer);
  }, [isWaiting, sync]);

  // Gives back the memory used to show photos that are only on this device.
  useEffect(
    () => () => photos.forEach((photo) => !photo.saved && photo.url && URL.revokeObjectURL(photo.url)),
    [photos],
  );

  async function add(files: File[]): Promise<void> {
    setProblem(null);
    const room = MAX_PHOTOS - photos.length;
    try {
      for (const file of files.slice(0, room)) await keepPhoto(userId, entryId, file);
      await sync();
      if (files.length > room) throw new AppError("too_many_photos");
    } catch (error) {
      setProblem(messageFor(error));
    }
  }

  async function remove(photo: ShownPhoto): Promise<void> {
    if (photo.saved) await deletePhoto(photo.saved);
    else await removePending(photo.id);
    await refresh();
  }

  return { photos, problem, add, remove };
}
