"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getPerson, onPersonChange, type Person } from "@/lib/auth";
import { deviceTimeZone } from "@/lib/dates";
import { getProfile } from "@/lib/profile";
import { syncAll } from "@/lib/syncAll";

interface PersonInfo extends Person {
  timeZone: string;
}

type LoginState =
  | { status: "checking" }
  | { status: "logged-out" }
  | { status: "logged-in"; person: PersonInfo };

const LoginContext = createContext<LoginState & { refresh: () => Promise<void> }>({
  status: "checking",
  refresh: async () => {},
});

const SYNC_EVERY_MS = 60_000;
const zoneKey = (userId: string) => `lore:time-zone:${userId}`;

export function PersonProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LoginState>({ status: "checking" });

  const refresh = useCallback(async () => {
    const person = await getPerson();
    if (!person) return setState({ status: "logged-out" });

    // Remembered on the device so "today" is still right with no connection.
    const remembered = localStorage.getItem(zoneKey(person.id));
    if (remembered) setState({ status: "logged-in", person: { ...person, timeZone: remembered } });
    try {
      const { time_zone: timeZone } = await getProfile();
      localStorage.setItem(zoneKey(person.id), timeZone);
      setState({ status: "logged-in", person: { ...person, timeZone } });
    } catch {
      const timeZone = remembered ?? deviceTimeZone();
      setState({ status: "logged-in", person: { ...person, timeZone } });
    }
  }, []);

  useEffect(() => {
    const stopListening = onPersonChange(() => void refresh());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is only set after an await
    void refresh();
    return stopListening;
  }, [refresh]);

  const userId = state.status === "logged-in" ? state.person.id : null;
  useEffect(() => {
    if (!userId) return;
    const sync = () => void syncAll(userId);
    sync();
    const timer = setInterval(sync, SYNC_EVERY_MS);
    window.addEventListener("online", sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", sync);
    };
  }, [userId]);

  return <LoginContext.Provider value={{ ...state, refresh }}>{children}</LoginContext.Provider>;
}

export function useLogin() {
  return useContext(LoginContext);
}

/** For pages inside the diary, where someone is always logged in. */
export function usePerson(): PersonInfo {
  const state = useLogin();
  if (state.status !== "logged-in") throw new Error("usePerson needs someone logged in");
  return state.person;
}
