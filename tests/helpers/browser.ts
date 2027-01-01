import { expect, type Page } from "@playwright/test";
import type { TestAccount } from "./accounts";
import { type Email, emailsTo } from "./inbox";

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

/** Waits for an email to arrive and returns the newest one. */
export async function latestEmail(address: string): Promise<Email> {
  await expect.poll(async () => (await emailsTo(address)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  return (await emailsTo(address))[0];
}
