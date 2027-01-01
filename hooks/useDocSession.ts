"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { DocSession, type DocView, type ServerDoc } from "@/lib/docSession";
import type { DocKind } from "@/lib/localDocs";

const LOADING: DocView = {
  status: "loading",
  id: "",
  body: "",
  entryDate: null,
  isOnServer: false,
  isCopy: false,
  saveState: "idle",
  problem: null,
};
const noSubscription = () => () => {};

/** Connects an open piece of writing to the screen. `load` must not change between renders. */
export function useDocSession(
  userId: string,
  kind: DocKind,
  id: string,
  load: (id: string) => Promise<ServerDoc | null>,
  startsBlank = false,
): { view: DocView; session: DocSession | null } {
  const [session, setSession] = useState<DocSession | null>(null);

  useEffect(() => {
    const next = new DocSession({ userId, kind, id, load, startsBlank });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a session holds a lock, so it must start and end with this effect
    setSession(next);
    void next.open();
    return () => next.close();
  }, [userId, kind, id, load, startsBlank]);

  const view = useSyncExternalStore(
    session?.subscribe ?? noSubscription,
    session?.getView ?? (() => LOADING),
    () => LOADING,
  );
  return { view, session };
}
