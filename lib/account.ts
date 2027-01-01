import { AppError } from "./errors";
import { forgetPerson } from "./localDocs";
import { turnOffPush } from "./notifications";
import { listPending, removePending } from "./pendingPhotos";
import { supabase } from "./supabase";

/** Deletes the account on the server, then everything about it on this device. */
export async function deleteAccount(userId: string): Promise<void> {
  const { data } = await supabase().auth.getSession();
  if (!data.session) throw new AppError("signed_out");

  let response: Response;
  try {
    response = await fetch("/api/account", {
      method: "DELETE",
      headers: { authorization: `Bearer ${data.session.access_token}` },
    });
  } catch {
    throw new AppError("offline", true);
  }
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({ error: "unknown" }));
    throw new AppError(error);
  }

  await turnOffPush().catch(() => {});
  for (const photo of await listPending(userId)) await removePending(photo.id);
  forgetPerson(userId);
  await supabase().auth.signOut({ scope: "local" });
}
