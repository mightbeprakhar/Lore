import { afterAll, beforeAll, expect, test } from "vitest";
import { admin, createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { fillDiary } from "../helpers/fullDiary";
import { findTraces } from "../helpers/traces";
import { deleteAccount } from "@/lib/server/deleteAccount";

let ana: TestAccount;
let ben: TestAccount;
beforeAll(async () => {
  [ana, ben] = await Promise.all([createAccount(), createAccount()]);
});
afterAll(() => removeAccounts(ana, ben));

test("deleting an account leaves no row and no file, and doesn't touch anyone else", async () => {
  await Promise.all([fillDiary(ana), fillDiary(ben)]);
  const before = await findTraces(ana.id, ana.email);
  for (const table of ["auth.users", "public.entries", "public.photos", "public.letter_contents", "storage.objects"]) {
    expect(before).toContain(table);
  }
  expect(before.some((place) => place.startsWith("/"))).toBe(true); // The files on disk are found too.

  await deleteAccount(admin, ana);
  expect(await findTraces(ana.id, ana.email)).toEqual([]);

  const { data } = await ben.api.from("entries").select("id, photos(path)");
  expect(data).toHaveLength(3);
  for (const { path } of data!.flatMap((entry) => entry.photos)) {
    expect((await ben.api.storage.from("photos").download(path)).error).toBeNull();
  }
});

test("people can't call the clean-up themselves, and it refuses accounts that still exist", async () => {
  const erase = { p_user_id: ben.id, p_email: ben.email };
  expect((await ben.api.rpc("erase_traces", erase)).error?.code).toBe("42501");
  expect((await admin.rpc("erase_traces", erase)).error?.message).toBe("account_still_exists");
});
