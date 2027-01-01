import { ifNotOpen } from "./docLock";
import { listUnsavedDocs, removeSavedCopies } from "./localDocs";
import { saveDoc } from "./saveDoc";

/**
 * Sends everything still waiting on this device. Editors save their own text,
 * so anything open right now is left to its editor. Returns how many are still waiting.
 */
export async function syncAll(userId: string): Promise<number> {
  for (const doc of listUnsavedDocs(userId)) {
    await ifNotOpen(doc.id, async () => {
      await saveDoc(userId, doc.kind, doc.id);
    });
  }
  removeSavedCopies(userId);
  return listUnsavedDocs(userId).length;
}
