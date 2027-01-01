import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { sql } from "../helpers/database";

let ana: TestAccount;
let ben: TestAccount;

beforeAll(async () => {
  [ana, ben] = await Promise.all([createAccount(), createAccount()]);
});
afterAll(() => removeAccounts(ana, ben));

async function add(account: TestAccount, ...dates: string[]) {
  for (const date of dates) {
    await sql("insert into entries (id, user_id, entry_date, body, revision) values ($1, $2, $3, $4, $5)", [
      randomUUID(),
      account.id,
      date,
      `About ${date}`,
      randomUUID(),
    ]);
  }
}

async function pastYears(account: TestAccount, day: string) {
  const { data } = await account.api.rpc("list_past_years", { p_day: day });
  return data.map((entry: { entry_date: string }) => entry.entry_date);
}

test("pages cover every entry once, newest day first, even when days and times repeat", async () => {
  await sql(
    `insert into entries (id, user_id, entry_date, body, written_at, revision)
     select gen_random_uuid(), $1, date '2010-01-01' + n / 3, 'n' || n, timestamptz '2020-01-01' + n / 2 * interval '1 second', gen_random_uuid()
     from generate_series(1, 95) n`,
    [ben.id],
  );
  const seen: { id: string; entry_date: string; written_at: string }[] = [];
  for (;;) {
    const last = seen.at(-1);
    const { data } = await ben.api.rpc("list_entries", {
      p_limit: 20,
      p_after_date: last?.entry_date,
      p_after_written_at: last?.written_at,
      p_after_id: last?.id,
    });
    if (data.length === 0) break;
    seen.push(...data);
  }
  expect(seen).toHaveLength(95);
  expect(new Set(seen.map((entry) => entry.id)).size).toBe(95);
  const days = seen.map((entry) => entry.entry_date);
  expect(days).toEqual([...days].sort().reverse());
  expect((await ana.api.rpc("list_entries", { p_limit: 20 })).data).toEqual([]);
});

test("this day in past years finds the same day, and only earlier years", async () => {
  await add(ana, "2023-07-09", "2025-07-09", "2025-07-10", "2026-07-09");
  await add(ben, "2024-07-09");
  expect(await pastYears(ana, "2026-07-09")).toEqual(["2025-07-09", "2023-07-09"]);
  expect(await pastYears(ana, "2026-03-03")).toEqual([]);
});

test("29 February shows on the 28th in years without one", async () => {
  await add(ana, "2024-02-28", "2024-02-29");
  expect(await pastYears(ana, "2026-02-28")).toEqual(["2024-02-29", "2024-02-28"]);
  expect(await pastYears(ana, "2028-02-28")).toEqual(["2024-02-28"]);
  expect(await pastYears(ana, "2028-02-29")).toEqual(["2024-02-29"]);
});
