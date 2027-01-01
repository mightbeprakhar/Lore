"use client";

import Link from "next/link";
import { useState } from "react";
import { Form } from "@/components/Form";
import { sendPasswordReset } from "@/lib/auth";

export default function ForgotPasswordPage() {
  const [isSent, setSent] = useState(false);

  if (isSent) {
    return (
      <>
        <h1>Check your email</h1>
        <p>If there is an account with that address, we sent it a link to set a new password.</p>
      </>
    );
  }

  return (
    <>
      <h1>Reset your password</h1>
      <Form
        submitLabel="Send the link"
        onSubmit={async (values) => {
          await sendPasswordReset(String(values.get("email")).trim());
          setSent(true);
        }}
      >
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
      </Form>
      <p>
        <Link href="/login">Back to log in</Link>
      </p>
    </>
  );
}
