"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { PrivacyNote } from "@/components/PrivacyNote";
import { PushSettings } from "@/components/PushSettings";
import { ReminderForm } from "@/components/ReminderForm";
import { TimeZoneForm } from "@/components/TimeZoneForm";
import { usePerson } from "@/hooks/usePerson";
import { logOut } from "@/lib/auth";
import { listUnsavedDocs } from "@/lib/localDocs";
import { syncAll } from "@/lib/syncAll";

export default function SettingsPage() {
  const person = usePerson();
  return (
    <>
      <h1>Settings</h1>
      <p>Logged in as {person.email}</p>
      <TimeZoneForm />
      <PushSettings />
      <ReminderForm />
      <section>
        <h2>Privacy</h2>
        <PrivacyNote />
      </section>
      <section>
        <h2>Your data</h2>
        <Link href="/your-data">Export everything or delete your account</Link>
      </section>
      <LogOut />
    </>
  );
}

function LogOut() {
  const person = usePerson();
  const router = useRouter();
  const [waiting, setWaiting] = useState(0);

  async function leave() {
    await logOut(person.id);
    router.replace("/login");
  }

  async function checkFirst() {
    await syncAll(person.id);
    const unsaved = listUnsavedDocs(person.id).length;
    setWaiting(unsaved);
    if (unsaved === 0) await leave();
  }

  return (
    <section>
      <h2>Log out</h2>
      {waiting > 0 ? (
        <>
          <p>
            Some of your writing hasn&apos;t reached your account yet. If you log out now, it stays on this
            device and is sent the next time you log in here.
          </p>
          <ConfirmButton
            label="Log out anyway"
            question="Log out and leave the unsent writing on this device?"
            confirmLabel="Log out"
            onConfirm={leave}
          />
        </>
      ) : (
        <button type="button" onClick={() => void checkFirst()}>
          Log out
        </button>
      )}
    </section>
  );
}
