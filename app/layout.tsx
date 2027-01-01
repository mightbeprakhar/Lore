import type { Metadata, Viewport } from "next";
import { app } from "@/config/app";
import { ServiceWorker } from "@/components/ServiceWorker";
import { PersonProvider } from "@/hooks/usePerson";
import "./globals.css";

export const metadata: Metadata = {
  title: app.name,
  description: app.tagline,
  robots: { index: false },
  appleWebApp: { title: app.name, statusBarStyle: "default" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <ServiceWorker />
        <PersonProvider>{children}</PersonProvider>
      </body>
    </html>
  );
}
