import { expect, test, type Page } from "@playwright/test";
import { admin, createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { logIn, readyForOffline } from "../helpers/browser";
import { addLocation, metadataParts } from "../helpers/photoWithLocation";

let account: TestAccount;
test.beforeEach(async ({ page }) => {
  account = await createAccount();
  await logIn(page, account);
});
test.afterEach(() => removeAccounts(account));

async function makePhoto(page: Page, width: number, height: number): Promise<Buffer> {
  const url = await page.evaluate(
    ([width, height]) => {
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      const context = canvas.getContext("2d")!;
      context.fillStyle = "teal";
      context.fillRect(0, 0, width, height);
      return canvas.toDataURL("image/jpeg");
    },
    [width, height],
  );
  return addLocation(Buffer.from(url.split(",")[1], "base64"));
}

const asFile = (name: string, buffer: Buffer) => ({ name, mimeType: "image/jpeg", buffer });
const uploads = async () => (await admin.storage.from("photos").list(account.id)).data ?? [];

test("a photo alone makes an entry, and arrives smaller, upright and without its location", async ({ page }) => {
  const original = await makePhoto(page, 3000, 1500);
  expect(metadataParts(original)).toContain("Exif");

  await page.getByRole("link", { name: /^Write/ }).click();
  await page.getByLabel(/^Add photos/).setInputFiles(asFile("beach.jpg", original));
  await expect(page.getByRole("img", { name: "Photo 1" })).toBeVisible();
  await expect.poll(async () => (await uploads()).length).toBe(1);
  await expect(page.getByText("waiting to upload")).toBeHidden();

  const { data: rows } = await account.api.from("photos").select("path, width, height");
  // The phone said the picture was sideways, so 3000 by 1500 becomes tall.
  expect(rows).toEqual([expect.objectContaining({ width: 1024, height: 2048 })]);
  const { data: file } = await admin.storage.from("photos").download(rows![0].path);
  const uploaded = Buffer.from(await file!.arrayBuffer());
  expect(metadataParts(uploaded).filter((part) => part !== "JFIF" && part !== "ICC_")).toEqual([]);
  expect(uploaded.includes("Exif")).toBe(false);
  expect(uploaded.length).toBeGreaterThan(1000);

  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("1 photo")).toBeVisible();
  await page.getByText("1 photo").click();
  const shown = page.getByRole("img", { name: "Photo 1" });
  await expect.poll(() => shown.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1024);
  expect(await shown.getAttribute("src")).toContain("token=");

  await page.getByRole("button", { name: "Remove photo" }).click();
  await page.getByRole("button", { name: "Remove it" }).click();
  await expect(shown).toBeHidden();
  await expect.poll(async () => (await uploads()).length).toBe(0);
});

test("photos added offline wait on the device and upload later", async ({ page, context }) => {
  await readyForOffline(page);
  const photo = await makePhoto(page, 400, 300);
  await page.getByRole("link", { name: /^Write/ }).click();
  await expect(page.getByLabel("What happened?")).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel(/^Add photos/).setInputFiles([asFile("a.jpg", photo), asFile("b.jpg", photo)]);
  await expect(page.getByText("waiting to upload")).toHaveCount(2);
  await page.reload();
  await expect(page.getByText("waiting to upload")).toHaveCount(2);

  await context.setOffline(false);
  await expect(page.getByText("waiting to upload")).toHaveCount(0);
  await expect.poll(async () => (await uploads()).length).toBe(2);
  expect((await account.api.from("entries").select("id")).data).toHaveLength(1);
});

test("a fifth photo is turned away, and a broken file gets a clear message", async ({ page }) => {
  const photo = await makePhoto(page, 40, 30);
  await page.getByRole("link", { name: /^Write/ }).click();
  await page.getByLabel(/^Add photos/).setInputFiles(asFile("broken.jpg", Buffer.from("not a photo")));
  await expect(page.getByText("This photo couldn't be opened.")).toBeVisible();
  await page.getByLabel(/^Add photos/).setInputFiles(Array.from({ length: 5 }, (_, n) => asFile(`${n}.jpg`, photo)));
  await expect(page.getByRole("img")).toHaveCount(4);
  await expect(page.getByText("There is room for 4 photos here.")).toBeVisible();
  await expect(page.getByLabel(/^Add photos/)).toBeHidden();
});
