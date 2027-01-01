import "server-only";
import type { Agent } from "node:https";
import { sendNotification } from "web-push";
import { app } from "@/config/app";
import { env } from "./env";
import { letterMessage, reminderMessage } from "./messages";

export interface Device {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushJob {
  deliveryId: string;
  device: Device;
  isLetter: boolean;
}

export type PushResult = "sent" | "gone" | "failed";

// Push addresses come from browsers, so anyone could save a made-up one. The
// server only ever contacts the real push services.
const PUSH_SERVICES = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  ".push.services.mozilla.com",
  ".push.apple.com",
  ".notify.windows.com",
];

export function isPushService(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port } = new URL(endpoint);
  return (
    protocol === "https:" &&
    port === "" &&
    PUSH_SERVICES.some((service) => (service.startsWith(".") ? hostname.endsWith(service) : hostname === service))
  );
}

export async function sendPush(job: PushJob): Promise<PushResult> {
  return isPushService(job.device.endpoint) ? deliverPush(job) : "gone";
}

/** The sending itself. Exported so a test can point it at its own server. */
export async function deliverPush(
  { deliveryId, device, isLetter }: PushJob,
  agent?: Agent,
): Promise<PushResult> {
  const { text, path } = isLetter ? letterMessage : reminderMessage;
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      // The tag makes a repeat replace the earlier notification instead of adding another.
      JSON.stringify({ title: app.name, body: text, path, tag: deliveryId }),
      {
        vapidDetails: {
          subject: env("VAPID_SUBJECT"),
          publicKey: env("NEXT_PUBLIC_VAPID_PUBLIC_KEY"),
          privateKey: env("VAPID_PRIVATE_KEY"),
        },
        topic: deliveryId.replaceAll("-", ""),
        TTL: isLetter ? 7 * 24 * 60 * 60 : 3 * 60 * 60,
        timeout: 10_000,
        ...(agent && { agent }),
      },
    );
    return "sent";
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? "gone" : "failed";
  }
}
