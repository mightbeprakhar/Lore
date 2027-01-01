"use client";

import { useEffect, useState } from "react";
import { EntryPreview } from "./EntryPreview";
import { usePerson } from "@/hooks/usePerson";
import { defaultEntryDate, yearsBetween } from "@/lib/dates";
import { type Entry, listPastYears } from "@/lib/entries";

/** Shows nothing at all when there is nothing from past years, or it can't load. */
export function PastYears() {
  const { timeZone } = usePerson();
  const [entries, setEntries] = useState<Entry[]>([]);
  const day = defaultEntryDate(timeZone);

  useEffect(() => {
    let isCurrent = true;
    listPastYears(day)
      .then((found) => isCurrent && setEntries(found))
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, [day]);

  if (entries.length === 0) return null;
  return (
    <section aria-label="This day in past years">
      <h2>This day in past years</h2>
      {entries.map((entry) => {
        const years = yearsBetween(entry.entry_date, day);
        return (
          <article key={entry.id}>
            <h3>{years === 1 ? "1 year ago" : `${years} years ago`}</h3>
            <EntryPreview
              href={`/write?id=${entry.id}`}
              body={entry.body}
              writtenAt={entry.written_at}
              timeZone={timeZone}
              photoCount={entry.photos.length}
            />
          </article>
        );
      })}
    </section>
  );
}
