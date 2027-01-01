import { expect, test } from "@playwright/test";
import { createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { logIn } from "../helpers/browser";
import { sql } from "../helpers/database";
import { defaultEntryDate } from "@/lib/dates";

let account: TestAccount;
test.beforeEach(async () => {
  account = await createAccount();
});
test.afterEach(() => removeAccounts(account));

test("500 entries load in pages and scroll smoothly", async ({ page }) => {
  await sql(
    `insert into entries (id, user_id, entry_date, body, written_at, revision)
     select gen_random_uuid(), $1, current_date - 2 - n, 'Entry number ' || n || '. ' || repeat('Some words about the day. ', 5 + n % 40),
       now() - n * interval '1 day', gen_random_uuid()
     from generate_series(1, 500) n`,
    [account.id],
  );
  await logIn(page, account);
  await expect(page.getByText("Entry number 1.")).toBeVisible();
  expect(await page.locator(".entry").count()).toBeLessThan(100);

  // Scrolls about three screens a second like a thumb would, timing every frame.
  const frames = await page.evaluate(async () => {
    const gaps: number[] = [];
    let before = performance.now();
    const started = before;
    while (document.querySelectorAll("section[aria-label='All lore'] .entry").length < 500 || innerHeight + scrollY < document.body.scrollHeight - 5) {
      await new Promise(requestAnimationFrame);
      const now = performance.now();
      gaps.push(now - before);
      before = now;
      scrollBy(0, 120);
      if (now - started > 30_000) break;
    }
    return gaps;
  });
  expect(await page.locator("section[aria-label='All lore'] .entry").count()).toBe(500);
  await expect(page.getByText("Entry number 500.")).toBeVisible();

  const sorted = [...frames].sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length * 0.95)];
  const slow = frames.filter((gap) => gap > 50).length / frames.length;
  console.log(`${frames.length} frames, 95% within ${typical.toFixed(1)} ms, slowest ${sorted.at(-1)!.toFixed(0)} ms, ${(slow * 100).toFixed(1)}% over 50 ms`);
  expect(typical).toBeLessThan(34); // At least 30 frames a second nearly all the time.
  expect(slow).toBeLessThan(0.02);
});

test("an entry is in the list as soon as the editor is closed", async ({ page }) => {
  await logIn(page, account);
  await page.getByRole("link", { name: /^Write/ }).click();
  await page.getByLabel("What happened?").fill("Straight back to the list.");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("region", { name: "All lore" })).toContainText("Straight back to the list.");
});

test("this day in past years appears only when there is something to show", async ({ page }) => {
  await logIn(page, account);
  await expect(page.getByText("Your story starts whenever you like.")).toBeVisible();
  await expect(page.getByText("This day in past years")).toBeHidden();

  const day = defaultEntryDate("UTC");
  await sql(
    `insert into entries (id, user_id, entry_date, body, revision)
     values (gen_random_uuid(), $1, $2::date - interval '1 year', 'One year back', gen_random_uuid())`,
    [account.id, day],
  );
  await page.reload();
  const past = page.getByRole("region", { name: "This day in past years" });
  await expect(past.getByText("1 year ago")).toBeVisible();
  await expect(past.getByText("One year back")).toBeVisible();
});
