"use client";

import { useState } from "react";
import { Form } from "./Form";
import { usePerson } from "@/hooks/usePerson";
import { deleteAccount } from "@/lib/account";

const CONFIRMATION = "delete";

export function DeleteAccount() {
  const person = usePerson();
  const [isAsking, setAsking] = useState(false);

  return (
    <section aria-label="Delete account">
      <h2>Delete account</h2>
      <p>
        This removes your account and everything in it: entries, photos, letters (locked ones too) and settings. It
        can&apos;t be undone. You may want to export first.
      </p>
      {!isAsking ? (
        <button type="button" className="danger" onClick={() => setAsking(true)}>
          Delete my account
        </button>
      ) : (
        <>
          <Form
            submitLabel="Delete everything"
            onSubmit={async () => {
              await deleteAccount(person.id);
              // A full page load, so nothing stays in memory.
              location.replace("/");
            }}
          >
            <label>
              Type {CONFIRMATION} to confirm
              <input
                name="confirmation"
                required
                pattern={CONFIRMATION}
                title={`Type ${CONFIRMATION}`}
                autoCapitalize="none"
                autoComplete="off"
              />
            </label>
          </Form>
          <button type="button" className="plain" onClick={() => setAsking(false)}>
            Keep my account
          </button>
        </>
      )}
    </section>
  );
}
