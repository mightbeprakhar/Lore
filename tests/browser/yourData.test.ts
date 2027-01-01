import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { logIn } from "../helpers/browser";
import { fillDiary, PHOTO_BYTES, SEALED_TEXT } from "../helpers/fullDiary";
import { findTraces } from "../helpers/traces";

let account: TestAccount;
test.beforeEach(async ({ page }) => {
  account = await createAccount();
  await logIn(page, account);
});
test.afterEach(() => removeAccounts(account));

test("the export matches the data, with sealed letters listed but not shown", async ({ page }) => {
  const diary = await fillDiary(account);
  await page.goto("/your-data");
  await expect(page.getByText(/Letters that are still locked are listed, but without their text/)).toBeVisible();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export everything" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^lore-export-\d{4}-\d{2}-\d{2}\.zip$/);
  await expect(page.getByText("3 entries, 3 photos and 4 letters, 2 of them still locked")).toBeVisible();

  const files = unzipSync(readFileSync(await download.path()));
  const text = (name: string) => Buffer.from(files[name]).toString("utf8");
  const names = Object.keys(files);
  const everything = JSON.parse(text("everything.json"));

  // Entries: same ids, days and text, in both the JSON and the Markdown.
  expect(everything.entries).toHaveLength(3);
  for (const { p_id, p_entry_date, p_body } of diary.entries) {
    const entry = everything.entries.find(({ id }: { id: string }) => id === p_id);
    expect(entry).toMatchObject({ entry_date: p_entry_date, body: p_body });
    const markdown = text(`entries/${p_entry_date}-${String(p_id).slice(0, 8)}.md`);
    expect(markdown).toContain(p_body as string);
    for (const photo of entry.photos) expect(markdown).toContain(`](../${photo.file})`);
  }

  // Photos: every file is there, byte for byte.
  const photoFiles = names.filter((name) => name.startsWith("photos/"));
  expect(photoFiles).toHaveLength(3);
  for (const name of photoFiles) expect(Buffer.from(files[name]).equals(PHOTO_BYTES)).toBe(true);

  // Letters.
  const letter = (id: string) => everything.letters.find((one: { id: string }) => one.id === id);
  expect(letter(diary.letters.draft)).toMatchObject({ status: "draft", text: "Still a draft" });
  expect(letter(diary.letters.unlocked)).toMatchObject({ status: "unlocked", text: "Hello, me", reply: { body: "Hello back" } });
  expect(letter(diary.letters.sealed)).toMatchObject({ status: "sealed", text: null });
  expect(letter(diary.letters.sealed).shown_open_at).not.toBeNull();
  expect(letter(diary.letters.surprise)).toMatchObject({ status: "sealed", text: null, shown_open_at: null, opened_at: null });
  expect(names.filter((name) => name.startsWith("letters/"))).toHaveLength(4);
  for (const name of names) expect(text(name), name).not.toContain(SEALED_TEXT);

  expect(everything.account).toMatchObject({ email: account.email, time_zone: "UTC" });
  expect(everything.writing_reminder).toMatchObject({ frequency: "weekly", weekday: 5 });
});

test("more than a thousand entries all make it into the export", async ({ page }) => {
  const { sql } = await import("../helpers/database");
  await sql(
    `insert into entries (id, user_id, entry_date, body, revision)
     select gen_random_uuid(), $1, date '2020-01-01' + n, 'Number ' || n, gen_random_uuid() from generate_series(1, 1234) n`,
    [account.id],
  );
  await page.goto("/your-data");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export everything" }).click();
  const files = unzipSync(readFileSync(await (await downloading).path()));
  expect(Object.keys(files).filter((name) => name.startsWith("entries/"))).toHaveLength(1234);
});

test("deleting the account asks first, then leaves nothing on the server or the device", async ({ page }) => {
  await fillDiary(account);
  await page.getByRole("link", { name: /^Write/ }).click();
  await page.getByLabel("What happened?").fill("My last words here");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.goto("/your-data");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByLabel("Type delete to confirm").fill("nope");
  await page.getByRole("button", { name: "Delete everything" }).click();
  expect((await account.api.from("entries").select("id")).data).toHaveLength(4);

  await page.getByLabel("Type delete to confirm").fill("delete");
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByRole("link", { name: "Sign up" })).toBeVisible();
  expect(await findTraces(account.id, account.email)).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test("the delete address does nothing without a valid login", async ({ request }) => {
  expect((await request.delete("/api/account")).status()).toBe(401);
  const headers = { authorization: "Bearer made-up" };
  expect((await request.delete("/api/account", { headers })).status()).toBe(401);
  expect((await account.api.from("profiles").select("user_id")).data).toHaveLength(1);
});
