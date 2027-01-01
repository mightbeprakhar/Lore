// The database calls the app every minute. Tests that run the job themselves
// pause that, so a running app can't get there first.
import { sql } from "./database";

const setActive = (isActive: boolean) =>
  sql("select cron.alter_job(jobid, active := $1) from cron.job where jobname = 'send-notifications'", [isActive]);

export async function setup() {
  await setActive(false);
}

export async function teardown() {
  await setActive(true);
}
