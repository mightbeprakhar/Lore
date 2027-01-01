// Lets only one tab at a time edit the same piece of writing. Without this, two
// tabs could overwrite each other's copy on the device.

const openHere = new Set<string>();

/** Waits for the lock. Calls onWait if another tab is holding it. Returns a release function. */
export async function lockDoc(id: string, signal: AbortSignal, onWait: () => void): Promise<() => void> {
  // The Web Locks API is missing on plain http, such as a phone testing over wifi.
  if (!navigator.locks) {
    openHere.add(id);
    return () => openHere.delete(id);
  }
  // A short delay, so a quick page change in the same tab doesn't flash a message.
  const timer = setTimeout(onWait, 500);
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(lockName(id), { signal }, () => {
        clearTimeout(timer);
        return new Promise<void>((release) => resolve(release));
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

/** Runs the work only if nobody has this open. Returns false if it was skipped. */
export async function ifNotOpen(id: string, work: () => Promise<void>): Promise<boolean> {
  if (!navigator.locks) {
    if (openHere.has(id)) return false;
    await work();
    return true;
  }
  return navigator.locks.request(lockName(id), { ifAvailable: true }, async (lock) => {
    if (!lock) return false;
    await work();
    return true;
  });
}

function lockName(id: string): string {
  return `lore-doc-${id}`;
}
