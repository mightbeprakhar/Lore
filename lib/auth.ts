import { toAppError } from "./errors";
import { deviceTimeZone } from "./dates";
import { removeSavedCopies } from "./localDocs";
import { turnOffPush } from "./notifications";
import { supabase } from "./supabase";
import { syncAll } from "./syncAll";

export interface Person {
  id: string;
  email: string;
}

const LAST_PERSON = "lore:person";

/**
 * Who is logged in. With no connection an expired login can't be renewed, so
 * this falls back to the last person seen here and lets them keep writing.
 */
export async function getPerson(): Promise<Person | null> {
  const { data, error } = await supabase().auth.getSession();
  if (data.session) {
    const person = { id: data.session.user.id, email: data.session.user.email ?? "" };
    localStorage.setItem(LAST_PERSON, JSON.stringify(person));
    return person;
  }
  const lastPerson = localStorage.getItem(LAST_PERSON);
  const isOffline = !navigator.onLine || error?.name === "AuthRetryableFetchError";
  return isOffline && lastPerson ? (JSON.parse(lastPerson) as Person) : null;
}

/** Calls back whenever someone logs in or out, in this tab or another. */
export function onPersonChange(callback: () => void): () => void {
  const { data } = supabase().auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") localStorage.removeItem(LAST_PERSON);
    // Supabase holds a lock during this callback, so the work has to wait a moment.
    if (event === "SIGNED_IN" || event === "SIGNED_OUT") setTimeout(callback, 0);
  });
  return () => data.subscription.unsubscribe();
}

/** Returns true if an email has to be confirmed before logging in. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const { data, error } = await supabase().auth.signUp({
    email,
    password,
    options: {
      data: { time_zone: deviceTimeZone() },
      emailRedirectTo: `${location.origin}/lore`,
    },
  });
  if (error) throw toAppError(error);
  return !data.session;
}

export async function logIn(email: string, password: string): Promise<void> {
  const { error } = await supabase().auth.signInWithPassword({ email, password });
  if (error) throw toAppError(error);
}

/**
 * Saves what it can, then logs out. Copies the server already has are cleared
 * from the device. Unsaved writing stays until this person logs in here again.
 */
export async function logOut(userId: string): Promise<void> {
  await syncAll(userId);
  removeSavedCopies(userId, 0);
  // The next person to use this device shouldn't see this one's notifications.
  await turnOffPush().catch(() => {});
  const { error } = await supabase().auth.signOut({ scope: "local" });
  if (error) throw toAppError(error);
}

export async function sendPasswordReset(email: string): Promise<void> {
  const { error } = await supabase().auth.resetPasswordForEmail(email, {
    redirectTo: `${location.origin}/reset-password`,
  });
  if (error) throw toAppError(error);
}

export async function setNewPassword(password: string): Promise<void> {
  const { error } = await supabase().auth.updateUser({ password });
  if (error) throw toAppError(error);
}
