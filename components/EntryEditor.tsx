"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ConfirmButton } from "./ConfirmButton";
import { DoneButton } from "./DoneButton";
import { LoadProblem } from "./LoadProblem";
import { PhotoEditor } from "./PhotoEditor";
import { SaveStatus } from "./SaveStatus";
import { useDocSession } from "@/hooks/useDocSession";
import { usePerson } from "@/hooks/usePerson";
import { loreTitle, todayIn } from "@/lib/dates";
import { deleteEntry, loadEntryDoc } from "@/lib/entries";
import { forgetPendingOf } from "@/lib/photos";

export function EntryEditor({ id }: { id: string }) {
  const person = usePerson();
  const router = useRouter();
  const { view, session } = useDocSession(person.id, "entry", id, loadEntryDoc);

  useEffect(() => {
    if (view.id && view.id !== id) router.replace(`/write?id=${view.id}`);
  }, [view.id, id, router]);

  if (view.status === "loading") return <p>Loading…</p>;
  if (view.status === "open-elsewhere") {
    return <p>This lore is open in another tab. Close it there and it will open here.</p>;
  }
  if (view.status === "missing") {
    return (
      <p>
        This lore isn&apos;t here. It may have been deleted. <Link href="/lore">Back to my lore</Link>
      </p>
    );
  }
  if (view.status === "unavailable") {
    return <LoadProblem problem={view.problem} onRetry={() => session?.retry()} />;
  }

  const today = todayIn(person.timeZone);
  const entryDate = view.entryDate ?? today;

  async function remove() {
    if (view.isOnServer) await deleteEntry(view.id);
    await forgetPendingOf(person.id, view.id);
    await session?.discard();
    router.replace("/lore");
  }

  return (
    <>
      <h1>{loreTitle(entryDate, today)}</h1>
      {view.isCopy && (
        <p className="note">
          This lore was also changed somewhere else, so both versions were kept. This is the one from this device.
        </p>
      )}
      <label>
        Which day is this about?
        <input
          type="date"
          value={entryDate}
          max={today}
          onChange={(event) => event.target.value && session?.edit({ entryDate: event.target.value })}
        />
      </label>
      <label>
        What happened?
        <textarea
          rows={14}
          autoFocus
          value={view.body}
          onChange={(event) => session?.edit({ body: event.target.value })}
        />
      </label>
      <SaveStatus view={view} />
      <PhotoEditor
        entryId={view.id}
        isOnServer={view.isOnServer}
        onAdd={() => session?.edit({ hasPhotos: true })}
      />
      <div className="row">
        <DoneButton session={session} href="/lore" />
        <ConfirmButton
          label="Delete"
          question="Delete this lore? It can't be brought back."
          confirmLabel="Delete it"
          onConfirm={remove}
        />
      </div>
    </>
  );
}
