"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { UnlockedLetter } from "@/components/UnlockedLetter";

export default function ReadLetterPage() {
  return (
    <Suspense>
      <ReadLetter />
    </Suspense>
  );
}

function ReadLetter() {
  const id = useSearchParams().get("id");
  return id ? <UnlockedLetter key={id} id={id} /> : <p>No letter was picked.</p>;
}
