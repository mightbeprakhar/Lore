import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const VALID_FOR_SECONDS = 5 * 60;

/** Checks that a request really came from our own database, and is recent. */
export function isSignedByDatabase(headers: Headers, secret: string, now = Date.now()): boolean {
  const time = headers.get("x-lore-time") ?? "";
  const signature = Buffer.from(headers.get("x-lore-signature") ?? "", "hex");
  const expected = createHmac("sha256", secret).update(time).digest();
  const isRecent = Math.abs(now / 1000 - Number(time)) < VALID_FOR_SECONDS;
  return isRecent && signature.length === expected.length && timingSafeEqual(signature, expected);
}
