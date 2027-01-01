"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ConfirmButton } from "./ConfirmButton";
import { DoneButton } from "./DoneButton";
import { LoadProblem } from "./LoadProblem";
import { LockForm } from "./LockForm";
import { SaveStatus } from "./SaveStatus";
import { useDocSession } from "@/hooks/useDocSession";
import { usePerson } from "@/hooks/usePerson";
import { AppError } from "@/lib/errors";
import { deleteLetter, loadLetterDraft, lockLetter, type OpenChoice } from "@/lib/letters";

export function LetterEditor({ id }: { id: string }) {
  const person = usePerson();
  const router = useRouter();
  const { view, session } = useDocSession(person.id, "letter", id, loadLetterDraft);
  const [isLocking, setLocking] = useState(false);

  useEffect(() => {
    if (view.id && view.id !== id) router.replace(`/letters/write?id=${view.id}`);
  }, [view.id, id, router]);

  if (view.status === "loading") return <p>Loading…</p>;
  if (view.status === "open-elsewhere") {
    return <p>This letter is open in another tab. Close it there and it will open here.</p>;
  }
  if (view.status === "missing") {
    return (
      <p>
        This draft isn&apos;t here. It may have been locked or deleted. <Link href="/letters">Back to letters</Link>
      </p>
    );
  }
  if (view.status === "unavailable") {
    return <LoadProblem problem={view.problem} onRetry={() => session?.retry()} />;
  }

  async function remove() {
    if (view.isOnServer) await deleteLetter(view.id);
    await session?.discard();
    router.replace("/letters");
  }

  async function lock(open: OpenChoice, everyYear: boolean) {
    const isSaved = await session?.flush();
    const revision = session?.getSavedRevision();
    if (!isSaved || !revision) throw new AppError("not_saved_yet");
    await lockLetter(id, revision, open, everyYear);
    // The seal has to hold on this device too, so the copy here goes as well.
    await session?.discard();
    router.replace("/letters");
  }

  return (
    <>
      <h1>A letter to your future self</h1>
      {view.isCopy && (
        <p className="note">
          This letter was changed or locked somewhere else, so this version was kept as a separate draft.
        </p>
      )}
      <label>
        Your letter
        <textarea
          rows={14}
          autoFocus
          readOnly={isLocking}
          value={view.body}
          onChange={(event) => session?.edit({ body: event.target.value })}
        />
      </label>
      <SaveStatus view={view} />
      {isLocking ? (
        <LockForm letterId={id} onLock={lock} onCancel={() => setLocking(false)} />
      ) : (
        <div className="row">
          <button type="button" disabled={view.body.trim() === ""} onClick={() => setLocking(true)}>
            Choose when it opens
          </button>
          <DoneButton session={session} href="/letters" />
          <ConfirmButton
            label="Delete"
            question="Delete this draft? It can't be brought back."
            confirmLabel="Delete it"
            onConfirm={remove}
          />
        </div>
      )}
    </>
  );
}
