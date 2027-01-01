"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PrivacyNote } from "@/components/PrivacyNote";
import { app } from "@/config/app";
import { useLogin } from "@/hooks/usePerson";

export default function WelcomePage() {
  const { status } = useLogin();
  const router = useRouter();

  useEffect(() => {
    if (status === "logged-in") router.replace("/lore");
  }, [status, router]);

  return (
    <main className="page">
      <h1>{app.name}</h1>
      <p>{app.tagline}</p>
      <p>A private diary, plus letters to your future self that stay sealed until the day you choose.</p>
      <div className="row">
        <Link className="button" href="/signup">
          Sign up
        </Link>
        <Link href="/login">Log in</Link>
      </div>
      <PrivacyNote />
    </main>
  );
}
