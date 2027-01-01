import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { admin } from "../helpers/accounts";
import { latestEmail } from "../helpers/browser";
import { sql } from "../helpers/database";

test("sign up, confirm by email, log out, reset the password, log in", async ({ browser }) => {
  const context = await browser.newContext({ timezoneId: "Asia/Kolkata" });
  const page = await context.newPage();
  const email = `test-${randomUUID()}@example.com`;

  await page.goto("/");
  await expect(page.getByText("Every day is part of the story.")).toBeVisible();
  await expect(page.getByText("isn't end-to-end encrypted")).toBeVisible();
  await page.getByRole("link", { name: "Sign up" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^Password/).fill("first-password");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  await page.goto(linkIn((await latestEmail(email)).html));
  await expect(page.getByRole("heading", { name: "My lore" })).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByLabel("Your time zone")).toHaveValue(/Asia\/(Kolkata|Calcutta)/);
  await page.getByLabel("Your time zone").selectOption("Europe/Paris");
  await page.getByRole("button", { name: "Save time zone" }).click();
  await expect(page.getByText("Time zone saved.")).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();

  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect.poll(async () => (await latestEmail(email)).subject).toMatch(/reset/i);
  await page.goto(linkIn((await latestEmail(email)).html));
  await page.getByLabel(/^New password/).fill("second-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("heading", { name: "My lore" })).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("first-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("That email and password don't match.")).toBeVisible();
  await page.getByLabel("Password").fill("second-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "My lore" })).toBeVisible();

  const [person] = await sql<{ id: string; time_zone: string }>(
    "select u.id, p.time_zone from auth.users u join public.profiles p on p.user_id = u.id where u.email = $1",
    [email],
  );
  expect(person.time_zone).toBe("Europe/Paris");
  await admin.auth.admin.deleteUser(person.id);
  await context.close();
});

test("diary pages send logged-out visitors to log in", async ({ page }) => {
  await page.goto("/lore");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
});

function linkIn(html: string): string {
  return html.match(/href="([^"]+)"/)![1].replaceAll("&amp;", "&");
}
