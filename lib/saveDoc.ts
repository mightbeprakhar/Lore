// Sends one piece of writing from this device to the database.

import { deviceTimeZone, todayIn } from "./dates";
import { AppError, toAppError } from "./errors";
import type { ServerDoc } from "./docSession";
import { newId } from "./ids";
import { loadReply } from "./letters";
import { type DocKind, type LocalDoc, readDoc, removeDoc, writeDoc } from "./localDocs";
import { supabase } from "./supabase";

export type SaveResult =
  | { status: "saved" }
  /** Both versions were kept. This device's version now lives under a new id. */
  | { status: "copied"; newId: string }
  | { status: "failed"; error: AppError };

type ServerAnswer =
  | "saved"
  | "conflict" // another device changed it
  | "locked" // another device locked this letter
  | "missing"; // the letter this replies to was deleted

export async function saveDoc(userId: string, kind: DocKind, id: string): Promise<SaveResult> {
  const doc = readDoc(userId, kind, id);
  if (!doc || !doc.dirty) return { status: "saved" };
  if (isBlank(doc)) {
    writeDoc({ ...doc, dirty: false });
    return { status: "saved" };
  }

  const sending = doc.revision;
  const bases = [...doc.sentRevisions, ...(doc.serverRevision ? [doc.serverRevision] : [])];

  // Written down before sending. If the answer gets lost on the way back, the
  // next save can still tell the server "that earlier version was also mine".
  if (!doc.sentRevisions.includes(sending)) {
    writeDoc({ ...doc, sentRevisions: [...doc.sentRevisions, sending] });
  }

  let answer: ServerAnswer;
  try {
    answer = await send(doc, bases);
  } catch (error) {
    return {
      status: "failed",
      error: error instanceof AppError ? error : new AppError("offline", true),
    };
  }

  // More may have been typed while waiting, so start from the newest copy.
  const latest = readDoc(userId, kind, id);
  if (!latest) return { status: "saved" };

  if (answer === "conflict" && kind === "reply") return addToOtherReply(latest);
  if (answer !== "saved") return keepBothVersions(latest);

  writeDoc({
    ...latest,
    serverRevision: sending,
    sentRevisions: [],
    dirty: latest.revision !== sending,
  });
  return { status: "saved" };
}

async function send(doc: LocalDoc, bases: string[]): Promise<ServerAnswer> {
  const text = { p_body: doc.body, p_revision: doc.revision, p_base_revisions: bases };
  const calls = {
    entry: () =>
      supabase().rpc("save_entry", {
        ...text,
        p_id: doc.id,
        p_entry_date: doc.entryDate,
        p_written_at: doc.writtenAt,
      }),
    letter: () => supabase().rpc("save_letter", { ...text, p_id: doc.id }),
    reply: () => supabase().rpc("save_reply", { ...text, p_letter_id: doc.id, p_written_at: doc.writtenAt }),
  };
  const { data, error, status } = await calls[doc.kind]();
  if (error) throw toAppError(error, status);
  return data as ServerAnswer;
}

/** A letter has only one reply, so two versions of it are joined instead of kept apart. */
async function addToOtherReply(doc: LocalDoc): Promise<SaveResult> {
  let other: ServerDoc | null;
  try {
    other = await loadReply(doc.id);
  } catch {
    return { status: "failed", error: new AppError("offline", true) };
  }
  const latest = readDoc(doc.userId, doc.kind, doc.id) ?? doc;
  writeDoc({
    ...latest,
    body: other ? `${other.body}\n\n${latest.body}` : latest.body,
    revision: newId(),
    serverRevision: other?.revision ?? null,
    sentRevisions: [],
    dirty: true,
  });
  return { status: "saved" };
}

function keepBothVersions(doc: LocalDoc): SaveResult {
  // A reply without its letter has nowhere to go, so it becomes an ordinary entry.
  const isOrphan = doc.kind === "reply";
  const copy: LocalDoc = {
    ...doc,
    kind: isOrphan ? "entry" : doc.kind,
    entryDate: isOrphan ? todayIn(deviceTimeZone(), new Date(doc.writtenAt)) : doc.entryDate,
    id: newId(),
    revision: newId(),
    serverRevision: null,
    sentRevisions: [],
    dirty: true,
    isCopy: true,
  };
  if (!writeDoc(copy)) return { status: "failed", error: new AppError("device_full") };
  removeDoc(doc.userId, doc.kind, doc.id);
  return { status: "copied", newId: copy.id };
}

/** Opening a blank page and leaving again shouldn't create an empty entry. */
function isBlank(doc: LocalDoc): boolean {
  return doc.serverRevision === null && doc.sentRevisions.length === 0 && doc.body.trim() === "" && !doc.hasPhotos;
}
