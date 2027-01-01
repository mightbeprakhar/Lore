import { expect, test } from "@playwright/test";
import { createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { logIn, readyForOffline } from "../helpers/browser";
import { emailsTo } from "../helpers/inbox";
import { lockNew, openNow } from "../helpers/letters";

let account: TestAccount;
test.beforeEach(async () => {
  account = await createAccount();
});
test.afterEach(() => removeAccounts(account));

test("the database's own schedule gets the email sent, with nobody pressing anything", async () => {
  test.setTimeout(100_000);
  const id = await lockNew(account, { p_choice: "week" });
  await openNow(id);
  await expect.poll(async () => (await emailsTo(account.email)).length, { timeout: 90_000, intervals: [2000] }).toBe(1);
});

test("the job can't be started from outside", async ({ request }) => {
  const response = await request.post("/api/jobs/notifications");
  expect(response.status()).toBe(401);
});

test("reminders are off at first and can be set and turned off", async ({ page }) => {
  await logIn(page, account);
  await page.goto("/settings");
  await expect(page.getByText(/iPhone and iPad need Lore added to the Home Screen/)).toBeVisible();
  await expect(page.getByLabel("How often")).toHaveValue("off");
  await page.getByLabel("How often").selectOption("Every week");
  await page.getByLabel("Day of the week").selectOption("Friday");
  await page.getByLabel(/^Time \(/).fill("21:30");
  await page.getByRole("button", { name: "Save reminders" }).click();
  await expect(page.getByText("Reminders saved.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Day of the week")).toHaveValue("5");
  await expect(page.getByLabel(/^Time \(/)).toHaveValue("21:30");
  await page.getByLabel("How often").selectOption("Off");
  await page.getByRole("button", { name: "Save reminders" }).click();
  await expect(page.getByText("Reminders saved.")).toBeVisible();
  expect((await account.api.from("reminders").select()).data).toEqual([]);
});

test("an arriving push shows a notification that says only that a letter is ready", async ({ page, context }) => {
  await context.grantPermissions(["notifications"]);
  await logIn(page, account);
  await readyForOffline(page);

  const devtools = await context.newCDPSession(page);
  let registrationId = "";
  devtools.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
    registrationId = registrations[0]?.registrationId ?? registrationId;
  });
  await devtools.send("ServiceWorker.enable");
  await expect.poll(() => registrationId).not.toBe("");
  const body = "A letter you wrote to your future self is ready to read.";
  await devtools.send("ServiceWorker.deliverPushMessage", {
    origin: "http://localhost:3000",
    registrationId,
    data: JSON.stringify({ title: "Lore", body, path: "/letters", tag: "1" }),
  });
  const shown = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return (await registration.getNotifications()).map(({ title, body }) => ({ title, body }));
    });
  await expect.poll(shown).toEqual([{ title: "Lore", body }]);
});

test("the app can be installed", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ name: "Lore", display: "standalone", start_url: "/lore" });
  for (const { src } of manifest.icons) expect((await request.get(src)).ok()).toBe(true);
});

test.describe("on an iPhone", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });
  test("settings explain how to add the app to the Home Screen", async ({ page }) => {
    await logIn(page, account);
    await page.goto("/settings");
    await expect(page.getByText(/tap Share, then Add to Home Screen/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Turn on notifications/ })).toBeHidden();
  });
});
