import { adminDatabase } from "@/lib/server/database";
import { env } from "@/lib/server/env";
import { isSignedByDatabase } from "@/lib/server/jobSignature";
import { runNotificationJob } from "@/lib/server/notificationJob";
import { removeLeftoverFiles } from "@/lib/server/photoFiles";

export const maxDuration = 60;

/** The database calls this once a minute when there is something to send or clear up. */
export async function POST(request: Request) {
  if (!isSignedByDatabase(request.headers, env("JOB_SECRET"))) {
    return Response.json({ error: "not_allowed" }, { status: 401 });
  }
  const database = adminDatabase();
  const sending = await runNotificationJob(database);
  const filesRemoved = await removeLeftoverFiles(database);
  return Response.json({ ...sending, filesRemoved });
}
