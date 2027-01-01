import { adminDatabase } from "@/lib/server/database";
import { env } from "@/lib/server/env";
import { isSignedByDatabase } from "@/lib/server/jobSignature";
import { runNotificationJob } from "@/lib/server/notificationJob";

export const maxDuration = 60;

/** The database calls this once a minute when there is something to send. */
export async function POST(request: Request) {
  if (!isSignedByDatabase(request.headers, env("JOB_SECRET"))) {
    return Response.json({ error: "not_allowed" }, { status: 401 });
  }
  return Response.json(await runNotificationJob(adminDatabase()));
}
