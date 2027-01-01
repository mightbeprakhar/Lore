import { ifNotOpen } from "./docLock";
import { findLocked } from "./letters";
import { listDocs, listUnsavedDocs, removeDoc, removeSavedCopies } from "./localDocs";
import { uploadPending } from "./photos";
import { saveDoc } from "./saveDoc";

/**
 * Sends everything still waiting on this device. Editors save their own text,
 * so anything open right now is left to its editor. Returns how many texts are still waiting.
 */
export async function syncAll(userId: string): Promise<number> {
  for (const doc of listUnsavedDocs(userId)) {
    await ifNotOpen(doc.id, async () => {
      await saveDoc(userId, doc.kind, doc.id);
    });
  }
  await uploadPending(userId).catch(() => {});
  await removeSealedLetters(userId).catch(() => {});
  removeSavedCopies(userId);
  return listUnsavedDocs(userId).length;
}

/** If a letter was locked on another device, its old draft must not stay readable on this one. */
async function removeSealedLetters(userId: string): Promise<void> {
  const drafts = listDocs(userId).filter((doc) => doc.kind === "letter" && !doc.dirty && doc.serverRevision);
  for (const id of await findLocked(drafts.map((doc) => doc.id))) removeDoc(userId, "letter", id);
}
