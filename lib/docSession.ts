// One open editor: loads the text, keeps the copy on the device up to date, and
// saves to the server in the background. It knows nothing about the screen.

import { AppError, messageFor } from "./errors";
import { lockDoc } from "./docLock";
import { newId } from "./ids";
import { type DocKind, type LocalDoc, readDoc, removeDoc, writeDoc } from "./localDocs";
import { saveDoc } from "./saveDoc";

export type SaveState =
  | "idle" // nothing has changed since opening
  | "saving"
  | "saved"
  | "on-device" // safe here, waiting for a connection
  | "failed";

export interface DocView {
  status: "loading" | "open-elsewhere" | "ready" | "missing" | "unavailable";
  id: string;
  body: string;
  entryDate: string | null;
  /** False until the server has a copy. */
  isOnServer: boolean;
  isCopy: boolean;
  saveState: SaveState;
  problem: string | null;
}

/** What the server has, in the same shape for every kind of writing. */
export interface ServerDoc {
  body: string;
  entryDate: string | null;
  writtenAt: string;
  revision: string;
}

export interface SessionOptions {
  userId: string;
  kind: DocKind;
  id: string;
  load: (id: string) => Promise<ServerDoc | null>;
  /** Start blank if nothing is saved yet, instead of reporting it missing. */
  startsBlank?: boolean;
  save?: typeof saveDoc;
}

const TYPING_PAUSE_MS = 1000;
const LONGEST_WAIT_MS = 5000;
const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000];

export class DocSession {
  private view: DocView;
  private doc: LocalDoc | null = null;
  private listeners = new Set<() => void>();
  private closing = new AbortController();
  private release: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waitingSince: number | null = null;
  private failures = 0;
  private saving: Promise<void> | null = null;
  /** After a conflict the text gets a new id, and a new session takes over saving it. */
  private isHandedOver = false;

  constructor(private readonly options: SessionOptions) {
    this.view = {
      status: "loading",
      id: options.id,
      body: "",
      entryDate: null,
      isOnServer: false,
      isCopy: false,
      saveState: "idle",
      problem: null,
    };
  }

  getView = (): DocView => this.view;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  async open(): Promise<void> {
    try {
      this.release = await lockDoc(this.options.id, this.closing.signal, () =>
        this.show({ status: "open-elsewhere" }),
      );
    } catch {
      return; // Closed while waiting for the other tab.
    }
    if (this.closing.signal.aborted) return this.release();

    window.addEventListener("online", this.saveNow);
    window.addEventListener("pagehide", this.saveNow);
    document.addEventListener("visibilitychange", this.saveWhenHidden);

    this.doc = readDoc(this.options.userId, this.options.kind, this.options.id);
    if (this.doc) this.showDoc("ready");
    if (this.doc?.dirty) return void this.save();
    const isNew = this.doc !== null && this.doc.serverRevision === null;
    if (isNew && !this.options.startsBlank) return;
    await this.loadFromServer();
  }

  /** Keeps the change on this device at once, then saves it to the server soon after. */
  edit(change: { body?: string; entryDate?: string }): void {
    if (!this.doc || this.view.status !== "ready") return;
    this.doc = {
      ...(readDoc(this.doc.userId, this.doc.kind, this.doc.id) ?? this.doc),
      ...change,
      revision: newId(),
      dirty: true,
    };
    const isOnDevice = writeDoc(this.doc);
    this.show({
      body: this.doc.body,
      entryDate: this.doc.entryDate,
      saveState: "saving",
      problem: isOnDevice
        ? null
        : "This device is out of storage space. Keep this page open until it says Saved.",
    });
    this.schedule();
  }

  /** The revision the server confirmed for the text on screen, or null if it has older text. */
  getSavedRevision(): string | null {
    return this.doc && !this.doc.dirty ? this.doc.serverRevision : null;
  }

  /** Saves right away and waits for the answer. Returns true once the server has everything. */
  async flush(): Promise<boolean> {
    for (let tries = 0; tries < 3 && this.doc?.dirty; tries++) {
      await this.save();
      if (this.view.saveState !== "saving" && this.view.saveState !== "saved") return false;
    }
    return !this.doc?.dirty;
  }

  /** Forgets this writing on the device. Call it only after it was deleted on purpose. */
  async discard(): Promise<void> {
    clearTimeout(this.timer);
    await this.saving;
    clearTimeout(this.timer);
    if (this.doc) removeDoc(this.doc.userId, this.doc.kind, this.doc.id);
    this.doc = null;
  }

  close(): void {
    window.removeEventListener("online", this.saveNow);
    window.removeEventListener("pagehide", this.saveNow);
    document.removeEventListener("visibilitychange", this.saveWhenHidden);
    clearTimeout(this.timer);
    this.closing.abort();
    // Keep the lock until the last save is done, so a new editor for the same
    // text starts from the finished result.
    void this.save().finally(() => {
      clearTimeout(this.timer);
      this.release?.();
    });
  }

  retry = (): void => {
    this.failures = 0;
    if (this.doc?.dirty) void this.save();
    else void this.loadFromServer();
  };

  private async loadFromServer(): Promise<void> {
    let found: ServerDoc | null;
    try {
      found = await this.options.load(this.options.id);
    } catch (error) {
      if (!this.doc) this.show({ status: "unavailable", problem: messageFor(error) });
      return;
    }
    // Typing may have started on the device copy while the server was answering.
    if (this.doc && (this.doc.dirty || this.closing.signal.aborted)) return;
    if (!found && this.options.startsBlank) {
      this.doc ??= blankDoc({ ...this.options, entryDate: null });
      this.showDoc("ready");
      return;
    }
    if (!found) {
      removeDoc(this.options.userId, this.options.kind, this.options.id);
      this.doc = null;
      this.show({ status: "missing" });
      return;
    }
    if (this.doc?.serverRevision === found.revision) return;
    this.doc = {
      kind: this.options.kind,
      id: this.options.id,
      userId: this.options.userId,
      body: found.body,
      entryDate: found.entryDate,
      writtenAt: found.writtenAt,
      revision: found.revision,
      serverRevision: found.revision,
      sentRevisions: [],
      dirty: false,
      isCopy: false,
      touchedAt: Date.now(),
    };
    writeDoc(this.doc);
    this.showDoc("ready");
  }

  private schedule(delay?: number): void {
    clearTimeout(this.timer);
    this.waitingSince ??= Date.now();
    const untilLimit = Math.max(0, this.waitingSince + LONGEST_WAIT_MS - Date.now());
    this.timer = setTimeout(() => void this.save(), delay ?? Math.min(TYPING_PAUSE_MS, untilLimit));
  }

  private save(): Promise<void> {
    this.saving ??= this.saveOnce().finally(() => {
      this.saving = null;
    });
    return this.saving;
  }

  private async saveOnce(): Promise<void> {
    clearTimeout(this.timer);
    this.waitingSince = null;
    const before = this.doc;
    if (!before?.dirty || this.isHandedOver) return;

    const save = this.options.save ?? saveDoc;
    const result = await save(before.userId, before.kind, before.id);
    if (!this.doc) return;

    if (result.status === "failed") {
      const { error } = result;
      this.show(
        error.canRetry && error.code !== "signed_out"
          ? { saveState: "on-device", problem: null }
          : { saveState: "failed", problem: error.message },
      );
      if (error.canRetry) {
        const delay = RETRY_DELAYS_MS[Math.min(this.failures, RETRY_DELAYS_MS.length - 1)];
        this.failures += 1;
        this.schedule(delay);
      }
      return;
    }

    this.failures = 0;
    const id = result.status === "copied" ? result.newId : before.id;
    this.doc = readDoc(before.userId, before.kind, id) ?? { ...this.doc, dirty: false };
    this.isHandedOver = result.status === "copied";
    this.show({
      id,
      body: this.doc.body,
      isOnServer: this.doc.serverRevision !== null,
      isCopy: this.doc.isCopy,
      saveState: saveStateOf(this.doc),
      problem: null,
    });
    if (this.doc.dirty && !this.isHandedOver) this.schedule();
  }

  private saveNow = (): void => void this.save();

  private saveWhenHidden = (): void => {
    if (document.visibilityState === "hidden") void this.save();
  };

  private showDoc(status: "ready"): void {
    if (!this.doc) return;
    this.show({
      status,
      id: this.doc.id,
      body: this.doc.body,
      entryDate: this.doc.entryDate,
      isOnServer: this.doc.serverRevision !== null,
      isCopy: this.doc.isCopy,
      saveState: saveStateOf(this.doc),
      problem: null,
    });
  }

  private show(change: Partial<DocView>): void {
    this.view = { ...this.view, ...change };
    this.listeners.forEach((listener) => listener());
  }
}

function saveStateOf(doc: LocalDoc): SaveState {
  if (doc.dirty) return "saving";
  return doc.serverRevision ? "saved" : "idle";
}

/** Puts a new, blank piece of writing on this device. */
export function startDoc(doc: NewDoc): string {
  const blank = blankDoc(doc);
  if (!writeDoc(blank)) throw new AppError("device_full");
  return blank.id;
}

interface NewDoc {
  userId: string;
  kind: DocKind;
  entryDate: string | null;
  id?: string;
}

function blankDoc({ userId, kind, entryDate, id = newId() }: NewDoc): LocalDoc {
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
