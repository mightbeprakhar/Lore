"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Form } from "@/components/Form";
import { useLogin } from "@/hooks/usePerson";
import { setNewPassword } from "@/lib/auth";

export default function ResetPasswordPage() {
  const login = useLogin();
  const router = useRouter();

  if (login.status === "checking") return <p>Loading…</p>;
  // Opening the link from the email logs the person in. No login means the link didn't work.
  if (login.status === "logged-out") {
    return (
      <>
        <h1>This link doesn&apos;t work any more</h1>
        <p>
          <Link href="/forgot-password">Get a new link</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1>Set a new password</h1>
      <Form
        submitLabel="Save password"
        onSubmit={async (values) => {
          await setNewPassword(String(values.get("password")));
          router.replace("/lore");
        }}
      >
        <label>
          New password (at least 8 characters)
          <input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </label>
      </Form>
    </>
  );
}
