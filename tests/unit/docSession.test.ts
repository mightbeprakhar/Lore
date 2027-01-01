import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeServer } from "../helpers/fakeServer";

let server: FakeServer;
vi.mock("@/lib/supabase", () => ({ supabase: () => server }));

const { DocSession, startDoc } = await import("@/lib/docSession");
const { listUnsavedDocs, readDoc, writeDoc } = await import("@/lib/localDocs");
const { syncAll } = await import("@/lib/syncAll");

const userId = "person-1";
const nothingOnServer = async () => null;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  server = new FakeServer();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openNew(body = "") {
  const id = startDoc({ userId, kind: "entry", entryDate: "2026-01-05" });
  const session = new DocSession({ userId, kind: "entry", id, load: nothingOnServer });
  await session.open();
  if (body) session.edit({ body });
  return { id, session };
}

test("every keystroke is on the device before anything is sent", async () => {
  const { id, session } = await openNew();
  session.edit({ body: "H" });
  session.edit({ body: "He" });
  expect(readDoc(userId, "entry", id)?.body).toBe("He");
  expect(server.calls).toBe(0);
});

test("autosaves after a pause and shows Saved", async () => {
  const { id, session } = await openNew("Hello");
  expect(session.getView().saveState).toBe("saving");
  await vi.advanceTimersByTimeAsync(1100);
  expect(session.getView().saveState).toBe("saved");
  expect(server.rows.get(id)?.body).toBe("Hello");
});

test("someone who never pauses is still saved every few seconds", async () => {
  const { id, session } = await openNew();
  for (let i = 1; i <= 12; i++) {
    session.edit({ body: "x".repeat(i) });
    await vi.advanceTimersByTimeAsync(500);
  }
  expect(server.rows.get(id)).toBeDefined();
});

test("writing offline, reloading, and reconnecting loses nothing", async () => {
  server.connection = "down";
  const { id, session } = await openNew("Written on a train");
  await vi.advanceTimersByTimeAsync(1100);
  expect(session.getView().saveState).toBe("on-device");

  // A reload: the old session is gone without closing, only the device copy is left.
  const reloaded = new DocSession({ userId, kind: "entry", id, load: nothingOnServer });
  await reloaded.open();
  expect(reloaded.getView().body).toBe("Written on a train");

  server.connection = "up";
  window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(0);
  expect(server.rows.get(id)?.body).toBe("Written on a train");
});

test("a lost answer doesn't create a duplicate or a false conflict", async () => {
  server.connection = "answer-lost";
  const { id, session } = await openNew("First");
  await vi.advanceTimersByTimeAsync(1100);
  expect(server.rows.get(id)?.body).toBe("First");

  server.connection = "up";
  session.edit({ body: "First, then more" });
  await vi.advanceTimersByTimeAsync(1100);
  expect(server.rows.size).toBe(1);
  expect(server.rows.get(id)?.body).toBe("First, then more");
  expect(session.getView().isCopy).toBe(false);
});

test("a change from another device is never overwritten: both versions are kept", async () => {
  const { id, session } = await openNew("Mine");
  await vi.advanceTimersByTimeAsync(1100);
  server.rows.set(id, { body: "From my phone", revision: "phone-revision" });

  session.edit({ body: "Mine, longer" });
  await vi.advanceTimersByTimeAsync(1100);
  const copyId = session.getView().id;
  // The screen opens the copy under its new id, just as EntryEditor does.
  session.close();
  await new DocSession({ userId, kind: "entry", id: copyId, load: nothingOnServer }).open();
  await vi.advanceTimersByTimeAsync(1100);
  expect(copyId).not.toBe(id);
  expect(session.getView().isCopy).toBe(true);
  expect(server.rows.get(id)?.body).toBe("From my phone");
  expect(server.rows.get(copyId)?.body).toBe("Mine, longer");
});

test("text typed while a save is on its way is kept and saved next", async () => {
  const { id, session } = await openNew("One");
  const saving = session.flush();
  session.edit({ body: "One two" });
  await saving;
  await vi.advanceTimersByTimeAsync(1100);
  expect(server.rows.get(id)?.body).toBe("One two");
  expect(listUnsavedDocs(userId)).toHaveLength(0);
});

test("a blank page is never sent", async () => {
  const { session } = await openNew("   ");
  await vi.advanceTimersByTimeAsync(10_000);
  expect(server.calls).toBe(0);
  expect(session.getView().saveState).toBe("idle");
});

test("writing left behind by a closed tab is sent the next time the app opens", async () => {
  server.connection = "down";
  const { id } = await openNew("Left behind");
  await vi.advanceTimersByTimeAsync(1100);
  server.connection = "up";
  // The old tab's hold is gone once it closes. This test shares one page, so undo it by hand.
  const doc = readDoc(userId, "entry", id)!;
  writeDoc({ ...doc, id: "other" });
  expect(await syncAll(userId)).toBeLessThanOrEqual(1);
  expect(server.rows.get("other")?.body).toBe("Left behind");
});

test("with no storage space left, the text still reaches the server and the person is told", async () => {
  const { id, session } = await openNew();
  vi.stubGlobal(
    "localStorage",
    new Proxy(localStorage, {
      get(storage, name) {
        if (name === "setItem") return () => { throw new DOMException("full", "QuotaExceededError"); };
        const value = Reflect.get(storage, name);
        return typeof value === "function" ? value.bind(storage) : value;
      },
    }),
  );
  session.edit({ body: "No room" });
  expect(session.getView().problem).toContain("out of storage space");
  await vi.advanceTimersByTimeAsync(1100);
  expect(server.rows.get(id)?.body).toBe("No room");
});

test("text added to a letter that was locked elsewhere becomes a new draft", async () => {
  const id = startDoc({ userId, kind: "letter", entryDate: null });
  const session = new DocSession({ userId, kind: "letter", id, load: nothingOnServer });
  await session.open();
  session.edit({ body: "One more thing" });
  server.forcedAnswer = "locked";
  await vi.advanceTimersByTimeAsync(1100);
  const copy = readDoc(userId, "letter", session.getView().id);
  expect(copy).toMatchObject({ body: "One more thing", dirty: true });
  expect(copy!.id).not.toBe(id);
  expect(readDoc(userId, "letter", id)).toBeNull();
});

async function openReply(letterId: string) {
  const session = new DocSession({ userId, kind: "reply", id: letterId, load: nothingOnServer, startsBlank: true });
  await session.open();
  session.edit({ body: "From here" });
  return session;
}

test("two versions of a reply are joined, not overwritten", async () => {
  const session = await openReply("letter-1");
  server.reply = { body: "From my phone", revision: "phone", written_at: "2026-01-01T00:00:00Z" };
  server.rows.set("letter-1", server.reply);
  await vi.advanceTimersByTimeAsync(3000);
  expect(session.getView().body).toBe("From my phone\n\nFrom here");
  expect(server.rows.get("letter-1")?.body).toBe("From my phone\n\nFrom here");
});

test("a reply to a letter deleted elsewhere is kept as an entry", async () => {
  const session = await openReply("letter-2");
  server.forcedAnswer = "missing";
  await vi.advanceTimersByTimeAsync(1100);
  expect(readDoc(userId, "entry", session.getView().id)).toMatchObject({ body: "From here", dirty: true });
});
