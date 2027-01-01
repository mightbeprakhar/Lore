import { randomUUID } from "node:crypto";
import type { TestAccount } from "./accounts";
import { sql } from "./database";
import { entryValues } from "./entries";
import { lockNew, openNow, saveDraft } from "./letters";

export const SEALED_TEXT = "Nobody may read this yet";
export const PHOTO_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 0xff, 0xd9]);

/** Fills an account with some of everything the app can store. */
export async function fillDiary(account: TestAccount) {
  const check = <T extends { error: { message: string } | null }>(result: T) => {
    if (result.error) throw new Error(result.error.message);
    return result;
  };
  const entries = [
    entryValues({ p_entry_date: "2024-02-29", p_body: "A leap day.\n\n# Not a heading? नमस्ते 🌿" }),
    entryValues({ p_entry_date: "2025-07-09", p_body: "Morning" }),
    entryValues({ p_entry_date: "2025-07-09", p_body: "" }),
  ];
  for (const entry of entries) check(await account.api.rpc("save_entry", entry));
  const photos: { id: string; path: string }[] = [];
  for (const entry of [entries[1], entries[2], entries[2]]) {
    const row = { id: randomUUID(), entry_id: entry.p_id, width: 4, height: 3 };
    const { data } = check(await account.api.from("photos").insert(row).select("id, path").single());
    check(await account.api.storage.from("photos").upload(data!.path, PHOTO_BYTES, { contentType: "image/jpeg" }));
    photos.push(data!);
  }

  const draft = (await saveDraft(account, "Still a draft")).id;
  const sealed = await lockNew(account, { p_choice: "one_year" }, SEALED_TEXT);
  const surprise = await lockNew(account, { p_choice: "surprise" }, SEALED_TEXT);
  const unlocked = await lockNew(account, { p_choice: "week", p_every_year: true }, "Hello, me");
  await openNow(unlocked);
  const reply = { p_body: "Hello back", p_written_at: null, p_revision: randomUUID(), p_base_revisions: [] };
  check(await account.api.rpc("save_reply", { ...reply, p_letter_id: unlocked }));

  check(await account.api.from("reminders").insert({ frequency: "weekly", at_time: "21:00", weekday: 5 }));
  const device = { p_endpoint: `https://fcm.googleapis.com/${randomUUID()}`, p_p256dh: "key", p_auth_key: "auth" };
  check(await account.api.rpc("save_push_subscription", device));
  await sql("insert into deliveries (user_id, letter_id, channel, status) values ($1, $2, 'email', 'sent')", [
    account.id,
    unlocked,
  ]);
  return { entries, photos, letters: { draft, sealed, surprise, unlocked } };
}
