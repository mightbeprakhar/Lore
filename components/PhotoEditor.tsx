"use client";

import { useState } from "react";
import { ConfirmButton } from "./ConfirmButton";
import { useEntryPhotos } from "@/hooks/useEntryPhotos";
import { usePerson } from "@/hooks/usePerson";
import { MAX_PHOTOS } from "@/lib/photos";

interface PhotoEditorProps {
  entryId: string;
  isOnServer: boolean;
  /** Called after photos were added, so the entry gets saved even without words. */
  onAdd: () => void;
}

export function PhotoEditor({ entryId, isOnServer, onAdd }: PhotoEditorProps) {
  const person = usePerson();
  const { photos, problem, add, remove } = useEntryPhotos(person.id, entryId, isOnServer);
  const [isAdding, setAdding] = useState(false);

  async function pick(files: File[]) {
    if (files.length === 0) return;
    setAdding(true);
    await add(files);
    onAdd();
    setAdding(false);
  }

  return (
    <section aria-label="Photos">
      <h2>Photos</h2>
      <ul className="plain-list">
        {photos.map((photo, index) => (
          <li key={photo.id} className="photo">
            {photo.url ? (
              // eslint-disable-next-line @next/next/no-img-element -- private, short-lived links can't go through Next's image cache
              <img src={photo.url} alt={`Photo ${index + 1}`} width={photo.width} height={photo.height} />
            ) : (
              <p className="note">This photo is still on its way from another device.</p>
            )}
            {!photo.saved && <p className="quiet">On this device, waiting to upload.</p>}
            <ConfirmButton
              label="Remove photo"
              question="Remove this photo? It can't be brought back."
              confirmLabel="Remove it"
              onConfirm={() => remove(photo)}
            />
          </li>
        ))}
      </ul>
      {photos.length < MAX_PHOTOS && (
        <label>
          {isAdding ? "Adding…" : `Add photos (up to ${MAX_PHOTOS})`}
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={isAdding}
            onChange={(event) => {
              void pick([...(event.target.files ?? [])]);
              event.target.value = "";
            }}
          />
        </label>
      )}
      {problem && <p role="alert">{problem}</p>}
    </section>
  );
}
