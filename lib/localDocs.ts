import { newId } from "./ids";

// The copy on this device of everything being written.
//
// This uses localStorage and not IndexedDB because localStorage writes finish
// before the next line runs. A letter typed a moment before the tab closes is
// already safe.

/** A reply is stored under the id of the letter it answers. */
export type DocKind = "entry" | "letter" | "reply";

export interface LocalDoc {
  kind: DocKind;
  id: string;
  userId: string;
  body: string;
  /** Only entries have a day. */
  entryDate: string | null;
  writtenAt: string;
  /** Names the text in this copy. A new one is made on every change. */
  revision: string;
  /** The last revision the server confirmed, or null if it was never saved there. */
  serverRevision: string | null;
  /** Revisions that were sent without hearing back. The server may have them. */
  sentRevisions: string[];
  /** True while this copy has changes the server hasn't confirmed. */
  dirty: boolean;
  /** A photo alone counts as an entry, so this entry is saved even without words. */
  hasPhotos?: boolean;
  /** Set when this is the second version of something changed on another device. */
  isCopy: boolean;
  touchedAt: number;
}

const PREFIX = "lore:doc:";
const KEEP_SAVED_COPIES = 20;

/** Holds writing that didn't fit in storage, so it can still reach the server. */
const overflow = new Map<string, LocalDoc>();

function keyOf(userId: string, kind: DocKind, id: string): string {
  return `${PREFIX}${userId}:${kind}:${id}`;
}

export interface NewDoc {
  userId: string;
  kind: DocKind;
  entryDate: string | null;
  id?: string;
}

export function blankDoc({ userId, kind, entryDate, id = newId() }: NewDoc): LocalDoc {
  return {
    kind,
    id,
    userId,
    body: "",
    entryDate,
    writtenAt: new Date().toISOString(),
    revision: newId(),
    serverRevision: null,
    sentRevisions: [],
    dirty: false,
    isCopy: false,
    touchedAt: Date.now(),
  };
}

export function readDoc(userId: string, kind: DocKind, id: string): LocalDoc | null {
  const key = keyOf(userId, kind, id);
  const unstored = overflow.get(key);
  if (unstored) return unstored;
  const raw = localStorage.getItem(key);
  return raw ? (JSON.parse(raw) as LocalDoc) : null;
}

/** Returns false when the device has no room left and the text is only in this tab. */
export function writeDoc(doc: LocalDoc): boolean {
  const key = keyOf(doc.userId, doc.kind, doc.id);
  const value = JSON.stringify({ ...doc, touchedAt: Date.now() });
  if (!tryToStore(key, value)) {
    removeSavedCopies(doc.userId, 0, doc.id);
    if (!tryToStore(key, value)) {
      overflow.set(key, doc);
      return false;
    }
  }
  overflow.delete(key);
  return true;
}

function tryToStore(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeDoc(userId: string, kind: DocKind, id: string): void {
  overflow.delete(keyOf(userId, kind, id));
  localStorage.removeItem(keyOf(userId, kind, id));
}

export function listDocs(userId: string): LocalDoc[] {
  const prefix = `${PREFIX}${userId}:`;
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(prefix))
    .map((key) => JSON.parse(localStorage.getItem(key)!) as LocalDoc)
    .sort((a, b) => b.touchedAt - a.touchedAt);
}

export function listUnsavedDocs(userId: string): LocalDoc[] {
  return listDocs(userId).filter((doc) => doc.dirty);
}

/** Clears copies the server already has. Unsaved writing is never removed here. */
export function removeSavedCopies(userId: string, keep = KEEP_SAVED_COPIES, exceptId?: string): void {
  listDocs(userId)
    .filter((doc) => !doc.dirty && doc.id !== exceptId)
    .slice(keep)
    .forEach((doc) => removeDoc(userId, doc.kind, doc.id));
}

/** Removes everything about a person from this device, unsaved writing included. Only for deleted accounts. */
export function forgetPerson(userId: string): void {
  Object.keys(localStorage)
    .filter((key) => key.startsWith("lore:") && key.includes(userId))
    .forEach((key) => localStorage.removeItem(key));
  overflow.clear();
}
