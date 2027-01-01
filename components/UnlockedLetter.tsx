"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { ConfirmButton } from "./ConfirmButton";
import { Form } from "./Form";
import { LoadProblem } from "./LoadProblem";
import { ReplyEditor } from "./ReplyEditor";
import { useLoaded } from "@/hooks/useLoaded";
import { usePerson } from "@/hooks/usePerson";
import { formatDate, formatMoment } from "@/lib/dates";
import {
  deleteLetter,
  getLetter,
  getNextYearlyDate,
  isUnlocked,
  markLetterRead,
  readLetterText,
  startNextYearlyLetter,
} from "@/lib/letters";
import { removeDoc } from "@/lib/localDocs";

export function UnlockedLetter({ id }: { id: string }) {
  const person = usePerson();
  const router = useRouter();
  const load = useCallback(async () => {
    const [letter, text] = await Promise.all([getLetter(id), readLetterText(id)]);
    if (!letter || text === null || !isUnlocked(letter)) return null;
    return { letter, text, nextYear: letter.every_year ? await getNextYearlyDate(id) : null };
  }, [id]);
  const loaded = useLoaded(load);

  const isRead = loaded.status === "ready" && loaded.value !== null;
  useEffect(() => {
    if (isRead) markLetterRead(id).catch(() => {});
  }, [isRead, id]);

  if (loaded.status === "loading") return <p>Loading…</p>;
  if (loaded.status === "failed") {
    return <LoadProblem problem={loaded.problem} onRetry={() => void loaded.reload()} />;
  }
  if (!loaded.value) {
    return (
      <p>
        This letter is still locked, or it was deleted. <Link href="/letters">Back to letters</Link>
      </p>
    );
  }

  const { letter, text, nextYear } = loaded.value;
  return (
    <>
      <h1>Lore unlocked</h1>
      <p className="quiet">You locked this on {formatMoment(letter.locked_at!, person.timeZone)}.</p>
      <div className="letter-text">{text}</div>

      <section aria-label="Your reply">
        <h2>Your reply</h2>
        <ReplyEditor letterId={id} />
      </section>

      <section aria-label="The next letter">
        <h2>The next letter</h2>
        {nextYear && (
          <Form
            submitLabel="Start next year's letter"
            onSubmit={async () => router.push(`/letters/write?id=${await startNextYearlyLetter(id)}`)}
          >
            <p>You asked to do this every year. The next one would open on {formatDate(nextYear)}.</p>
          </Form>
        )}
        <p>
          <Link href="/letters/write">Start a new letter</Link>
        </p>
      </section>

      <section aria-label="Delete">
        <ConfirmButton
          label="Delete this letter"
          question="Delete this letter and your reply? They can't be brought back."
          confirmLabel="Delete both"
          onConfirm={async () => {
            await deleteLetter(id);
            removeDoc(person.id, "reply", id);
            router.replace("/letters");
          }}
        />
      </section>
    </>
  );
}
