"use client";

import Link from "next/link";
import { LoadProblem } from "./LoadProblem";
import { SaveStatus } from "./SaveStatus";
import { useDocSession } from "@/hooks/useDocSession";
import { usePerson } from "@/hooks/usePerson";
import { loadReply } from "@/lib/letters";

export function ReplyEditor({ letterId }: { letterId: string }) {
  const person = usePerson();
  const { view, session } = useDocSession(person.id, "reply", letterId, loadReply, true);

  if (view.status === "loading") return <p>Loading…</p>;
  if (view.status === "open-elsewhere") return <p>Your reply is open in another tab.</p>;
  if (view.status !== "ready") return <LoadProblem problem={view.problem} onRetry={() => session?.retry()} />;
  if (view.id !== letterId) {
    return (
      <p className="note">
        This letter was deleted somewhere else, so your reply was kept as{" "}
        <Link href={`/write?id=${view.id}`}>a diary entry</Link>.
      </p>
    );
  }

  return (
    <>
      <label>
        Write back, if you like
        <textarea rows={6} value={view.body} onChange={(event) => session?.edit({ body: event.target.value })} />
      </label>
      <SaveStatus view={view} />
    </>
  );
}
