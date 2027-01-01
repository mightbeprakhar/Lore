// Sends every email and push that is due. Safe to run as often as you like, and
// from several places at once: the database hands each delivery to one run only.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "./email";
import { type Device, sendPush } from "./push";

interface Delivery {
  id: string;
  channel: "email" | "push";
  is_letter: boolean;
  letter_id: string | null;
  email: string;
  devices: Device[] | null;
}

type Result = { result: "sent" | "skipped" | "retry"; problem?: string };

const senders = { sendEmail, sendPush };
const AT_ONCE = 10;
const STOP_STARTING_AFTER_MS = 20_000;

export async function runNotificationJob(
  database: SupabaseClient,
  { sendEmail, sendPush }: typeof senders = senders,
): Promise<{ sent: number; retrying: number }> {
  const startedAt = Date.now();
  const counts = { sent: 0, retrying: 0 };

  while (Date.now() - startedAt < STOP_STARTING_AFTER_MS) {
    const { data, error } = await database.rpc("claim_deliveries", { p_limit: AT_ONCE });
    if (error) throw new Error(`claim_deliveries failed: ${error.code}`);
    const deliveries = data as Delivery[];
    if (deliveries.length === 0) break;
    await Promise.all(deliveries.map(deliver));
  }
  return counts;

  async function deliver(delivery: Delivery): Promise<void> {
    const { result, problem } = await (delivery.channel === "email" ? email(delivery) : push(delivery));
    if (result === "sent") counts.sent += 1;
    if (result === "retry") counts.retrying += 1;
    await database.rpc("finish_delivery", { p_id: delivery.id, p_result: result, p_problem: problem });
  }

  async function email(delivery: Delivery): Promise<Result> {
    try {
      await sendEmail({ deliveryId: delivery.id, to: delivery.email, isLetter: delivery.is_letter });
      return { result: "sent" };
    } catch (error) {
      return { result: "retry", problem: (error as { code?: string }).code ?? "email_failed" };
    }
  }

  async function push(delivery: Delivery): Promise<Result> {
    const devices = delivery.devices ?? [];
    const results = await Promise.all(
      devices.map((device) => sendPush({ deliveryId: delivery.id, device, isLetter: delivery.is_letter })),
    );
    const gone = devices.filter((_, index) => results[index] === "gone").map((device) => device.id);
    if (gone.length > 0) await database.from("push_subscriptions").delete().in("id", gone);

    // Once one device has it, trying again would repeat it there.
    if (results.includes("sent")) return { result: "sent" };
    if (results.includes("failed")) return { result: "retry", problem: "push_failed" };
    return { result: "skipped", problem: "no_device" };
  }
}
