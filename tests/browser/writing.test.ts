import { expect, test } from "@playwright/test";
import { createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { logIn, readyForOffline } from "../helpers/browser";

let account: TestAccount;
test.beforeEach(async () => {
  account = await createAccount();
});
test.afterEach(() => removeAccounts(account));

const savedEntries = async () => (await account.api.from("entries").select("id, body")).data;

test("write, autosave, reload, edit and delete", async ({ page }) => {
  await logIn(page, account);
  await page.getByRole("link", { name: /^Write/ }).click();
  await page.getByLabel("What happened?").fill("A quiet morning.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("What happened?")).toHaveValue("A quiet morning.");
  await page.getByLabel("What happened?").fill("A loud morning.");
  await page.getByLabel("Which day is this about?").fill("2020-02-29");
  await expect(page.getByRole("heading", { name: "Lore for Saturday 29 February 2020" })).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const { data } = await account.api.from("entries").select("body, entry_date");
  expect(data).toEqual([{ body: "A loud morning.", entry_date: "2020-02-29" }]);

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(page.getByRole("heading", { name: "My lore" })).toBeVisible();
  expect(await savedEntries()).toEqual([]);
});

test("typing, going offline and reloading loses nothing", async ({ page, context }) => {
  await logIn(page, account);
  await readyForOffline(page);
  await page.getByRole("link", { name: /^Write/ }).click();
  const box = page.getByLabel("What happened?");
  await box.fill("Before the tunnel.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await context.setOffline(true);
  await box.pressSequentially(" Inside the tunnel.");
  await page.reload(); // Straight away, before any autosave could run.
  await expect(box).toHaveValue("Before the tunnel. Inside the tunnel.");
  await expect(page.getByText(/Saved on this device/)).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  expect(await savedEntries()).toEqual([
    expect.objectContaining({ body: "Before the tunnel. Inside the tunnel." }),
  ]);
});

test("text typed offline is sent the next time the app opens, even if the tab was closed", async ({ page, context }) => {
  await logIn(page, account);
  await readyForOffline(page);
  await context.setOffline(true);
  await page.goto("/write");
  await page.getByLabel("What happened?").fill("Typed with no signal.");
  await page.goto("/lore");
  await expect(page.getByRole("region", { name: "Waiting to sync" })).toContainText("Typed with no signal.");
  await page.close();

  await context.setOffline(false);
  await (await context.newPage()).goto("/lore");
  await expect.poll(savedEntries).toEqual([expect.objectContaining({ body: "Typed with no signal." })]);
});

test("a change made on another device is kept next to this one", async ({ page, browser }) => {
  await logIn(page, account);
  await page.getByRole("link", { name: /^Write/ }).click();
  await page.getByLabel("What happened?").fill("From my phone.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  const laptop = await (await browser.newContext()).newPage();
  await logIn(laptop, account);
  await laptop.goto(page.url());
  await laptop.getByLabel("What happened?").fill("From my laptop.");
  await expect(laptop.getByText("Saved", { exact: true })).toBeVisible();

  await page.getByLabel("What happened?").fill("From my phone, again.");
  await expect(page.getByText(/both versions were kept/)).toBeVisible();
  await expect.poll(async () => (await savedEntries())?.map((entry) => entry.body).sort()).toEqual([
    "From my laptop.",
    "From my phone, again.",
  ]);
});

test("the same lore open in a second tab waits for the first", async ({ page, context }) => {
  await logIn(page, account);
  await page.getByRole("link", { name: /^Write/ }).click();
  await page.getByLabel("What happened?").fill("Tab one.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByText(/open in another tab/)).toBeVisible();
  await page.close();
  await expect(second.getByLabel("What happened?")).toHaveValue("Tab one.");
});
