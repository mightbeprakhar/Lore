import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { admin, createAccount, removeAccounts, visitor, type TestAccount } from "../helpers/accounts";
import { sql } from "../helpers/database";
import { entryValues } from "../helpers/entries";
import { removeLeftoverFiles } from "@/lib/server/photoFiles";

let ana: TestAccount;
let ben: TestAccount;
let entryId: string;

beforeAll(async () => {
  [ana, ben] = await Promise.all([createAccount(), createAccount()]);
  entryId = await addEntry(ana);
});
afterAll(async () => {
  await removeAccounts(ana, ben);
  await removeLeftoverFiles(admin);
});

async function addEntry(account: TestAccount): Promise<string> {
  const values = entryValues({ p_body: "" });
  await account.api.rpc("save_entry", values);
  return values.p_id as string;
}

const filesOf = (account: TestAccount) => account.api.storage.from("photos");
const upload = (account: TestAccount, path: string, contentType = "image/jpeg") =>
  filesOf(account).upload(path, Buffer.from("picture"), { contentType });
const addRow = (account: TestAccount, entry: string, id: string = randomUUID()) =>
  account.api.from("photos").insert({ id, entry_id: entry, width: 1, height: 1 }).select("path").single();

async function addPhoto(account: TestAccount, entry: string): Promise<string> {
  const { data, error } = await addRow(account, entry);
  if (error) throw new Error(error.message);
  const result = await upload(account, data.path);
  if (result.error) throw result.error;
  return data.path;
}

describe("another account", () => {
  test("can't open, list, link to, replace or delete a photo", async () => {
    const path = await addPhoto(ana, entryId);
    expect((await filesOf(ana).download(path)).error).toBeNull();

    for (const other of [ben.api, visitor()]) {
      const files = other.storage.from("photos");
      expect((await files.download(path)).data).toBeNull();
      expect((await files.createSignedUrl(path, 60)).data).toBeNull();
      expect((await files.list(ana.id)).data ?? []).toEqual([]);
      expect((await files.upload(path, Buffer.from("x"), { contentType: "image/jpeg", upsert: true })).error).not.toBeNull();
      await files.remove([path]);
    }
    expect((await ben.api.from("photos").select()).data).toEqual([]);
    expect((await fetch(filesOf(ana).getPublicUrl(path).data.publicUrl)).ok).toBe(false);
    expect((await filesOf(ana).download(path)).error).toBeNull();
  });

  test("can't add a photo to someone else's entry or folder", async () => {
    expect((await addRow(ben, entryId)).error?.message).toBe("entry_not_found");
    expect((await upload(ben, `${ana.id}/${randomUUID()}.jpg`)).error).not.toBeNull();
  });
});

test("links stop working after their time is up", async () => {
  const path = await addPhoto(ana, entryId);
  const { data } = await filesOf(ana).createSignedUrl(path, 1);
  expect((await fetch(data!.signedUrl)).ok).toBe(true);
  await new Promise((done) => setTimeout(done, 2500));
  expect((await fetch(data!.signedUrl)).ok).toBe(false);
});

test("an entry has room for 4 photos, even when they all arrive at once", async () => {
  const entry = await addEntry(ana);
  const results = await Promise.all(Array.from({ length: 7 }, () => addRow(ana, entry)));
  expect(results.filter((result) => !result.error)).toHaveLength(4);
  expect(results.filter((result) => result.error?.message === "too_many_photos")).toHaveLength(3);
});

test("only JPEGs with a row of their own can be stored", async () => {
  expect((await upload(ana, `${ana.id}/${randomUUID()}.jpg`)).error).not.toBeNull();
  const { data } = await addRow(ana, await addEntry(ana));
  expect((await upload(ana, data!.path, "text/html")).error).not.toBeNull();
});

test("files left behind by a deleted entry are cleared by the scheduled job", async () => {
  const entry = await addEntry(ana);
  const path = await addPhoto(ana, entry);
  await ana.api.from("entries").delete().eq("id", entry);
  const exists = async () => (await sql("select 1 from storage.objects where name = $1", [path])).length > 0;
  expect(await exists()).toBe(true);
  await removeLeftoverFiles(admin);
  expect(await exists()).toBe(false);
});
