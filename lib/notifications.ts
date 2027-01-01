import { AppError, toAppError } from "./errors";
import { supabase } from "./supabase";

// PUSH ------------------------------------------------------------------------

export type PushSupport =
  | "ready"
  | "needs-home-screen" // iPhone or iPad, opened in the browser
  | "blocked" // the person said no in the browser's settings
  | "unsupported";

export function getPushSupport(): PushSupport {
  const isAppleTouch =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1); // iPads say they are Macs
  const isInstalled = matchMedia("(display-mode: standalone)").matches;
  if (isAppleTouch && !isInstalled) return "needs-home-screen";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return "unsupported";
  return Notification.permission === "denied" ? "blocked" : "ready";
}

/** Whether push is on for this person on this device. */
export async function isPushOn(): Promise<boolean> {
  const subscription = await currentSubscription();
  if (!subscription) return false;
  const { count, error, status } = await supabase()
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("endpoint", subscription.endpoint);
  if (error) throw toAppError(error, status);
  return count === 1;
}

/** Call this straight from a button press. Browsers ignore the question otherwise. */
export async function turnOnPush(): Promise<void> {
  if ((await Notification.requestPermission()) !== "granted") throw new AppError("push_blocked");
  const registration = await navigator.serviceWorker.ready;
  let subscription: PushSubscription;
  try {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    });
  } catch {
    throw new AppError("push_failed");
  }
  const { keys } = subscription.toJSON();
  const { error, status } = await supabase().rpc("save_push_subscription", {
    p_endpoint: subscription.endpoint,
    p_p256dh: keys?.p256dh,
    p_auth_key: keys?.auth,
  });
  if (error) throw toAppError(error, status);
}

export async function turnOffPush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  const { error, status } = await supabase()
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", subscription.endpoint);
  if (error) throw toAppError(error, status);
  await subscription.unsubscribe();
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker?.getRegistration();
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

// WRITING REMINDERS -----------------------------------------------------------

export interface Reminder {
  frequency: "daily" | "weekly" | "monthly";
  /** For example "21:00". */
  at_time: string;
  weekday: number | null;
  day_of_month: number | null;
}

/** Null means reminders are off. */
export async function getReminder(): Promise<Reminder | null> {
  const { data, error, status } = await supabase()
    .from("reminders")
    .select("frequency, at_time, weekday, day_of_month")
    .maybeSingle<Reminder>();
  if (error) throw toAppError(error, status);
  return data && { ...data, at_time: data.at_time.slice(0, 5) };
}

export async function saveReminder(userId: string, reminder: Reminder | null): Promise<void> {
  const reminders = supabase().from("reminders");
  const { error, status } = reminder
    ? await reminders.upsert(reminder, { onConflict: "user_id" })
    : await reminders.delete().eq("user_id", userId);
  if (error) throw toAppError(error, status);
}
