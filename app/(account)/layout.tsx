import Link from "next/link";
import { app } from "@/config/app";

export default function AccountLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="page">
      <p>
        <Link href="/">{app.name}</Link>
      </p>
      {children}
    </main>
  );
}
