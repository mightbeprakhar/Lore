import { expect, type Page } from "@playwright/test";
import type { TestAccount } from "./accounts";

export async function logIn(page: Page, account: TestAccount): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "My lore" })).toBeVisible();
}

/** Waits until the app has stored its own pages, so it can open offline. */
export async function readyForOffline(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

/** Reads the newest email to an address from the local inbox. */
export async function latestEmail(address: string): Promise<{ subject: string; text: string; html: string }> {
  const inbox = "http://127.0.0.1:54324/api/v1";
  let id = "";
  await expect
    .poll(async () => {
      const found = await (await fetch(`${inbox}/search?query=${encodeURIComponent(`to:"${address}"`)}`)).json();
      id = found.messages[0]?.ID ?? "";
      return id;
    }, { timeout: 10_000 })
    .not.toBe("");
  const message = await (await fetch(`${inbox}/message/${id}`)).json();
  return { subject: message.Subject, text: message.Text, html: message.HTML };
}
