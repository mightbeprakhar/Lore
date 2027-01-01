"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { EntryEditor } from "@/components/EntryEditor";
import { usePerson } from "@/hooks/usePerson";
import { defaultEntryDate } from "@/lib/dates";
import { startDoc } from "@/lib/docSession";

export default function WritePage() {
  return (
    <Suspense>
      <Write />
    </Suspense>
  );
}

function Write() {
  const person = usePerson();
  const router = useRouter();
  const id = useSearchParams().get("id");

  // The new id goes in the address straight away, so a reload comes back to the same entry.
  useEffect(() => {
    if (id) return;
    const entryDate = defaultEntryDate(person.timeZone);
    router.replace(`/write?id=${startDoc({ userId: person.id, kind: "entry", entryDate })}`);
  }, [id, person, router]);

  return id ? <EntryEditor key={id} id={id} /> : <p>Loading…</p>;
}
