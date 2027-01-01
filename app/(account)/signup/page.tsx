"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Form } from "@/components/Form";
import { PrivacyNote } from "@/components/PrivacyNote";
import { signUp } from "@/lib/auth";

export default function SignUpPage() {
  const router = useRouter();
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) {
    return (
      <>
        <h1>Check your email</h1>
        <p>We sent a link to {sentTo}. Open it to finish signing up.</p>
      </>
    );
  }

  return (
    <>
      <h1>Sign up</h1>
      <Form
        submitLabel="Sign up"
        onSubmit={async (values) => {
          const email = String(values.get("email")).trim();
          const needsConfirming = await signUp(email, String(values.get("password")));
          if (needsConfirming) setSentTo(email);
          else router.replace("/lore");
        }}
      >
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password (at least 8 characters)
          <input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </label>
      </Form>
      <p>
        Already have an account? <Link href="/login">Log in</Link>
      </p>
      <PrivacyNote />
    </>
  );
}
