"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { LetterEditor } from "@/components/LetterEditor";
import { usePerson } from "@/hooks/usePerson";
import { startDoc } from "@/lib/docSession";

export default function WriteLetterPage() {
  return (
    <Suspense>
      <WriteLetter />
    </Suspense>
  );
}

function WriteLetter() {
  const person = usePerson();
  const router = useRouter();
  const id = useSearchParams().get("id");

  useEffect(() => {
    if (id) return;
    router.replace(`/letters/write?id=${startDoc({ userId: person.id, kind: "letter", entryDate: null })}`);
  }, [id, person, router]);

  return id ? <LetterEditor key={id} id={id} /> : <p>Loading…</p>;
}
