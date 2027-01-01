"use client";

import Link from "next/link";
import { useLoaded } from "@/hooks/useLoaded";
import { isUnlocked, listLetters } from "@/lib/letters";

/** Says when a letter has opened and hasn't been read yet. Otherwise shows nothing. */
export function UnlockedNotice() {
  const letters = useLoaded(listLetters);
  if (letters.status !== "ready") return null;
  const unread = letters.value.filter((letter) => isUnlocked(letter) && !letter.read_at);
  if (unread.length === 0) return null;
  return (
    <p className="note">
      <strong>Lore unlocked.</strong> A letter from your past self is ready.{" "}
      <Link href={unread.length === 1 ? `/letters/read?id=${unread[0].id}` : "/letters"}>Read it</Link>
    </p>
  );
}
