"use client";

import { useCallback, useEffect, useState } from "react";
import { messageFor } from "@/lib/errors";

type Loaded<T> = { status: "loading" } | { status: "ready"; value: T } | { status: "failed"; problem: string };

/** Loads something when the screen opens. `load` must not change between renders. */
export function useLoaded<T>(load: () => Promise<T>): Loaded<T> & { reload: () => Promise<void> } {
  const [state, setState] = useState<Loaded<T>>({ status: "loading" });

  const reload = useCallback(async () => {
    try {
      const value = await load();
      setState({ status: "ready", value });
    } catch (error) {
      setState({ status: "failed", problem: messageFor(error) });
    }
  }, [load]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is only set after an await
    void reload();
  }, [reload]);

  return { ...state, reload };
}
