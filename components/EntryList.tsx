"use client";

import { useEffect, useRef } from "react";
import { EntryPreview } from "./EntryPreview";
import { LoadProblem } from "./LoadProblem";
import { useEntryPages } from "@/hooks/useEntryPages";
import { usePerson } from "@/hooks/usePerson";
import { loreTitle, todayIn } from "@/lib/dates";

export function EntryList() {
  const { timeZone } = usePerson();
  const { entries, hasMore, problem, loadMore } = useEntryPages();
  const end = useRef<HTMLDivElement>(null);
  const today = todayIn(timeZone);

  // Fetches the next page a little before the end of the list comes into view.
  // It runs again after each page, in case that page didn't fill the screen.
  useEffect(() => {
    if (!end.current || !hasMore || problem) return;
    const observer = new IntersectionObserver(([marker]) => marker.isIntersecting && void loadMore(), {
      rootMargin: "1200px",
    });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [entries, hasMore, problem, loadMore]);

  return (
    <section aria-label="All lore">
      {entries.map((entry, index) => (
        <article key={entry.id}>
          {entry.entry_date !== entries[index - 1]?.entry_date && <h2>{loreTitle(entry.entry_date, today)}</h2>}
          <EntryPreview
            href={`/write?id=${entry.id}`}
            body={entry.body}
            writtenAt={entry.written_at}
            timeZone={timeZone}
            photoCount={entry.photos.length}
          />
        </article>
      ))}
      {entries.length === 0 && !hasMore && <p>Your story starts whenever you like.</p>}
      {problem ? (
        <LoadProblem problem={problem} onRetry={() => void loadMore()} />
      ) : (
        hasMore && <p className="quiet">Loading…</p>
      )}
      <div ref={end} />
    </section>
  );
}
