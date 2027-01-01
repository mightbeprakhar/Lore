"use client";

import Link from "next/link";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LoadProblem } from "@/components/LoadProblem";
import { WaitingOnDevice } from "@/components/WaitingOnDevice";
import { useLoaded } from "@/hooks/useLoaded";
import { usePerson } from "@/hooks/usePerson";
import { formatDate, formatMoment } from "@/lib/dates";
import { deleteLetter, isDraft, isSealed, isUnlocked, type Letter, listLetters } from "@/lib/letters";

export default function LettersPage() {
  const letters = useLoaded(listLetters);

  return (
    <>
      <h1>Letters to your future self</h1>
      <Link className="button" href="/letters/write">
        Write a letter
      </Link>
      <WaitingOnDevice kind="letter" />
      {letters.status === "loading" && <p>Loading…</p>}
      {letters.status === "failed" && <LoadProblem problem={letters.problem} onRetry={() => void letters.reload()} />}
      {letters.status === "ready" && (
        <>
          <Group title="Lore unlocked" letters={letters.value.filter(isUnlocked)} reload={letters.reload} />
          <Group title="Locked lore" letters={letters.value.filter(isSealed)} reload={letters.reload} />
          <Group title="Drafts" letters={letters.value.filter(isDraft)} reload={letters.reload} />
        </>
      )}
    </>
  );
}

function Group({ title, letters, reload }: { title: string; letters: Letter[]; reload: () => Promise<void> }) {
  const { timeZone } = usePerson();
  if (letters.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <ul className="plain-list">
        {letters.map((letter) => (
          <li key={letter.id} className="entry">
            <LetterSummary letter={letter} timeZone={timeZone} />
            {isSealed(letter) && (
              <ConfirmButton
                label="Delete"
                question="Delete this locked letter? You will never be able to read it."
                confirmLabel="Delete it"
                onConfirm={async () => {
                  await deleteLetter(letter.id);
                  await reload();
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LetterSummary({ letter, timeZone }: { letter: Letter; timeZone: string }) {
  const contents = letter.letter_contents;
  if (isDraft(letter)) {
    return (
      <p>
        <Link href={`/letters/write?id=${letter.id}`}>
          Draft started {formatMoment(letter.created_at, timeZone)}
        </Link>
        {contents?.planned_on && <> for {formatDate(contents.planned_on)}</>}
      </p>
    );
  }
  const locked = `Locked ${formatMoment(letter.locked_at!, timeZone)}.`;
  if (isSealed(letter)) {
    return (
      <p>
        {locked}{" "}
        {letter.is_surprise
          ? "Opens on a surprise date."
          : `Opens ${formatMoment(letter.shown_open_at!, timeZone)}.`}
      </p>
    );
  }
  return (
    <p>
      <Link href={`/letters/read?id=${letter.id}`}>
        {locked} Opened {formatMoment(contents!.open_at!, timeZone)}.
      </Link>{" "}
      {!letter.read_at && <strong>New</strong>}
    </p>
  );
}
