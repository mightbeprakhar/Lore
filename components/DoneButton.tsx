"use client";

import { useRouter } from "next/navigation";
import type { DocSession } from "@/lib/docSession";

const LONGEST_WAIT_MS = 1500;

/** Leaves the editor. Waits briefly for the last save, so the next screen is up to date. */
export function DoneButton({ session, href }: { session: DocSession | null; href: string }) {
  const router = useRouter();

  async function leave() {
    const waitedLongEnough = new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT_MS));
    await Promise.race([session?.flush(), waitedLongEnough]);
    router.push(href);
  }

  return (
    <button type="button" onClick={() => void leave()}>
      Done
    </button>
  );
}
