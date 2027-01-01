"use client";

import Link from "next/link";
import { EntryList } from "@/components/EntryList";
import { PastYears } from "@/components/PastYears";
import { WaitingOnDevice } from "@/components/WaitingOnDevice";
import { usePerson } from "@/hooks/usePerson";
import { defaultEntryDate, loreTitle, todayIn } from "@/lib/dates";

export default function LorePage() {
  const { timeZone } = usePerson();
  const title = loreTitle(defaultEntryDate(timeZone), todayIn(timeZone));
  return (
    <>
      <h1>My lore</h1>
      <Link className="button" href="/write">
        Write {title.toLowerCase()}
      </Link>
      <WaitingOnDevice />
      <PastYears />
      <EntryList />
    </>
  );
}
