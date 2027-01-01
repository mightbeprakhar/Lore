import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createAccount, removeAccounts, visitor, type TestAccount } from "../helpers/accounts";
import { sql, tryAs } from "../helpers/database";
import { lockNew, openNow, saveDraft } from "../helpers/letters";
import { addDays, todayIn } from "@/lib/dates";

const ZONE = "Asia/Kolkata";
let ana: TestAccount;
let ben: TestAccount;

beforeAll(async () => {
  [ana, ben] = await Promise.all([createAccount(ZONE), createAccount()]);
});
afterAll(() => removeAccounts(ana, ben));

const contentsOf = async (account: TestAccount, id: string) =>
  (await account.api.from("letter_contents").select().eq("letter_id", id)).data;
const letterOf = async (id: string) => (await ana.api.from("letters").select().eq("id", id).single()).data;

describe("a locked letter", () => {
  test("gives its owner no text and no contents row, however they ask", async () => {
    const id = await lockNew(ana, { p_choice: "week" }, "Secret plan");
    expect(await contentsOf(ana, id)).toEqual([]);
    expect((await ana.api.from("letter_contents").select("body").ilike("body", "%Secret%")).data).toEqual([]);
    expect((await ana.api.from("letters").select("*, letter_contents(*)").eq("id", id).single()).data).toMatchObject({
      letter_contents: null,
    });
    const count = await ana.api.from("letter_contents").select("*", { count: "exact", head: true }).eq("letter_id", id);
    expect(count.count).toBe(0);
  });

  test("shows its date, unless it is a surprise", async () => {
    const plain = await letterOf(await lockNew(ana, { p_choice: "week" }));
    expect(plain.shown_open_at).not.toBeNull();

    const id = await lockNew(ana, { p_choice: "surprise" });
    const surprise = await letterOf(id);
    expect(surprise).toMatchObject({ is_surprise: true, shown_open_at: null, is_locked: true });
    const [{ open_at }] = await sql<{ open_at: Date }>("select open_at from letter_contents where letter_id = $1", [id]);
    const everything = JSON.stringify([surprise, await contentsOf(ana, id), (await ana.api.from("profiles").select()).data]);
    expect(everything).not.toContain(open_at.toISOString().slice(0, 10));
  });

  test("can't be changed, moved or locked again", async () => {
    const { id, revision } = await saveDraft(ana, "Original");
    await ana.api.rpc("lock_letter", { p_id: id, p_revision: revision, p_choice: "week" });
    const before = await sql("select * from letter_contents join letters on id = letter_id where id = $1", [id]);

    const save = { p_id: id, p_body: "Edited", p_revision: randomUUID(), p_base_revisions: [revision] };
    expect((await ana.api.rpc("save_letter", save)).data).toBe("locked");
    const again = { p_id: id, p_revision: revision, p_choice: "month" };
    expect((await ana.api.rpc("lock_letter", again)).error?.message).toBe("already_locked");
    const past = new Date(0).toISOString();
    const attempts = await Promise.all([
      ana.api.from("letter_contents").update({ body: "Edited" }).eq("letter_id", id),
      ana.api.from("letter_contents").update({ open_at: past }).eq("letter_id", id),
      ana.api.from("letter_contents").delete().eq("letter_id", id),
      ana.api.from("letters").update({ is_locked: false }).eq("id", id),
      ana.api.from("letters").update({ shown_open_at: past }).eq("id", id),
      ana.api.from("letters").insert({ id: randomUUID() }),
    ]);
    expect(attempts.map((attempt) => attempt.error?.code)).toEqual(Array(6).fill("42501"));
    await ana.api.rpc("mark_letter_read", { p_id: id });

    expect(await sql("select * from letter_contents join letters on id = letter_id where id = $1", [id])).toEqual(before);
  });

  test("doesn't move when the person changes their time zone", async () => {
    const id = await lockNew(ben, { p_choice: "week" });
    const at = () => sql("select open_at from letter_contents where letter_id = $1", [id]);
    const before = await at();
    await ben.api.from("profiles").update({ time_zone: "Pacific/Kiritimati" }).eq("user_id", ben.id);
    expect(await at()).toEqual(before);
    await ben.api.from("profiles").update({ time_zone: "UTC" }).eq("user_id", ben.id);
  });

  test("can't be replied to, or used to start next year's letter", async () => {
    const id = await lockNew(ana, { p_choice: "week", p_every_year: true });
    const reply = { p_letter_id: id, p_body: "Hi", p_written_at: null, p_revision: randomUUID(), p_base_revisions: [] };
    expect((await ana.api.rpc("save_reply", reply)).error?.message).toBe("not_open_yet");
    expect((await ana.api.rpc("next_yearly_date", { p_letter_id: id })).error?.message).toBe("not_open_yet");
  });

  test("can be deleted, which removes its text too", async () => {
    const id = await lockNew(ana, { p_choice: "week" });
    await ana.api.from("letters").delete().eq("id", id);
    expect(await sql("select 1 from letter_contents where letter_id = $1", [id])).toEqual([]);
  });
});

describe("locking", () => {
  test("refuses text that isn't what the person sees", async () => {
    const { id } = await saveDraft(ana);
    const { error } = await ana.api.rpc("lock_letter", { p_id: id, p_revision: randomUUID(), p_choice: "week" });
    expect(error?.message).toBe("letter_changed");
    expect((await contentsOf(ana, id))?.[0].body).toBe("Dear me");
  });

  test("only works for the owner", async () => {
    const { id, revision } = await saveDraft(ana);
    const lock = { p_id: id, p_revision: revision, p_choice: "week" };
    expect((await ben.api.rpc("lock_letter", lock)).error?.message).toBe("letter_not_found");
    expect((await visitor().rpc("lock_letter", lock)).error?.code).toBe("42501");
  });

  test("the 2-minute option is off unless the database is set up for development", async () => {
    const { id, revision } = await saveDraft(ana);
    const lockAfter = (prepare: string) =>
      tryAs(ana.id, prepare, "select lock_letter($1, $2, 'two_minutes')", [id, revision]);
    await lockAfter("select 1");
    await expect(lockAfter("update private.settings set is_on = false")).rejects.toThrow("unknown_choice");
  });
});

describe("open dates", () => {
  const openingOf = async (choice: Record<string, unknown>) => {
    const id = await lockNew(ana, choice);
    const [row] = await sql<{ day: string; time: string }>(
      `select to_char(open_at at time zone $2, 'YYYY-MM-DD') as day, to_char(open_at at time zone $2, 'HH24:MI:SS') as time
       from letter_contents where letter_id = $1`,
      [id, ZONE],
    );
    return row;
  };

  test("are at 8 am in the person's time zone", async () => {
    const today = todayIn(ZONE);
    expect(await openingOf({ p_choice: "week" })).toEqual({ day: addDays(today, 7), time: "08:00:00" });
    expect(await openingOf({ p_choice: "custom", p_custom_date: addDays(today, 1) })).toEqual({
      day: addDays(today, 1),
      time: "08:00:00",
    });
  });

  test("can't be today, in the past or more than 100 years away", async () => {
    const custom = (p_custom_date: string) => lockNew(ana, { p_choice: "custom", p_custom_date });
    await expect(custom(todayIn(ZONE))).rejects.toThrow("date_not_future");
    await expect(custom("2001-01-01")).rejects.toThrow("date_not_future");
    await expect(custom("2999-01-01")).rejects.toThrow("date_too_far");
  });

  test("follow the calendar, including short months, leap days and today's own date", async () => {
    const date = async (choice: string, today: string, month?: number, day?: number) =>
      (
        await sql<{ date: string }>("select private.letter_date($1, $2, null, $3, $4)::text as date", [
          choice,
          today,
          month ?? null,
          day ?? null,
        ])
      )[0].date;
    expect(await date("month", "2026-01-31")).toBe("2026-02-28");
    expect(await date("one_year", "2028-02-29")).toBe("2029-02-28");
    expect(await date("five_years", "2026-06-15")).toBe("2031-06-15");
    expect(await date("year_end", "2026-06-15")).toBe("2026-12-31");
    expect(await date("year_end", "2026-12-31")).toBe("2027-12-31");
    expect(await date("birthday", "2026-06-15", 6, 16)).toBe("2026-06-16");
    expect(await date("birthday", "2026-06-15", 6, 15)).toBe("2027-06-15");
    expect(await date("birthday", "2026-06-15", 2, 29)).toBe("2027-02-28");
    expect(await date("birthday", "2027-06-15", 2, 29)).toBe("2028-02-29");
  });

  test("a surprise is 1 to 24 months away", async () => {
    const [range] = await sql<{ low: string; high: string; different: string }>(
      `select min(d)::text as low, max(d)::text as high, count(distinct d) as different
       from generate_series(1, 3000), lateral private.letter_date('surprise', '2026-01-15', null, null, generate_series) d`,
    );
    expect(range.low >= "2026-02-15").toBe(true);
    expect(range.high <= "2028-01-15").toBe(true);
    expect(Number(range.different)).toBeGreaterThan(400);
  });

  test("a birthday is remembered, and has to be a real day", async () => {
    await lockNew(ana, { p_choice: "birthday", p_birth_month: 2, p_birth_day: 29 });
    const { data } = await ana.api.from("profiles").select("birth_month, birth_day").single();
    expect(data).toEqual({ birth_month: 2, birth_day: 29 });
    for (const [p_birth_month, p_birth_day] of [[2, 30], [13, 1], [4, 31], [1, 0], [null, null]]) {
      await expect(lockNew(ana, { p_choice: "birthday", p_birth_month, p_birth_day })).rejects.toThrow("invalid_birthday");
    }
  });
});

describe("after opening", () => {
  test("the owner can read it and reply, and nobody else can", async () => {
    const id = await lockNew(ana, { p_choice: "surprise" }, "You made it");
    await openNow(id);
    expect((await contentsOf(ana, id))?.[0].body).toBe("You made it");
    expect(await contentsOf(ben, id)).toEqual([]);

    const reply = { p_letter_id: id, p_body: "I did", p_written_at: null, p_revision: randomUUID(), p_base_revisions: [] };
    expect((await ben.api.rpc("save_reply", reply)).data).toBe("missing");
    expect((await ana.api.rpc("save_reply", reply)).data).toBe("saved");
    expect((await ana.api.rpc("save_reply", reply)).data).toBe("saved");
    expect((await ana.api.rpc("save_reply", { ...reply, p_revision: randomUUID() })).data).toBe("conflict");
    expect((await ana.api.from("letter_replies").select("body")).data).toEqual([{ body: "I did" }]);
    expect((await ben.api.from("letter_replies").select()).data).toEqual([]);

    await ana.api.rpc("mark_letter_read", { p_id: id });
    expect((await letterOf(id)).read_at).not.toBeNull();
  });

  test("the text still can't be edited", async () => {
    const id = await lockNew(ana, { p_choice: "week" });
    await openNow(id);
    const save = { p_id: id, p_body: "Rewritten", p_revision: randomUUID(), p_base_revisions: [] };
    expect((await ana.api.rpc("save_letter", save)).data).toBe("locked");
  });
});

describe("every year", () => {
  const openedOn = async (day: string, isLeapDay = false) => {
    const id = await lockNew(ana, { p_choice: "week", p_every_year: true });
    await sql(
      "update letter_contents set open_on = $2, open_at = $2::date, is_leap_day = $3 where letter_id = $1",
      [id, day, isLeapDay],
    );
    return id;
  };

  test("never creates the next letter by itself, and then only as a draft", async () => {
    const id = await openedOn(addDays(todayIn(ZONE), -1));
    const count = async () => (await ana.api.from("letters").select()).data!.length;
    const before = await count();
    await ana.api.rpc("mark_letter_read", { p_id: id });
    const offered = (await ana.api.rpc("next_yearly_date", { p_letter_id: id })).data;
    expect(await count()).toBe(before);

    const newId = randomUUID();
    await ana.api.rpc("start_next_yearly_letter", { p_letter_id: id, p_new_id: newId });
    expect(await letterOf(newId)).toMatchObject({ is_locked: false, every_year: true });
    expect((await contentsOf(ana, newId))?.[0]).toMatchObject({ body: "", planned_on: offered, open_at: null });
  });

  test("29 February becomes the 28th, and the 29th again in the next leap year", async () => {
    const next = async (today: string, day: number) =>
      (await sql<{ date: string }>("select private.next_yearly_day($1, 2, $2)::text as date", [today, day]))[0].date;
    expect(await next("2028-02-29", 29)).toBe("2029-02-28");
    expect(await next("2031-02-28", 29)).toBe("2032-02-29");
    expect(await next("2031-02-28", 28)).toBe("2032-02-28");

    const id = await openedOn("2024-02-29", true);
    const { data } = await ana.api.rpc("next_yearly_date", { p_letter_id: id });
    expect(data).toMatch(Number(data.slice(0, 4)) % 4 === 0 ? /-02-29$/ : /-02-28$/);
    expect(data > todayIn(ZONE)).toBe(true);
  });

  test("offers a date a year away, even when travel makes it the day before again", async () => {
    const today = todayIn(ZONE);
    const id = await openedOn(addDays(today, -1));
    await sql("update letter_contents set open_on = $2 where letter_id = $1", [id, addDays(today, 1)]);
    const { data } = await ana.api.rpc("next_yearly_date", { p_letter_id: id });
    expect(data > addDays(today, 364)).toBe(true);
  });
});
