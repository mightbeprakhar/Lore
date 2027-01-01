import { toAppError } from "./errors";
import { supabase } from "./supabase";

export interface Profile {
  time_zone: string;
}

export async function getProfile(): Promise<Profile> {
  const { data, error, status } = await supabase()
    .from("profiles")
    .select("time_zone")
    .single<Profile>();
  if (error) throw toAppError(error, status);
  return data;
}

export async function saveTimeZone(userId: string, timeZone: string): Promise<void> {
  const { error, status } = await supabase()
    .from("profiles")
    .update({ time_zone: timeZone })
    .eq("user_id", userId);
  if (error) throw toAppError(error, status);
}
