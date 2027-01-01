"use client";

import { useEffect, useState } from "react";
import { EntryPreview } from "./EntryPreview";
import { usePerson } from "@/hooks/usePerson";
import { listUnsavedDocs, type LocalDoc } from "@/lib/localDocs";

const CHECK_EVERY_MS = 2000;

/** Writing that is safe on this device but hasn't reached the account yet. */
export function WaitingOnDevice() {
  const { id: userId, timeZone } = usePerson();
  const [docs, setDocs] = useState<LocalDoc[]>([]);

  useEffect(() => {
    const check = () => {
      const waiting = listUnsavedDocs(userId).filter((doc) => doc.kind === "entry");
      setDocs((shown) => (shown.length === 0 && waiting.length === 0 ? shown : waiting));
    };
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [userId]);

  if (docs.length === 0) return null;
  return (
    <section aria-label="Waiting to sync">
      <h2>On this device, waiting to sync</h2>
      {docs.map((doc) => (
        <EntryPreview key={doc.id} id={doc.id} body={doc.body} writtenAt={doc.writtenAt} timeZone={timeZone} />
      ))}
    </section>
  );
}
