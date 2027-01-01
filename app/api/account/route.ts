import { adminDatabase } from "@/lib/server/database";
import { deleteAccount } from "@/lib/server/deleteAccount";

export const maxDuration = 60;

/** Deletes the account of whoever is logged in. It can't be pointed at anyone else. */
export async function DELETE(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ error: "signed_out" }, { status: 401 });

  const database = adminDatabase();
  const { data, error } = await database.auth.getUser(token);
  if (error) {
    const isServerDown = (error.status ?? 0) >= 500;
    return Response.json({ error: isServerDown ? "unknown" : "signed_out" }, { status: isServerDown ? 503 : 401 });
  }

  try {
    await deleteAccount(database, data.user);
  } catch {
    console.error("An account could not be fully deleted.");
    return Response.json({ error: "delete_unfinished" }, { status: 500 });
  }
  return Response.json({ deleted: true });
}
