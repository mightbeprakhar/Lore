"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type Entry, listEntries, PAGE_SIZE } from "@/lib/entries";
import { messageFor } from "@/lib/errors";

/** Loads the list one page at a time. */
export function useEntryPages() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const isLoading = useRef(false);
  const last = useRef<Entry | undefined>(undefined);

  const loadMore = useCallback(async () => {
    if (isLoading.current) return;
    isLoading.current = true;
    setProblem(null);
    try {
      const page = await listEntries(last.current);
      last.current = page.at(-1) ?? last.current;
      setEntries((shown) => {
        const known = new Set(shown.map((entry) => entry.id));
        return [...shown, ...page.filter((entry) => !known.has(entry.id))];
      });
      setHasMore(page.length === PAGE_SIZE);
    } catch (error) {
      setProblem(messageFor(error));
    } finally {
      isLoading.current = false;
    }
  }, []);

  useEffect(() => {
    void loadMore();
  }, [loadMore]);

  return { entries, hasMore, problem, loadMore };
}
