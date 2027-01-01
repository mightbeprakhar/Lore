"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { app } from "@/config/app";
import { useLogin } from "@/hooks/usePerson";

const LINKS = [
  { href: "/lore", label: "My lore" },
  { href: "/letters", label: "Letters" },
  { href: "/settings", label: "Settings" },
];

export function DiaryShell({ children }: { children: ReactNode }) {
  const login = useLogin();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (login.status === "logged-out") router.replace("/login");
  }, [login.status, router]);

  if (login.status !== "logged-in") return <p className="page">Loading…</p>;

  return (
    <>
      <header className="site-header">
        <strong>{app.name}</strong>
        <nav aria-label="Main">
          {LINKS.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
      </header>
      {/* The key gives each person a fresh screen, so nothing carries over between accounts. */}
      <main className="page" key={login.person.id}>
        {children}
      </main>
    </>
  );
}
