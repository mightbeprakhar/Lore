import { expect, test, type Page } from "@playwright/test";
import { createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { logIn } from "../helpers/browser";
import { lockNew, openNow } from "../helpers/letters";
import { sql } from "../helpers/database";

let account: TestAccount;
test.beforeEach(async ({ page }) => {
  account = await createAccount();
  await logIn(page, account);
});
test.afterEach(() => removeAccounts(account));

const everythingOnDevice = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }));

test("write a letter, lock it, and it is gone from the screen, the device and the API", async ({ page }) => {
  await page.getByRole("link", { name: "Letters" }).click();
  await page.getByRole("link", { name: "Write a letter" }).click();
  await page.getByLabel("Your letter").fill("Did you learn to swim?");
  await page.getByRole("button", { name: "Choose when it opens" }).click();
  await expect(page.getByLabel("Birthday month")).toBeHidden();
  await page.getByLabel("On my next birthday").check();
  await page.getByLabel("Birthday month").selectOption("February");
  await page.getByLabel("Birthday day").fill("30");
  await page.getByRole("button", { name: "Lock it" }).click();
  await expect(page.getByText("That isn't a day in the calendar.")).toBeVisible();
  await page.getByLabel("Birthday day").fill("28");
  await page.getByRole("button", { name: "Lock it" }).click();

  const locked = page.getByRole("region", { name: "Locked lore" });
  await expect(locked).toContainText(/Opens 28 February \d{4} at 0?8:00/);
  expect(await page.content()).not.toContain("learn to swim");
  expect(await everythingOnDevice(page)).not.toContain("learn to swim");
  expect((await account.api.from("letter_contents").select()).data).toEqual([]);

  const [{ id }] = await sql<{ id: string }>("select id from letters where user_id = $1", [account.id]);
  await page.goto(`/letters/read?id=${id}`);
  await expect(page.getByText("This letter is still locked")).toBeVisible();
  await page.goto(`/letters/write?id=${id}`);
  await expect(page.getByText("This draft isn't here.")).toBeVisible();
});

test("a surprise letter doesn't say when it opens, and can be deleted after confirming", async ({ page }) => {
  await lockNew(account, { p_choice: "surprise" });
  await page.goto("/letters");
  const locked = page.getByRole("region", { name: "Locked lore" });
  await expect(locked).toContainText("Opens on a surprise date.");
  await locked.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(locked).toBeVisible();
  await locked.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(locked).toBeHidden();
});

test("lore unlocked: read it, reply, and start next year's letter", async ({ page }) => {
  const id = await lockNew(account, { p_choice: "week", p_every_year: true }, "Hello from last year");
  await openNow(id);
  await page.reload();
  await expect(page.getByText("Lore unlocked.")).toBeVisible();
  await page.getByRole("link", { name: "Read it" }).click();
  await expect(page.getByText("Hello from last year")).toBeVisible();

  await page.getByLabel("Write back, if you like").fill("Hello back");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Write back, if you like")).toHaveValue("Hello back");

  expect((await account.api.from("letters").select()).data).toHaveLength(1);
  await page.getByRole("button", { name: "Start next year's letter" }).click();
  await page.getByLabel("Your letter").fill("Hello again");
  await page.getByRole("button", { name: "Choose when it opens" }).click();
  await expect(page.getByLabel("On a date I pick")).toBeChecked();
  await expect(page.getByLabel(/^Every year/)).toBeChecked();
  const [{ planned }] = await sql<{ planned: string }>(
    "select planned_on::text as planned from letter_contents where planned_on is not null and user_id = $1",
    [account.id],
  );
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue(planned);

  await page.goto("/lore");
  await expect(page.getByRole("heading", { name: "My lore" })).toBeVisible();
  await expect(page.getByText("Lore unlocked.")).toBeHidden();
});
