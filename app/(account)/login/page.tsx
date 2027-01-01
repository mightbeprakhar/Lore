"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Form } from "@/components/Form";
import { useLogin } from "@/hooks/usePerson";
import { logIn } from "@/lib/auth";

export default function LogInPage() {
  const { status } = useLogin();
  const router = useRouter();

  useEffect(() => {
    if (status === "logged-in") router.replace("/lore");
  }, [status, router]);

  return (
    <>
      <h1>Log in</h1>
      <Form
        submitLabel="Log in"
        onSubmit={(values) => logIn(String(values.get("email")).trim(), String(values.get("password")))}
      >
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
      </Form>
      <p>
        <Link href="/forgot-password">Forgot your password?</Link>
      </p>
      <p>
        New here? <Link href="/signup">Sign up</Link>
      </p>
    </>
  );
}
