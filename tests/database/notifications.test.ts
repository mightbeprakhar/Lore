import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { admin, createAccount, removeAccounts, type TestAccount } from "../helpers/accounts";
import { sql } from "../helpers/database";
import { emailsTo } from "../helpers/inbox";
import { lockNew, openNow } from "../helpers/letters";
import { type EmailJob, sendEmail } from "@/lib/server/email";
import { runNotificationJob } from "@/lib/server/notificationJob";
import type { PushJob, PushResult } from "@/lib/server/push";

const SECRET_TEXT = `canary-${randomUUID()}`;
let ana: TestAccount;
let ben: TestAccount;

beforeAll(async () => {
  [ana, ben] = await Promise.all([createAccount("Asia/Kolkata"), createAccount("America/New_York")]);
});
afterAll(() => removeAccounts(ana, ben));

let pushes: PushJob[] = [];
let pushAnswer: PushResult = "sent";
beforeEach(() => {
  pushes = [];
  pushAnswer = "sent";
});

/** Runs the real job with real email. Only the last hop to Google, Apple and so on is recorded instead. */
const runJob = (email: (job: EmailJob) => Promise<void> = sendEmail) =>
  runNotificationJob(admin, {
    sendEmail: email,
    sendPush: async (job) => {
      pushes.push(job);
      return pushAnswer;
    },
  });

const pushesTo = (endpoint: string) => pushes.filter((job) => job.device.endpoint === endpoint);
const deliveriesFor = (letterId: string) =>
  sql<{ channel: string; status: string; tries: number; problem: string | null }>(
    "select channel, status, tries, problem from deliveries where letter_id = $1 order by channel",
    [letterId],
  );
const makeDue = (letterId: string) => sql("update deliveries set next_try_at = now() where letter_id = $1", [letterId]);

async function addDevice(account: TestAccount): Promise<string> {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  const { error } = await account.api.rpc("save_push_subscription", {
    p_endpoint: endpoint,
    p_p256dh: "key",
    p_auth_key: "auth",
  });
  expect(error).toBeNull();
  return endpoint;
}

describe("when a letter opens", () => {
  test("running the job twice, or many times at once, sends one email and one push", async () => {
    const phone = await addDevice(ana);
    const id = await lockNew(ana, { p_choice: "surprise" }, SECRET_TEXT);
    await runJob();
    expect(await emailsTo(ana.email)).toHaveLength(0);

    await openNow(id);
    await Promise.all([runJob(), runJob(), runJob()]);
    await runJob();
    await runJob();

    const emails = await emailsTo(ana.email);
    expect(emails).toHaveLength(1);
    expect(pushesTo(phone)).toHaveLength(1);
    expect(await deliveriesFor(id)).toEqual([
      { channel: "email", status: "sent", tries: 1, problem: null },
      { channel: "push", status: "sent", tries: 1, problem: null },
    ]);

    expect(emails[0].subject).toBe("A letter is ready");
    expect(JSON.stringify([emails, pushes])).not.toContain(SECRET_TEXT);
    await ana.api.from("push_subscriptions").delete().eq("endpoint", phone);
  });

  test("without push turned on, only an email goes out", async () => {
    const id = await lockNew(ben, { p_choice: "week" });
    await openNow(id);
    await runJob();
    expect(await deliveriesFor(id)).toEqual([
      { channel: "email", status: "sent", tries: 1, problem: null },
      { channel: "push", status: "skipped", tries: 0, problem: null },
    ]);
  });
});

describe("when sending fails", () => {
  test("it is retried 5 times, with longer and longer waits, then given up", async () => {
    const id = await lockNew(ben, { p_choice: "week" });
    await openNow(id);
    let tries = 0;
    const broken = async (job: EmailJob) => {
      if (job.to !== ben.email) return;
      tries += 1;
      throw Object.assign(new Error(SECRET_TEXT), { code: "ECONNECTION" });
    };
    await runJob(broken);
    await runJob(broken);
    expect(tries).toBe(1); // It isn't due again yet.

    const waits: number[] = [];
    for (let run = 0; run < 8; run++) {
      const [{ wait }] = await sql<{ wait: number }>(
        "select round(extract(epoch from next_try_at - now()) / 60)::int as wait from deliveries where letter_id = $1 and channel = 'email'",
        [id],
      );
      waits.push(wait);
      await makeDue(id);
      await runJob(broken);
    }
    expect(tries).toBe(6);
    expect(waits.slice(0, 5)).toEqual([1, 5, 15, 60, 180]);
    expect((await deliveriesFor(id))[0]).toEqual({ channel: "email", status: "failed", tries: 6, problem: "ECONNECTION" });
  });

  test("one that works on a later try is sent once", async () => {
    const id = await lockNew(ben, { p_choice: "week" });
    await openNow(id);
    const before = (await emailsTo(ben.email)).length;
    await runJob(async () => {
      throw new Error("down");
    });
    await makeDue(id);
    await runJob();
    await makeDue(id);
    await runJob();
    expect((await emailsTo(ben.email)).length).toBe(before + 1);
    expect((await deliveriesFor(id))[0]).toMatchObject({ status: "sent", tries: 2 });
  });

  test("a job that crashed halfway is picked up again, but not before its 5 minutes are over", async () => {
    const id = await lockNew(ben, { p_choice: "week" });
    await openNow(id);
    await admin.rpc("claim_deliveries", { p_limit: 100 }); // Takes the work and never finishes it.
    await runJob();
    expect((await deliveriesFor(id))[0]).toMatchObject({ status: "sending", tries: 1 });
    await makeDue(id);
    await runJob();
    expect((await deliveriesFor(id))[0]).toMatchObject({ status: "sent", tries: 2 });
  });

  test("a device that is gone is forgotten", async () => {
    const phone = await addDevice(ben);
    pushAnswer = "gone";
    const id = await lockNew(ben, { p_choice: "week" });
    await openNow(id);
    await runJob();
    expect((await deliveriesFor(id))[1]).toMatchObject({ channel: "push", status: "skipped", problem: "no_device" });
    expect(await sql("select 1 from push_subscriptions where endpoint = $1", [phone])).toEqual([]);
  });
});

describe("writing reminders", () => {
  const nextAt = async (account: TestAccount) =>
    (await sql<{ next_at: Date }>("select next_at from reminders where user_id = $1", [account.id]))[0]?.next_at;
  const next = async (frequency: string, weekday: number | null, day: number | null, after: string) =>
    (
      await sql<{ at: string }>(
        `select to_char(private.next_reminder($1, '21:00', $2, $3, 'America/New_York', $4) at time zone 'America/New_York',
           'YYYY-MM-DD HH24:MI') as at`,
        [frequency, weekday, day, after],
      )
    )[0].at;

  test("are off until someone turns them on", async () => {
    expect((await ana.api.from("reminders").select()).data).toEqual([]);
  });

  test("come at the chosen time, including over clock changes and short months", async () => {
    expect(await next("daily", null, null, "2026-06-15T12:00:00-04:00")).toBe("2026-06-15 21:00");
    expect(await next("daily", null, null, "2026-06-15T21:00:00-04:00")).toBe("2026-06-16 21:00");
    expect(await next("daily", null, null, "2026-03-07T22:00:00-05:00")).toBe("2026-03-08 21:00"); // Clocks go forward.
    expect(await next("weekly", 0, null, "2026-06-15T12:00:00-04:00")).toBe("2026-06-21 21:00");
    expect(await next("monthly", null, 31, "2026-02-01T12:00:00-05:00")).toBe("2026-02-28 21:00");
    expect(await next("monthly", null, 31, "2026-02-28T21:00:00-05:00")).toBe("2026-03-31 21:00");
  });

  test("are sent once, then wait for the next time", async () => {
    const { error } = await ben.api.from("reminders").insert({ frequency: "daily", at_time: "21:00" });
    expect(error).toBeNull();
    await sql("update reminders set next_at = now() - interval '1 minute' where user_id = $1", [ben.id]);
    const before = (await emailsTo(ben.email)).length;
    await Promise.all([runJob(), runJob()]);
    await runJob();
    const emails = await emailsTo(ben.email);
    expect(emails.length).toBe(before + 1);
    expect(emails[0].subject).toBe("A moment to write");
    expect((await nextAt(ben)).getTime()).toBeGreaterThan(Date.now());
  });

  test("that are hours late are dropped instead of arriving at a strange time", async () => {
    await sql("update reminders set next_at = now() - interval '5 hours' where user_id = $1", [ben.id]);
    const before = (await emailsTo(ben.email)).length;
    await runJob();
    expect((await emailsTo(ben.email)).length).toBe(before);
    expect((await nextAt(ben)).getTime()).toBeGreaterThan(Date.now());
  });

  test("move with the person's time zone, and can be turned off", async () => {
    const before = await nextAt(ben);
    await ben.api.from("profiles").update({ time_zone: "Asia/Tokyo" }).eq("user_id", ben.id);
    expect(await nextAt(ben)).not.toEqual(before);
    await ben.api.from("reminders").delete().eq("user_id", ben.id);
    expect(await nextAt(ben)).toBeUndefined();
  });
});

describe("privacy", () => {
  test("people can't run the job, or see each other's devices, reminders and deliveries", async () => {
    await addDevice(ana);
    await ana.api.from("reminders").insert({ frequency: "weekly", at_time: "08:00", weekday: 1 });
    for (const table of ["push_subscriptions", "reminders", "deliveries"]) {
      expect((await ana.api.from(table).select("user_id")).data?.length).toBeGreaterThan(0);
      const { data } = await ben.api.from(table).select("user_id");
      expect(data?.every((row) => row.user_id === ben.id)).toBe(true);
    }
    expect((await ben.api.rpc("claim_deliveries", { p_limit: 1 })).error?.code).toBe("42501");
    expect((await ben.api.rpc("finish_delivery", { p_id: randomUUID(), p_result: "sent" })).error?.code).toBe("42501");
    expect((await ben.api.from("deliveries").delete().eq("user_id", ben.id)).error?.code).toBe("42501");
  });

  test("a shared browser only notifies the person who turned it on last", async () => {
    const endpoint = await addDevice(ana);
    await ben.api.rpc("save_push_subscription", { p_endpoint: endpoint, p_p256dh: "key", p_auth_key: "auth" });
    expect(await sql("select user_id from push_subscriptions where endpoint = $1", [endpoint])).toEqual([
      { user_id: ben.id },
    ]);
  });
});
