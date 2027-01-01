// Test accounts on the local Supabase, each with its own API connection.
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const noStorage = { auth: { persistSession: false, autoRefreshToken: false } };

if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url ?? "")) {
  throw new Error("Tests create and delete accounts, so they only run against local Supabase.");
}

export const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, noStorage);

export interface TestAccount {
  id: string;
  email: string;
  password: string;
  api: SupabaseClient;
}

export async function createAccount(timeZone = "UTC"): Promise<TestAccount> {
  const email = `test-${randomUUID()}@example.com`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { time_zone: timeZone },
  });
  if (error) throw error;
  const api = createClient(url, publishableKey, noStorage);
  const login = await api.auth.signInWithPassword({ email, password });
  if (login.error) throw login.error;
  return { id: data.user.id, email, password, api };
}

export async function removeAccounts(...accounts: (TestAccount | undefined)[]): Promise<void> {
  await Promise.all(accounts.map((account) => account && removeAccount(account.id)));
}

async function removeAccount(id: string): Promise<void> {
  const files = admin.storage.from("photos");
  const { data } = await files.list(id);
  if (data?.length) await files.remove(data.map((file) => `${id}/${file.name}`));
  await admin.auth.admin.deleteUser(id);
}

/** Someone who isn't logged in at all. */
export function visitor(): SupabaseClient {
  return createClient(url, publishableKey, noStorage);
}
