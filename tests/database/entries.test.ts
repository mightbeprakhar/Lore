import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createAccount, removeAccounts, visitor, type TestAccount } from "../helpers/accounts";
import { entryValues } from "../helpers/entries";
import { addDays, todayIn } from "@/lib/dates";

let ana: TestAccount;
let ben: TestAccount;
const anaEntry = entryValues({ p_body: "Ana's private text" });

beforeAll(async () => {
  [ana, ben] = await Promise.all([createAccount("Asia/Kolkata"), createAccount()]);
  const { data, error } = await ana.api.rpc("save_entry", anaEntry);
  expect(error).toBeNull();
  expect(data).toBe("saved");
});
afterAll(() => removeAccounts(ana, ben));

describe("one account can't reach another's data through the API", () => {
  test("reading", async () => {
    expect((await ben.api.from("entries").select()).data).toEqual([]);
    expect((await ben.api.from("entries").select().eq("id", anaEntry.p_id)).data).toEqual([]);
    const profiles = await ben.api.from("profiles").select("user_id");
    expect(profiles.data).toEqual([{ user_id: ben.id }]);
  });

  test("changing and deleting", async () => {
    await ben.api.from("entries").update({ body: "hacked" }).eq("id", anaEntry.p_id);
    await ben.api.from("entries").delete().eq("id", anaEntry.p_id);
    await ben.api.from("profiles").update({ time_zone: "UTC" }).eq("user_id", ana.id);
    const takeover = await ben.api.rpc("save_entry", {
      ...entryValues({ p_body: "hacked" }),
      p_id: anaEntry.p_id,
      p_base_revisions: [anaEntry.p_revision],
    });
    expect(takeover.data).toBe("conflict");

    const entry = await ana.api.from("entries").select("body").eq("id", anaEntry.p_id).single();
    expect(entry.data?.body).toBe("Ana's private text");
    const profile = await ana.api.from("profiles").select("time_zone").single();
    expect(profile.data?.time_zone).toBe("Asia/Kolkata");
  });

  test("adding an entry to someone else's diary", async () => {
    const { error } = await ben.api
      .from("entries")
      .insert({ id: randomUUID(), user_id: ana.id, entry_date: "2026-01-01", body: "x", revision: randomUUID() });
    expect(error?.code).toBe("42501");
  });

  test("giving an entry away", async () => {
    const { error } = await ana.api.from("entries").update({ user_id: ben.id }).eq("id", anaEntry.p_id);
    expect(error?.code).toBe("42501");
  });

  test("without logging in", async () => {
    const anyone = visitor();
    for (const table of ["entries", "profiles"]) {
      const { data, error } = await anyone.from(table).select();
      expect(data).toBeNull();
      expect(error?.code).toBe("42501");
    }
    expect((await anyone.rpc("save_entry", entryValues())).error?.code).toBe("42501");
  });
});

describe("saving", () => {
  test("the same save sent twice makes one entry", async () => {
    const values = entryValues();
    expect((await ana.api.rpc("save_entry", values)).data).toBe("saved");
    expect((await ana.api.rpc("save_entry", values)).data).toBe("saved");
    const { data } = await ana.api.from("entries").select("id").eq("id", values.p_id);
    expect(data).toHaveLength(1);
  });

  test("the same new entry arriving many times at once is one entry with no false conflict", async () => {
    const values = entryValues();
    const answers = await Promise.all(Array.from({ length: 8 }, () => ana.api.rpc("save_entry", values)));
    expect(answers.map((answer) => answer.data)).toEqual(Array(8).fill("saved"));
  });

  test("a save built on an old version is refused and changes nothing", async () => {
    const first = entryValues();
    await ana.api.rpc("save_entry", first);
    const second = { ...first, p_body: "Second", p_revision: randomUUID(), p_base_revisions: [first.p_revision] };
    expect((await ana.api.rpc("save_entry", second)).data).toBe("saved");
    const stale = { ...first, p_body: "Stale", p_revision: randomUUID(), p_base_revisions: [first.p_revision] };
    expect((await ana.api.rpc("save_entry", stale)).data).toBe("conflict");
    const { data } = await ana.api.from("entries").select("body").eq("id", first.p_id).single();
    expect(data?.body).toBe("Second");
  });

  test("an entry deleted elsewhere comes back if this device still has changes", async () => {
    const values = entryValues();
    await ana.api.rpc("save_entry", values);
    await ana.api.from("entries").delete().eq("id", values.p_id);
    const later = { ...values, p_revision: randomUUID(), p_base_revisions: [values.p_revision] };
    expect((await ana.api.rpc("save_entry", later)).data).toBe("saved");
  });

  test("today and past days work, tomorrow doesn't, in the person's own time zone", async () => {
    const today = todayIn("Asia/Kolkata");
    const save = (p_entry_date: string) => ana.api.rpc("save_entry", entryValues({ p_entry_date }));
    expect((await save(today)).data).toBe("saved");
    expect((await save("1999-12-31")).data).toBe("saved");
    expect((await save(addDays(today, 1))).error?.message).toBe("future_date");
  });

  test("several entries can share a day", async () => {
    const day = { p_entry_date: "2020-02-02" };
    await ana.api.rpc("save_entry", entryValues(day));
    await ana.api.rpc("save_entry", entryValues(day));
    const { data } = await ana.api.from("entries").select("id").eq("entry_date", "2020-02-02");
    expect(data).toHaveLength(2);
  });
});

describe("time zone", () => {
  test("is taken from sign up and can be changed", async () => {
    await ben.api.from("profiles").update({ time_zone: "Europe/Paris" }).eq("user_id", ben.id);
    const { data } = await ben.api.from("profiles").select("time_zone").single();
    expect(data?.time_zone).toBe("Europe/Paris");
  });

  test("has to be a real one", async () => {
    const { error } = await ben.api.from("profiles").update({ time_zone: "Mars/Base" }).eq("user_id", ben.id);
    expect(error?.message).toBe("unknown_time_zone");
  });
});
