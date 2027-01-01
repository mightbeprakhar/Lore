// Waits for a real letter to open, with nothing faked. Takes a little over 2 minutes.
import { afterAll, beforeAll, expect, test } from "vitest";
import { createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { lockNew } from "../helpers/letters";

let ana: TestAccount;
beforeAll(async () => {
  ana = await createAccount();
});
afterAll(() => removeAccounts(ana));

test("a 2-minute letter stays sealed until the database clock says so", async () => {
  const id = await lockNew(ana, { p_choice: "two_minutes" }, "Two minutes ago");
  const { data: letter } = await ana.api.from("letters").select("shown_open_at").eq("id", id).single();
  const opensAt = new Date(letter!.shown_open_at).getTime();

  let early = 0;
  for (;;) {
    const askedAt = Date.now();
    const { data } = await ana.api.from("letter_contents").select("body").eq("letter_id", id);
    if (data!.length > 0) {
      expect(data).toEqual([{ body: "Two minutes ago" }]);
      break;
    }
    early += 1;
    expect(askedAt).toBeLessThan(opensAt + 5000);
    await new Promise((done) => setTimeout(done, 1000));
  }
  expect(Date.now()).toBeGreaterThanOrEqual(opensAt - 1000);
  expect(early).toBeGreaterThan(100);
}, 150_000);
